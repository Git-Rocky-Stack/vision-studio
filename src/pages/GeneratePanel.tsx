import { type ReactNode, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useAppStore } from '@/store/appStore';
import type { AppState } from '@/store/appStore.types';
import { PromptArea } from '@/components/generate/PromptArea';
import { StylePresetsBar } from '@/components/generate/StylePresetsBar';
import { ModelSelector } from '@/components/generate/ModelSelector';
import { PreflightFooter } from '@/components/generate/PreflightFooter';
import { AdvancedGenerationSettings } from '@/components/generate/AdvancedGenerationSettings';
import { LoRAMixer } from '@/components/generate/LoRAMixer';
import { PromptHistory } from '@/components/generate/PromptHistory';
import { AspectRatioPicker } from '@/components/generate/AspectRatioPicker';
import { CompactImageDropZone } from '@/components/generate/CompactImageDropZone';
import { VideoControls } from '@/components/generate/VideoControls';
import { ReferenceMediaPanel } from '@/components/reference/ReferenceMediaPanel';
import { computeDimensions } from '@/types/resolution';
import {
  clearResolvedGenerationError,
  SVD_REFERENCE_ERROR,
  videoModelUsesInputImage,
} from '@/features/generate/validation';
import { resolveCanvasControlLayers } from '@/features/generation/resolveCanvasControlLayers';
import { resolveControlNetPreflight } from '@/features/generation/controlnetSupport';
import { resolveReferencePreflight } from '@/features/generation/referenceSupport';
import { toAccelerationRequestPayload } from '@/features/generation/accelerationRequest';
import {
  DENOISING_STRENGTH_MAX,
  DENOISING_STRENGTH_MIN,
  VIDEO_FRAME_LIMITS,
  toClipSkipPayload,
} from '@/features/generation/requestLimits';
import { getActiveUserAccount } from '@/features/accounts/providerRouting';
import { runTimelineClipGeneration } from '@/features/timeline/runTimelineClipGeneration';
import {
  appJobWatcher,
  selectLatestRunningJob,
  useTrackedJob,
} from '@/features/jobs/appJobWatcher';
import type { ImageGenerationRequestPayload } from '@/types/generation';
import { toLoraSelections, appendTrigger } from '@/utils/loraPayload';
import { resolveRoute } from '../../shared/resolveRoute';
import {
  HUGGINGFACE_VIDEO_LORA_UNSUPPORTED_MESSAGE,
  OPENROUTER_LORA_UNSUPPORTED_MESSAGE,
  resolveHuggingFaceLoraAdapter,
} from '../../shared/hostedLoraRouting';
import { buildRouteResolverInput } from '@/features/routing/buildRouteResolverInput';
import { OverBudgetFallbackDialog } from '@/components/generate/OverBudgetFallbackDialog';
import type { ProviderId, FitVerdict } from '../../shared/providerRouting';
import type { GenerateCollapsibleSectionId } from '@/store/layoutPreferences';
import type { UserAccountSummary } from '@/types/electron';
import type { MediaAsset, ReferenceSet } from '@/types/media';
import { AnimatePresence, motion } from 'framer-motion';
import { Led } from '@/components/hardware';
import { Button } from '@/components/ui/Button';
import { BusyIndicator } from '@/components/ui/BusyIndicator';
import { DisclosureState } from '@/components/ui/DisclosureState';
import { SEGMENT_GROUP_CLASS, segmentClass } from '@/components/ui/segment';
import { RouteStatusCard } from '@/components/generate/RouteStatusCard';
import { Slider } from '@/components/ui/Slider';
import { useMotionConfig } from '@/utils/animation';
import { formatDimensions } from '@/utils/formatUtils';

type GenerationType = 'image' | 'video';

const RANDOM_PROMPTS = [
  'A mystical forest at twilight with bioluminescent mushrooms and fireflies',
  'Cyberpunk cityscape with neon-lit skyscrapers and flying cars in the rain',
  'An astronaut sitting on the edge of a cliff overlooking a nebula',
  'A cozy cabin in the snowy mountains with warm light spilling from windows',
  'Ancient temple ruins reclaimed by jungle with shafts of golden light',
  'Underwater palace with coral architecture and schools of glowing fish',
  'A grand library with floating books and magical glowing orbs',
  'Dragon perched atop a mountain at sunrise, scales reflecting light',
];

function resolveOutputRoot(defaultOutputPath: string, userDataPath: string) {
  return (defaultOutputPath || `${userDataPath.replace(/\\/g, '/')}/outputs`).replace(/\\/g, '/');
}

interface GenerateSectionCardProps {
  sectionId: string;
  title: string;
  description: string;
  summary?: string;
  collapsible?: boolean;
  collapsed?: boolean;
  onToggle?: () => void;
  children: ReactNode;
}

/**
 * One faceplate per section, and only one: the controls inside sit on the
 * plate directly or in a recessed well, never in a second raised card. The
 * header is the title alone; a decorative icon tile used to sit beside it.
 */
function GenerateSectionCard({
  sectionId,
  title,
  description,
  summary,
  collapsible = false,
  collapsed = false,
  onToggle,
  children,
}: GenerateSectionCardProps) {
  const hintId = `generate-section-hint-${sectionId}`;

  return (
    <section
      data-testid={`generate-section-${sectionId}`}
      className="raised-panel"
      aria-describedby={hintId}
    >
      {/* The description is a hint, not a label: it rides the header as a
          tooltip and stays readable to assistive tech. Printed under every
          title it cost three or four lines per section in a 270px column. */}
      <div className="flex min-h-11 items-center gap-3 px-3 py-2" title={description}>
        <div className="min-w-0 flex-1">
          <h2 className="type-section">{title}</h2>
          <p id={hintId} className="sr-only">
            {description}
          </p>
          {collapsible && collapsed && summary ? (
            <p className="mt-0.5 truncate type-caption" title={summary}>{summary}</p>
          ) : null}
        </div>

        {collapsible && onToggle ? (
          <button
            type="button"
            aria-expanded={!collapsed}
            aria-controls={`generate-section-body-${sectionId}`}
            aria-label={`${collapsed ? 'Expand' : 'Collapse'} ${title} section`}
            data-testid={`toggle-generate-section-${sectionId}`}
            onClick={onToggle}
            className="flex h-7 flex-shrink-0 items-center rounded-md px-2 text-text-muted transition hover:bg-elevated hover:text-text-primary"
          >
            <DisclosureState open={!collapsed} className="text-current" />
          </button>
        ) : null}
      </div>

      {(!collapsible || !collapsed) && (
        <div id={`generate-section-body-${sectionId}`} className="border-t border-border px-3 py-3">
          {children}
        </div>
      )}
    </section>
  );
}

function findScopedReferenceSet(
  referenceSets: ReferenceSet[],
  scope: ReferenceSet['scope'],
  projectId: string | null,
  sceneId: string | null,
  clipId: string | null,
) {
  return (
    referenceSets.find(
      (referenceSet) =>
        referenceSet.scope === scope &&
        referenceSet.projectId === projectId &&
        referenceSet.sceneId === sceneId &&
        referenceSet.clipId === clipId,
    ) ?? null
  );
}

function resolveReferenceItemPath(
  item: ReferenceSet['items'][number],
  mediaAssets: MediaAsset[],
) {
  if (item.path) {
    return item.path;
  }

  if (!item.mediaAssetId) {
    return null;
  }

  return mediaAssets.find((asset) => asset.id === item.mediaAssetId)?.path ?? null;
}

function resolveReferenceContext(
  generationType: GenerationType,
  referenceSets: Array<ReferenceSet | null>,
  mediaAssets: MediaAsset[],
) {
  type ResolvedReferenceItem = {
    path: string;
    label: string;
    slot: ReferenceSet['items'][number]['slot'];
    orderIndex: number;
    scopeIndex: number;
  };
  const slotPriority =
    generationType === 'video'
      ? ['motion', 'composition', 'character', 'style', 'pose']
      : ['composition', 'style', 'character', 'pose', 'motion'];

  const resolvedItems = referenceSets.flatMap<ResolvedReferenceItem>((referenceSet, scopeIndex) =>
    (referenceSet?.items ?? [])
      .map((item) => {
        const path = resolveReferenceItemPath(item, mediaAssets);
        if (!path) {
          return null;
        }

        return {
          path,
          label: item.label ?? 'Reference image',
          slot: item.slot,
          orderIndex: item.orderIndex,
          scopeIndex,
        };
      })
      .filter((item): item is ResolvedReferenceItem => Boolean(item)),
  );

  const prioritizedItems = [...resolvedItems].sort((left, right) => {
    const leftSlotIndex = slotPriority.indexOf(left.slot);
    const rightSlotIndex = slotPriority.indexOf(right.slot);

    return (
      left.scopeIndex - right.scopeIndex ||
      (leftSlotIndex === -1 ? slotPriority.length : leftSlotIndex) -
        (rightSlotIndex === -1 ? slotPriority.length : rightSlotIndex) ||
      left.orderIndex - right.orderIndex
    );
  });

  return {
    primaryReferenceImage: prioritizedItems[0]?.path ?? null,
    primaryReferenceLabel: prioritizedItems[0]?.label ?? null,
    totalReferenceItems: resolvedItems.length,
    activeReferenceSetCount: referenceSets.filter((referenceSet) => (referenceSet?.items.length ?? 0) > 0).length,
  };
}

// Each selector returns one record already held by the store, so the panel
// re-renders when that record changes - not on every edit to any project,
// clip, track or sequence, and not on a dock resize or a 30s health report.
function selectActiveProject(s: AppState) {
  return s.projects.find((project) => project.id === s.activeProjectId) ?? null;
}

function selectActiveTimelineClip(s: AppState) {
  return s.activeTimelineClipId
    ? s.timelineClips.find((clip) => clip.id === s.activeTimelineClipId) ?? null
    : null;
}

function selectActiveTimelineTrack(s: AppState) {
  const clip = selectActiveTimelineClip(s);
  return clip ? s.timelineTracks.find((track) => track.id === clip.trackId) ?? null : null;
}

function selectActiveTimelineSequence(s: AppState) {
  const track = selectActiveTimelineTrack(s);
  const sequenceId = track ? track.sequenceId : s.activeTimelineSequenceId;
  return sequenceId ? s.timelineSequences.find((sequence) => sequence.id === sequenceId) ?? null : null;
}

function selectActiveTimelineBinding(s: AppState) {
  const bindingId = selectActiveTimelineClip(s)?.generationBindingId;
  return bindingId ? s.clipGenerationBindings.find((binding) => binding.id === bindingId) ?? null : null;
}

export function GeneratePanel() {
  const modelRouterLabelId = useId();
  const workflowLabelId = useId();
  const {
    addJob,
    backendConnected,
    gpuAvailable,
    currentProject,
    currentImageAssetPath,
    activeProjectId,
    activeSceneId,
    referenceSets,
    mediaAssets,
    addToPromptHistory,
    favoritePrompts,
    toggleFavoritePrompt,
    generationDraft,
    collapsedGenerateSections,
    setGenerationDraft,
    setGenerationSize,
    setGenerateSectionCollapsed,
    advancedGeneration,
    updateAdvancedGeneration,
  } = useAppStore(useShallow(s => ({
    addJob: s.addJob,
    backendConnected: s.systemInfo.backendConnected,
    gpuAvailable: s.systemInfo.gpuAvailable,
    currentProject: s.currentProject,
    currentImageAssetPath: s.currentImageAssetPath,
    activeProjectId: s.activeProjectId,
    activeSceneId: s.activeSceneId,
    referenceSets: s.referenceSets,
    mediaAssets: s.mediaAssets,
    addToPromptHistory: s.addToPromptHistory,
    favoritePrompts: s.favoritePrompts,
    toggleFavoritePrompt: s.toggleFavoritePrompt,
    generationDraft: s.generationDraft,
    collapsedGenerateSections: s.layoutPreferences.collapsedGenerateSections,
    setGenerationDraft: s.setGenerationDraft,
    setGenerationSize: s.setGenerationSize,
    setGenerateSectionCollapsed: s.setGenerateSectionCollapsed,
    advancedGeneration: s.advancedGeneration,
    updateAdvancedGeneration: s.updateAdvancedGeneration,
  })));
  const activeProject = useAppStore(selectActiveProject);
  const activeTimelineClip = useAppStore(selectActiveTimelineClip);
  const activeTimelineTrack = useAppStore(selectActiveTimelineTrack);
  const activeTimelineSequence = useAppStore(selectActiveTimelineSequence);
  const activeTimelineBinding = useAppStore(selectActiveTimelineBinding);

  const { reduced, transition } = useMotionConfig();

  // A run this panel submitted keeps going while the panel is unmounted (the
  // app job watcher owns it); a remount picks the in-flight run back up.
  const [resumedJob] = useState(() => selectLatestRunningJob(useAppStore.getState(), 'generate'));
  const isGeneratingRef = useRef(Boolean(resumedJob));
  const forcedRouteRef = useRef<ProviderId | null>(null);
  const [overBudgetCandidates, setOverBudgetCandidates] = useState<ProviderId[] | null>(null);

  const [showHistory, setShowHistory] = useState(false);
  const [activeAccount, setActiveAccount] = useState<UserAccountSummary | null>(null);
  const [genStatus, setGenStatus] = useState({
    isGenerating: Boolean(resumedJob),
    progress: resumedJob?.progress ?? 0,
    step: resumedJob?.step ?? 0,
    status: (resumedJob ? 'generating' : 'idle') as 'idle' | 'generating' | 'success' | 'error',
    errorMessage: '',
    activeJobId: resumedJob?.id ?? null,
  });
  // Stable, so the effects that patch the status do not re-run on every render.
  const updateGenStatus = useCallback(
    (patch: Partial<typeof genStatus>) => setGenStatus((prev) => ({ ...prev, ...patch })),
    [],
  );
  // The job record the watcher maintains for this panel's current run.
  const trackedJob = useTrackedJob(genStatus.activeJobId);

  // The form lives in the store, so a tab or sub-mode switch (which unmounts
  // this panel) keeps the prompt, presets and LoRA mix. The selected image
  // checkpoint (#34 PR3, read by canvas layer properties) and the still/video
  // switch are store fields too, so there is one source for each.
  const {
    generateForm,
    updateGenerateForm,
    generateFormTemplateSource,
    setGenerateFormTemplateSource,
    selectedImageModelId,
    setSelectedImageModelId,
  } = useAppStore(useShallow(s => ({
    generateForm: s.generateForm,
    updateGenerateForm: s.updateGenerateForm,
    generateFormTemplateSource: s.generateFormTemplateSource,
    setGenerateFormTemplateSource: s.setGenerateFormTemplateSource,
    selectedImageModelId: s.selectedImageModelId,
    setSelectedImageModelId: s.setSelectedImageModelId,
  })));
  const imageConfig = useMemo(
    () => ({
      generationType: advancedGeneration.generationType as GenerationType,
      prompt: generateForm.prompt,
      negativePrompt: generateForm.negativePrompt,
      model: selectedImageModelId,
      activeStylePresets: generateForm.activeStylePresets,
      videoModel: generateForm.videoModel,
    }),
    [advancedGeneration.generationType, generateForm, selectedImageModelId],
  );
  // Stable (store actions only), so effects that apply a template or a draft
  // depend on it without re-running on every render.
  const updateImageConfig = useCallback(
    (patch: Partial<typeof imageConfig>) => {
      const { model, generationType, ...formPatch } = patch;
      if (Object.keys(formPatch).length > 0) {
        updateGenerateForm(formPatch);
      }
      if (model) {
        setSelectedImageModelId(model);
      }
      if (generationType) {
        updateAdvancedGeneration({ generationType });
      }
    },
    [setSelectedImageModelId, updateAdvancedGeneration, updateGenerateForm],
  );

  // #136: base_architecture of the selected image checkpoint, for LoRA
  // compatibility filtering in the mixer.
  const availableModels = useAppStore((s) => s.availableModels);
  const setActiveTab = useAppStore((s) => s.setActiveTab);
  const lastGuidedNotices = useAppStore((s) => s.lastGuidedNotices);
  const selectedImageBaseArch =
    availableModels.find((m) => m.id === imageConfig.model)?.base_architecture ?? null;
  const selectedVideoBaseArch =
    availableModels.find((m) => m.id === imageConfig.videoModel)?.base_architecture ?? null;
  // LoRA is only loadable on video architectures with a diffusers LoRA path
  // (AnimateDiff spatial UNet, LTX). svd has no LoRA conditioning.
  const videoLorasEnabled =
    selectedVideoBaseArch === 'animatediff' || selectedVideoBaseArch === 'ltx';
  // Only Stable Video Diffusion reads an image; the others run on the prompt.
  const videoReadsImage = videoModelUsesInputImage(imageConfig.videoModel, availableModels);

  const { aspectRatio, resolutionTier, customWidth, customHeight } = useAppStore(useShallow(s => ({
    aspectRatio: s.aspectRatio,
    resolutionTier: s.resolutionTier,
    customWidth: s.customWidth,
    customHeight: s.customHeight,
  })));
  const dimensions = computeDimensions(aspectRatio, resolutionTier, customWidth, customHeight);

  const { startFrameImage, setStartFrameImage } = useAppStore(
    useShallow(s => ({
      startFrameImage: s.startFrameImage,
      setStartFrameImage: s.setStartFrameImage,
    }))
  );
  const handleDurationChange = useCallback(
    (duration: number) => updateAdvancedGeneration({ duration }),
    [updateAdvancedGeneration],
  );
  const handleFpsChange = useCallback(
    (fps: number) => updateAdvancedGeneration({ fps }),
    [updateAdvancedGeneration],
  );

  const refConfig = {
    denoisingStrength: generateForm.denoisingStrength,
    loraConfigs: generateForm.loraConfigs,
  };
  const updateRefConfig = (patch: Partial<typeof refConfig>) => updateGenerateForm(patch);

  const activeScene = useMemo(
    () => activeProject?.scenes.find((scene) => scene.id === activeSceneId) ?? null,
    [activeProject, activeSceneId],
  );
  const resolvedCanvasControlLayers = useMemo(
    () =>
      resolveCanvasControlLayers({
        scene: activeScene,
        mediaAssets,
        referenceSets,
        generationType: imageConfig.generationType,
        baseImagePath: currentImageAssetPath,
      }),
    [activeScene, currentImageAssetPath, imageConfig.generationType, mediaAssets, referenceSets],
  );
  // #34 PR2/PR3/PR4: best-effort mirror of the backend guided pre-flight -
  // block with the same reason the backend 422 would give, plus a Foundry link.
  // 2+ references are an IP-Adapter pass on a txt2img base (kind "none",
  // mirroring guided/passes.py); exactly one reference is img2img.
  const guidedKind = resolvedCanvasControlLayers.inpaint
    ? ('inpaint' as const)
    : resolvedCanvasControlLayers.referenceImages.length === 1
      ? ('img2img' as const)
      : ('none' as const);
  const controlNetPreflight = useMemo(
    () =>
      imageConfig.generationType === 'image'
        ? resolveControlNetPreflight(
            resolvedCanvasControlLayers.controlnet,
            selectedImageBaseArch,
            availableModels,
            { modelId: imageConfig.model, kind: guidedKind },
          )
        : { errors: [], missingRecordIds: [] },
    [availableModels, guidedKind, imageConfig.generationType, imageConfig.model, resolvedCanvasControlLayers.controlnet, selectedImageBaseArch],
  );
  const referencePreflight = useMemo(
    () =>
      imageConfig.generationType === 'image'
        ? resolveReferencePreflight(
            resolvedCanvasControlLayers.referenceImages,
            selectedImageBaseArch,
            availableModels,
            { modelId: imageConfig.model, hasInpaint: Boolean(resolvedCanvasControlLayers.inpaint) },
          )
        : { errors: [], missingRecordIds: [], notices: [] },
    [availableModels, imageConfig.generationType, imageConfig.model, resolvedCanvasControlLayers.inpaint, resolvedCanvasControlLayers.referenceImages, selectedImageBaseArch],
  );
  const activeTimelineMediaAsset = useMemo(
    () =>
      activeTimelineClip
        ? mediaAssets.find((asset) => asset.id === activeTimelineClip.mediaAssetId) ?? null
        : null,
    [activeTimelineClip, mediaAssets],
  );
  const activeTimelineBindingSourceMedia = useMemo(() => {
    const sourceMediaAssetId = activeTimelineBinding?.settings.sourceMediaAssetId;
    if (typeof sourceMediaAssetId !== 'string') {
      return null;
    }

    return mediaAssets.find((asset) => asset.id === sourceMediaAssetId) ?? null;
  }, [activeTimelineBinding, mediaAssets]);
  const isTimelineTargetActive = Boolean(activeTimelineSequence);
  const adhocReferenceSet = useMemo(
    () => findScopedReferenceSet(referenceSets, 'adhoc', activeProjectId, activeSceneId, null),
    [activeProjectId, activeSceneId, referenceSets],
  );
  const sceneReferenceSet = useMemo(
    () =>
      activeScene
        ? findScopedReferenceSet(referenceSets, 'scene', activeProjectId, activeScene.id, null)
        : null,
    [activeProjectId, activeScene, referenceSets],
  );
  const projectReferenceSet = useMemo(
    () =>
      activeProject
        ? findScopedReferenceSet(referenceSets, 'project', activeProject.id, null, null)
        : null,
    [activeProject, referenceSets],
  );
  const {
    primaryReferenceImage,
    primaryReferenceLabel,
    totalReferenceItems,
    activeReferenceSetCount,
  } = useMemo(
    () =>
      resolveReferenceContext(
        imageConfig.generationType,
        [adhocReferenceSet, sceneReferenceSet, projectReferenceSet],
        mediaAssets,
      ),
    [
      adhocReferenceSet,
      imageConfig.generationType,
      mediaAssets,
      projectReferenceSet,
      sceneReferenceSet,
    ],
  );
  const selectedTimelineSourceImage = activeTimelineMediaAsset?.type === 'image'
    ? activeTimelineMediaAsset.path
    : activeTimelineBindingSourceMedia?.type === 'image'
      ? activeTimelineBindingSourceMedia.path
      : null;
  const selectedTimelineSourceLabel = activeTimelineMediaAsset?.type === 'image'
    ? activeTimelineMediaAsset.name
    : activeTimelineBindingSourceMedia?.type === 'image'
      ? activeTimelineBindingSourceMedia.name
      : null;
  const motionReferenceImage = selectedTimelineSourceImage ?? primaryReferenceImage;
  const motionReferenceLabel = selectedTimelineSourceLabel ?? primaryReferenceLabel;
  // #J9: an explicit Start Frame is the image-to-video input (the backend's
  // image_path); without one the run falls back to the primary motion
  // reference, as before. The bridge exposes no path for a dropped file, so
  // the frame travels as the data URL the drop zone read (the direct video
  // generator decodes data URLs; ComfyUI falls back to it).
  const videoSourceImage = startFrameImage ?? motionReferenceImage;

  // Mirror the watcher-maintained job record into the panel's run status.
  // Only runs this panel submitted are followed here: timeline runs report
  // through runTimelineClipGeneration's onStatusChange instead.
  useEffect(() => {
    if (!trackedJob || trackedJob.params.origin !== 'generate') return;
    if (trackedJob.status === 'pending' || trackedJob.status === 'processing') {
      setGenStatus((prev) =>
        prev.progress === trackedJob.progress && prev.step === (trackedJob.step ?? prev.step)
          ? prev
          : { ...prev, progress: trackedJob.progress, step: trackedJob.step ?? prev.step },
      );
      return;
    }
    isGeneratingRef.current = false;
    if (trackedJob.status === 'completed') {
      setGenStatus((prev) => ({ ...prev, status: 'success', progress: 100, isGenerating: false, activeJobId: null }));
    } else if (trackedJob.status === 'failed') {
      setGenStatus((prev) => ({
        ...prev,
        status: 'error',
        errorMessage: trackedJob.error || 'Generation failed',
        isGenerating: false,
        activeJobId: null,
      }));
    } else {
      setGenStatus((prev) => ({ ...prev, status: 'idle', isGenerating: false, activeJobId: null }));
    }
  }, [trackedJob]);

  // A template project's settings apply once, when that project is opened:
  // a remount of this panel must not overwrite the user's edits with them.
  useEffect(() => {
    if (currentProject?.template && currentProject !== generateFormTemplateSource) {
      setGenerateFormTemplateSource(currentProject);
      const settings = currentProject.template.settings;
      updateImageConfig({
        model: settings.model,
        prompt: settings.prompt,
        negativePrompt: settings.negativePrompt,
      });
      updateAdvancedGeneration({
        steps: settings.steps,
        cfgScale: settings.cfgScale,
      });
      setGenerationSize(settings.width, settings.height);
    }
  }, [
    currentProject,
    generateFormTemplateSource,
    setGenerateFormTemplateSource,
    setGenerationSize,
    updateAdvancedGeneration,
    updateImageConfig,
  ]);

  const syncActiveAccount = useCallback(async () => {
    if (!window.electron?.accounts?.list) {
      setActiveAccount(null);
      return null;
    }

    const snapshot = await window.electron.accounts.list();
    const nextActiveAccount = getActiveUserAccount(snapshot);
    setActiveAccount(nextActiveAccount);
    return nextActiveAccount;
  }, []);

  useEffect(() => {
    void syncActiveAccount().catch(() => {
      setActiveAccount(null);
    });
  }, [syncActiveAccount]);

  useEffect(() => {
    if (!generationDraft) {
      return;
    }

    updateImageConfig({
      generationType: generationDraft.generationType,
      prompt: generationDraft.prompt,
      negativePrompt: generationDraft.negativePrompt,
      ...(generationDraft.generationType === 'image'
        ? { model: generationDraft.model }
        : { videoModel: generationDraft.model }),
    });
    updateAdvancedGeneration({
      generationType: generationDraft.generationType,
      steps: generationDraft.steps,
      cfgScale: generationDraft.cfgScale,
      scheduler: generationDraft.scheduler,
      seed: generationDraft.seed,
      ...(generationDraft.clipSkip !== undefined ? { clipSkip: generationDraft.clipSkip } : {}),
      ...(generationDraft.duration !== undefined ? { duration: generationDraft.duration } : {}),
      ...(generationDraft.fps !== undefined ? { fps: generationDraft.fps } : {}),
    });
    setGenerationSize(generationDraft.width, generationDraft.height);

    setGenerationDraft(null);
  }, [generationDraft, setGenerationDraft, setGenerationSize, updateAdvancedGeneration, updateImageConfig]);

  useEffect(() => {
    if (genStatus.status !== 'error' || !genStatus.errorMessage) {
      return;
    }

    const nextErrorMessage = clearResolvedGenerationError(genStatus.errorMessage, {
      generationType: imageConfig.generationType,
      videoModel: imageConfig.videoModel,
      referenceImage: videoSourceImage,
    });
    if (nextErrorMessage !== genStatus.errorMessage) {
      updateGenStatus({ errorMessage: nextErrorMessage, status: 'idle' });
    }
  }, [
    genStatus.errorMessage,
    genStatus.status,
    imageConfig.generationType,
    imageConfig.videoModel,
    videoSourceImage,
    updateGenStatus,
  ]);

  const handleGenerate = async () => {
    if (!imageConfig.prompt.trim()) return;
    if (isGeneratingRef.current) return;
    isGeneratingRef.current = true;
    try {
      await startGeneration();
    } catch (error: unknown) {
      // The account, settings and preflight bridge calls run before the
      // generation's own error handling. A rejection there must free the
      // button and say why, not leave Generate dead until a remount.
      console.error('Generation error:', error);
      updateGenStatus({
        status: 'error',
        errorMessage: error instanceof Error ? error.message : 'Generation failed',
        isGenerating: false,
        activeJobId: null,
      });
      isGeneratingRef.current = false;
    }
  };

  const startGeneration = async () => {
    const forcedRoute = forcedRouteRef.current;
    forcedRouteRef.current = null;

    const latestActiveAccount = await syncActiveAccount();
    const savedImageProvider = latestActiveAccount?.preferences.imageGenerationProvider ?? 'local';
    const effectiveImageProvider = forcedRoute ?? savedImageProvider;
    const useOpenRouterImage =
      imageConfig.generationType === 'image' && effectiveImageProvider === 'openrouter';
    const useHuggingFaceImage =
      imageConfig.generationType === 'image' && effectiveImageProvider === 'huggingface';
    const savedVideoProvider = latestActiveAccount?.preferences.videoGenerationProvider ?? 'local';
    const useHuggingFaceVideo =
      imageConfig.generationType === 'video' && savedVideoProvider === 'huggingface';
    const huggingFaceVideoModel = latestActiveAccount?.preferences.huggingFaceVideoModel?.trim() ?? '';
    const openRouterImageModel = latestActiveAccount?.preferences.openRouterImageModel.trim() ?? '';
    const huggingFaceImageModel = latestActiveAccount?.preferences.huggingFaceImageModel?.trim() ?? '';
    const hostedImageModel = useHuggingFaceImage ? huggingFaceImageModel : openRouterImageModel;
    const requestedModelId =
      imageConfig.generationType === 'image'
        ? useOpenRouterImage || useHuggingFaceImage
          ? hostedImageModel
          : imageConfig.model
        : useHuggingFaceVideo
          ? huggingFaceVideoModel
          : imageConfig.videoModel;
    const openRouterUnsupportedInputs =
      imageConfig.generationType === 'image' &&
      (resolvedCanvasControlLayers.visibleLayerCount > 0 ||
        resolvedCanvasControlLayers.controlnet.length > 0 ||
        resolvedCanvasControlLayers.referenceImages.length > 0 ||
        Boolean(resolvedCanvasControlLayers.inpaint) ||
        resolvedCanvasControlLayers.errors.length > 0);
    // HuggingFace hosted still-image routing is prompt-only for guided passes:
    // the Inference Providers API documents no ControlNet/inpaint contract, so
    // ControlNet, inpaint, reference images, and misconfigured layers must stay
    // on the local backend - mirrors the OpenRouter envelope. LoRAs are gated
    // separately below via the #42 adapter slice.
    const huggingFaceUnsupportedInputs =
      imageConfig.generationType === 'image' &&
      (resolvedCanvasControlLayers.visibleLayerCount > 0 ||
        resolvedCanvasControlLayers.controlnet.length > 0 ||
        resolvedCanvasControlLayers.referenceImages.length > 0 ||
        Boolean(resolvedCanvasControlLayers.inpaint) ||
        resolvedCanvasControlLayers.errors.length > 0);

    if (useOpenRouterImage && !latestActiveAccount?.openRouter.apiKeyStored) {
      updateGenStatus({
        status: 'error',
        errorMessage: 'OpenRouter is selected for still images, but no API key is stored for the active account.',
        isGenerating: false,
      });
      isGeneratingRef.current = false;
      return;
    }

    if (useOpenRouterImage && !openRouterImageModel) {
      updateGenStatus({
        status: 'error',
        errorMessage: 'Select an OpenRouter still-image model in Settings before generating.',
        isGenerating: false,
      });
      isGeneratingRef.current = false;
      return;
    }

    if (useHuggingFaceImage && !latestActiveAccount?.huggingFace?.tokenStored) {
      updateGenStatus({
        status: 'error',
        errorMessage: 'HuggingFace is selected for still images, but no token is stored for the active account.',
        isGenerating: false,
      });
      isGeneratingRef.current = false;
      return;
    }

    if (useHuggingFaceImage && !huggingFaceImageModel) {
      updateGenStatus({
        status: 'error',
        errorMessage: 'Select a HuggingFace still-image model in Settings before generating.',
        isGenerating: false,
      });
      isGeneratingRef.current = false;
      return;
    }

    if (useHuggingFaceVideo && !latestActiveAccount?.huggingFace?.tokenStored) {
      updateGenStatus({
        status: 'error',
        errorMessage: 'HuggingFace is selected for video, but no token is stored for the active account.',
        isGenerating: false,
      });
      isGeneratingRef.current = false;
      return;
    }

    if (useHuggingFaceVideo && !huggingFaceVideoModel) {
      updateGenStatus({
        status: 'error',
        errorMessage: 'Select a HuggingFace video model in Settings before generating.',
        isGenerating: false,
      });
      isGeneratingRef.current = false;
      return;
    }

    if (useHuggingFaceVideo && refConfig.loraConfigs.length > 0) {
      updateGenStatus({
        status: 'error',
        errorMessage: HUGGINGFACE_VIDEO_LORA_UNSUPPORTED_MESSAGE,
        isGenerating: false,
      });
      isGeneratingRef.current = false;
      return;
    }

    if (useOpenRouterImage && openRouterUnsupportedInputs) {
      updateGenStatus({
        status: 'error',
        errorMessage:
          'OpenRouter still-image routing supports prompt-only generations. Switch the active account back to Local for ControlNet, inpaint, or reference-image passes.',
        isGenerating: false,
      });
      isGeneratingRef.current = false;
      return;
    }

    if (useHuggingFaceImage && huggingFaceUnsupportedInputs) {
      updateGenStatus({
        status: 'error',
        errorMessage:
          'HuggingFace still-image routing supports prompt-only generations. Switch the active account back to Local for ControlNet, inpaint, or reference-image passes.',
        isGenerating: false,
      });
      isGeneratingRef.current = false;
      return;
    }

    // #42: OpenRouter's documented image API has no adapter key, so its LoRA
    // decline is permanent and named as such.
    if (useOpenRouterImage && refConfig.loraConfigs.length > 0) {
      updateGenStatus({
        status: 'error',
        errorMessage: OPENROUTER_LORA_UNSUPPORTED_MESSAGE,
        isGenerating: false,
      });
      isGeneratingRef.current = false;
      return;
    }

    // #42: HuggingFace runs the narrow adapter-by-model-id slice - exactly one
    // flux Hub-hosted LoRA at weight 1.0 - and declines everything else with
    // the specific unmet condition instead of a blanket prompt-only message.
    const hostedLoraDecision =
      useHuggingFaceImage && refConfig.loraConfigs.length > 0
        ? resolveHuggingFaceLoraAdapter(toLoraSelections(refConfig.loraConfigs), availableModels)
        : null;
    if (hostedLoraDecision && !hostedLoraDecision.ok) {
      updateGenStatus({
        status: 'error',
        errorMessage: hostedLoraDecision.reason,
        isGenerating: false,
      });
      isGeneratingRef.current = false;
      return;
    }

    if (!backendConnected && !useOpenRouterImage && !useHuggingFaceImage && !useHuggingFaceVideo) {
      updateGenStatus({
        status: 'error',
        errorMessage: 'The AI backend is not running. Please restart the app or start the backend from Settings.',
        isGenerating: false,
      });
      isGeneratingRef.current = false;
      return;
    }

    if (!forcedRoute && imageConfig.generationType === 'image' && effectiveImageProvider === 'local') {
      const autoRouteOnOverBudget = Boolean(
        (await window.electron.settings.get()).autoRouteOnOverBudget,
      );
      let fit: FitVerdict | null;
      try {
        const plan = (await window.electron.models.resolveRuntime(imageConfig.model)) as
          | { fit?: string | null }
          | null;
        const rawFit = plan?.fit ?? null;
        fit = rawFit ? (rawFit as FitVerdict) : null;
      } catch {
        fit = null;
      }
      const decision = resolveRoute(
        buildRouteResolverInput({
          account: latestActiveAccount ?? null,
          modality: 'still-image',
          requested: 'local',
          autoRouteOnOverBudget,
          fit,
        }),
      );
      if (!decision.ok && decision.kind === 'fallback-prompt') {
        setOverBudgetCandidates(decision.candidates);
        updateGenStatus({ isGenerating: false });
        isGeneratingRef.current = false;
        return;
      }
      if (decision.ok && decision.reason === 'fallback-auto') {
        forcedRouteRef.current = decision.provider;
        isGeneratingRef.current = false;
        void handleGenerate();
        return;
      }
    }

    updateGenStatus({
      isGenerating: true,
      status: 'generating',
      progress: 0,
      step: 0,
      errorMessage: '',
    });
    // #34 PR4: a fresh run invalidates the previous run's pass notices.
    useAppStore.getState().setLastGuidedNotices([]);

    // The timeline runner records its own prompt, for every caller it has.
    if (!isTimelineTargetActive) {
      addToPromptHistory({
        id: crypto.randomUUID(),
        prompt: imageConfig.prompt.trim(),
        negativePrompt: imageConfig.negativePrompt.trim(),
        timestamp: new Date(),
        model: requestedModelId,
      });
    }

    try {
      if (isTimelineTargetActive && activeTimelineSequence) {
        const result = await runTimelineClipGeneration({
          operation: 'generate',
          clipId: activeTimelineClip?.id ?? undefined,
          sequenceId: activeTimelineSequence.id,
          input: {
            prompt: imageConfig.prompt.trim(),
            negativePrompt: imageConfig.negativePrompt.trim(),
            generationType: imageConfig.generationType,
            model: requestedModelId,
            width: dimensions.width,
            height: dimensions.height,
            steps: advancedGeneration.steps,
            cfgScale: advancedGeneration.cfgScale,
            scheduler: advancedGeneration.scheduler,
            clipSkip: advancedGeneration.clipSkip,
            seed: advancedGeneration.seed,
            ...(imageConfig.generationType === 'video'
              ? {
                  duration: advancedGeneration.duration,
                  fps: advancedGeneration.fps,
                  loras: videoLorasEnabled ? toLoraSelections(refConfig.loraConfigs) : [],
                  startFrameImage,
                }
              : {
                  loras: toLoraSelections(refConfig.loraConfigs),
                  denoisingStrength: refConfig.denoisingStrength,
                  providerOverride: forcedRoute === 'local' ? null : forcedRoute,
                }),
          },
          onStatusChange: updateGenStatus,
        });

        useAppStore.getState().setLastGuidedNotices(result.notices);
        updateGenStatus({
          status: result.cancelled ? 'idle' : 'success',
          progress: result.cancelled ? genStatus.progress : 100,
          isGenerating: false,
          activeJobId: null,
        });
        isGeneratingRef.current = false;
        return;
      }

      const appSettings = await window.electron.settings.get();
      const userDataPath = await window.electron.app.getPath('userData');
      const outputRoot = resolveOutputRoot(appSettings.defaultOutputPath, userDataPath);

      if (imageConfig.generationType === 'image') {
        if (resolvedCanvasControlLayers.errors.length > 0) {
          throw new Error(resolvedCanvasControlLayers.errors[0]);
        }
        if (controlNetPreflight.errors.length > 0) {
          throw new Error(controlNetPreflight.errors[0]);
        }
        if (referencePreflight.errors.length > 0) {
          throw new Error(referencePreflight.errors[0]);
        }

        const imageRequest: ImageGenerationRequestPayload = {
          prompt: imageConfig.prompt.trim(),
          negative_prompt: imageConfig.negativePrompt.trim(),
          width: dimensions.width,
          height: dimensions.height,
          steps: advancedGeneration.steps,
          cfg_scale: advancedGeneration.cfgScale,
          seed: advancedGeneration.seed === -1 ? undefined : advancedGeneration.seed,
          model: useOpenRouterImage || useHuggingFaceImage ? hostedImageModel : imageConfig.model,
          scheduler: advancedGeneration.scheduler,
          ...toClipSkipPayload(advancedGeneration.clipSkip),
          ...(resolvedCanvasControlLayers.controlnet.length > 0
            ? { controlnet: resolvedCanvasControlLayers.controlnet }
            : {}),
          ...(resolvedCanvasControlLayers.referenceImages.length > 0
            ? { reference_images: resolvedCanvasControlLayers.referenceImages }
            : {}),
          ...(resolvedCanvasControlLayers.inpaint
            ? {
                image_path: resolvedCanvasControlLayers.inpaint.image_path,
                mask: resolvedCanvasControlLayers.inpaint.mask,
                inpaint: resolvedCanvasControlLayers.inpaint,
              }
            : {}),
          ...(resolvedCanvasControlLayers.referenceImages.length > 0 ||
          resolvedCanvasControlLayers.inpaint
            ? { denoising_strength: refConfig.denoisingStrength }
            : {}),
          ...(refConfig.loraConfigs.length > 0
            ? { loras: toLoraSelections(refConfig.loraConfigs) }
            : {}),
          ...(hostedLoraDecision?.ok
            ? { __huggingFaceLoraAdapter: hostedLoraDecision.adapterRepoId }
            : {}),
          ...(forcedRoute && forcedRoute !== 'local' ? { __providerOverride: forcedRoute } : {}),
          acceleration_settings: toAccelerationRequestPayload(
            useAppStore.getState().accelerationSettings,
          ),
        };

        const result = await window.electron.generation.generateImage(imageRequest);

        if (result.success && result.jobId) {
          addJob({
            id: result.jobId,
            type: 'image',
            status: 'pending',
            progress: 0,
            params: {
              ...imageRequest,
              seed: advancedGeneration.seed,
              output_root: outputRoot,
              origin: 'generate',
            },
            createdAt: new Date(),
          });
          updateGenStatus({ activeJobId: result.jobId });
          void appJobWatcher.track({
            jobId: result.jobId,
            kind: 'image',
            origin: 'generate',
            prompt: imageConfig.prompt.trim(),
            outputRoot,
          });
        } else {
          throw new Error(result.error || 'Generation failed');
        }
      } else {
        if (!useHuggingFaceVideo && imageConfig.videoModel === 'svd' && !videoSourceImage) {
          throw new Error(SVD_REFERENCE_ERROR);
        }

        const result = await window.electron.generation.generateVideo({
          prompt: imageConfig.prompt.trim(),
          negative_prompt: imageConfig.negativePrompt.trim(),
          // Hosted video routes are prompt-only: no image input reaches them.
          image_path: useHuggingFaceVideo ? undefined : (videoSourceImage ?? undefined),
          width: dimensions.width,
          height: dimensions.height,
          duration: advancedGeneration.duration,
          fps: advancedGeneration.fps,
          steps: advancedGeneration.steps,
          model: useHuggingFaceVideo ? huggingFaceVideoModel : imageConfig.videoModel,
          seed: advancedGeneration.seed === -1 ? undefined : advancedGeneration.seed,
          ...(videoLorasEnabled && refConfig.loraConfigs.length > 0
            ? { loras: toLoraSelections(refConfig.loraConfigs) }
            : {}),
          acceleration_settings: toAccelerationRequestPayload(
            useAppStore.getState().accelerationSettings,
          ),
        });

        if (result.success && result.jobId) {
          addJob({
            id: result.jobId,
            type: 'video',
            status: 'pending',
            progress: 0,
            params: {
              prompt: imageConfig.prompt.trim(),
              negative_prompt: imageConfig.negativePrompt.trim(),
              width: dimensions.width,
              height: dimensions.height,
              duration: advancedGeneration.duration,
              fps: advancedGeneration.fps,
              steps: advancedGeneration.steps,
              model: useHuggingFaceVideo ? huggingFaceVideoModel : imageConfig.videoModel,
              seed: advancedGeneration.seed,
              output_root: outputRoot,
              origin: 'generate',
              // The frame itself (a data URL) is never copied into the job or
              // asset params: they are persisted, and it can be megabytes.
              ...(startFrameImage && !useHuggingFaceVideo ? { start_frame: true } : {}),
            },
            createdAt: new Date(),
          });
          updateGenStatus({ activeJobId: result.jobId });
          void appJobWatcher.track({
            jobId: result.jobId,
            kind: 'video',
            origin: 'generate',
            prompt: imageConfig.prompt.trim(),
            outputRoot,
          });
        } else {
          throw new Error(result.error || 'Generation failed');
        }
      }
    } catch (error: unknown) {
      console.error('Generation error:', error);
      const message = error instanceof Error ? error.message : 'Generation failed';
      updateGenStatus({
        status: 'error',
        errorMessage: message,
        isGenerating: false,
        activeJobId: null,
      });
      isGeneratingRef.current = false;
    }
  };

  const handleOverBudgetRouteTo = (provider: ProviderId) => {
    forcedRouteRef.current = provider;
    setOverBudgetCandidates(null);
    void handleGenerate();
  };

  const handleOverBudgetRunLocally = () => {
    forcedRouteRef.current = 'local';
    setOverBudgetCandidates(null);
    void handleGenerate();
  };

  const handleOverBudgetCancel = () => {
    setOverBudgetCandidates(null);
  };

  const handleCancel = () => {
    const jobId = genStatus.activeJobId;
    if (jobId) {
      // A run the watcher owns is cancelled through it, so the job record,
      // the generation queue and the notifications settle exactly once. A
      // timeline run polls inside runTimelineClipGeneration, which observes
      // the backend's 'cancelled' status itself.
      const cancelled = appJobWatcher.isTracking(jobId)
        ? appJobWatcher.cancel(jobId)
        : window.electron.generation.cancel(jobId);
      void Promise.resolve(cancelled).catch((error: unknown) => {
        console.error('Failed to cancel generation:', error);
      });
    }
    updateGenStatus({
      isGenerating: false,
      status: 'idle',
      activeJobId: null,
    });
    isGeneratingRef.current = false;
  };

  const handleRandomPrompt = () => {
    const idx = Math.floor(Math.random() * RANDOM_PROMPTS.length);
    updateImageConfig({ prompt: RANDOM_PROMPTS[idx] });
  };

  const handleEnhancePrompt = async () => {
    if (!imageConfig.prompt.trim()) {
      return;
    }

    const result = await window.electron.generation.enhancePrompt({
      prompt: imageConfig.prompt.trim(),
      mode: 'clarify',
    });

    if (result.error) {
      updateGenStatus({
        status: 'error',
        errorMessage: result.error,
      });
      return;
    }

    if (result.prompt) {
      updateImageConfig({ prompt: result.prompt });
    } else if (result.variations?.length) {
      updateImageConfig({ prompt: result.variations[0] });
    }
  };

  const handleToggleStylePreset = (presetId: string, modifier: string) => {
    if (imageConfig.activeStylePresets.includes(presetId)) {
      updateImageConfig({
        activeStylePresets: imageConfig.activeStylePresets.filter((id) => id !== presetId),
        prompt: imageConfig.prompt.replace(`, ${modifier}`, '').replace(modifier, '').trim(),
      });
    } else {
      updateImageConfig({
        activeStylePresets: [...imageConfig.activeStylePresets, presetId],
        prompt: imageConfig.prompt ? `${imageConfig.prompt}, ${modifier}` : modifier,
      });
    }
  };

  const isGpuAvailable = gpuAvailable;
  const isFavorited = favoritePrompts.includes(imageConfig.prompt.trim());
  const openRouterImageEnabled =
    imageConfig.generationType === 'image' &&
    activeAccount?.preferences.imageGenerationProvider === 'openrouter';
  const huggingFaceImageEnabled =
    imageConfig.generationType === 'image' &&
    activeAccount?.preferences.imageGenerationProvider === 'huggingface';
  const huggingFaceVideoEnabled =
    imageConfig.generationType === 'video' &&
    activeAccount?.preferences.videoGenerationProvider === 'huggingface';
  // Any route that runs entirely off-device. These bypass the local backend,
  // so backend-offline state and local runtime preflight must not gate them.
  const hostedImageEnabled = openRouterImageEnabled || huggingFaceImageEnabled;
  const hostedRouteEnabled = hostedImageEnabled || huggingFaceVideoEnabled;
  const openRouterImageModel = activeAccount?.preferences.openRouterImageModel.trim() ?? '';
  const huggingFaceImageModel = activeAccount?.preferences.huggingFaceImageModel?.trim() ?? '';
  const huggingFaceVideoModel = activeAccount?.preferences.huggingFaceVideoModel?.trim() ?? '';
  // #42: footer mirror of the click-time hosted LoRA gate - the HuggingFace
  // route runs exactly one flux Hub-hosted LoRA at weight 1.0; anything else
  // surfaces its specific unmet condition here before the click.
  const huggingFaceLoraDecision =
    huggingFaceImageEnabled && refConfig.loraConfigs.length > 0
      ? resolveHuggingFaceLoraAdapter(toLoraSelections(refConfig.loraConfigs), availableModels)
      : null;
  const openRouterImageWarning = openRouterImageEnabled
    ? !activeAccount?.openRouter.apiKeyStored
      ? 'OpenRouter is selected for still images, but no API key is stored for the active account.'
      : !openRouterImageModel
        ? 'Select an OpenRouter still-image model in Settings before generating.'
        : resolvedCanvasControlLayers.visibleLayerCount > 0 ||
            resolvedCanvasControlLayers.controlnet.length > 0 ||
            resolvedCanvasControlLayers.referenceImages.length > 0 ||
            Boolean(resolvedCanvasControlLayers.inpaint) ||
            resolvedCanvasControlLayers.errors.length > 0
          ? 'OpenRouter still-image routing currently supports prompt-only generations. Switch the active account back to Local for ControlNet, inpaint, or reference-image passes.'
          : refConfig.loraConfigs.length > 0
            ? OPENROUTER_LORA_UNSUPPORTED_MESSAGE
            : null
    : null;
  // HuggingFace hosted still-image routing is prompt-only for guided passes:
  // the Inference Providers API documents no ControlNet/inpaint contract, so
  // ControlNet, inpaint, reference images, and misconfigured layers must stay
  // on the local backend. This footer predicate mirrors the click-time guards
  // (huggingFaceUnsupportedInputs + the #42 LoRA gate) so the route is never
  // shown ready when it would be rejected at generate time.
  const huggingFaceImageWarning = huggingFaceImageEnabled
    ? !activeAccount?.huggingFace?.tokenStored
      ? 'HuggingFace is selected for still images, but no token is stored for the active account.'
      : !huggingFaceImageModel
        ? 'Select a HuggingFace still-image model in Settings before generating.'
        : resolvedCanvasControlLayers.visibleLayerCount > 0 ||
            resolvedCanvasControlLayers.controlnet.length > 0 ||
            resolvedCanvasControlLayers.referenceImages.length > 0 ||
            Boolean(resolvedCanvasControlLayers.inpaint) ||
            resolvedCanvasControlLayers.errors.length > 0
          ? 'HuggingFace still-image routing supports prompt-only generations. Switch the active account back to Local for ControlNet, inpaint, or reference-image passes.'
          : huggingFaceLoraDecision && !huggingFaceLoraDecision.ok
            ? huggingFaceLoraDecision.reason
            : null
    : null;
  const huggingFaceVideoWarning = huggingFaceVideoEnabled
    ? !activeAccount?.huggingFace?.tokenStored
      ? 'HuggingFace is selected for video, but no token is stored for the active account.'
      : !huggingFaceVideoModel
        ? 'Select a HuggingFace video model in Settings before generating.'
        : null
    : null;
  const hostedRouteWarning = openRouterImageWarning ?? huggingFaceImageWarning ?? huggingFaceVideoWarning;
  const currentModel = imageConfig.generationType === 'image'
    ? openRouterImageEnabled
      ? openRouterImageModel || 'OpenRouter model not set'
      : huggingFaceImageEnabled
        ? huggingFaceImageModel || 'HuggingFace model not set'
        : imageConfig.model
    : huggingFaceVideoEnabled
      ? huggingFaceVideoModel || 'HuggingFace model not set'
      : imageConfig.videoModel;
  // SVD's reference requirement is a local-pipeline rule; hosted video routes
  // do not run the SVD checkpoint, so the rule must not gate them.
  const videoModelRequiresReference =
    imageConfig.generationType === 'video' && !huggingFaceVideoEnabled && imageConfig.videoModel === 'svd';
  const estimatedDuration = imageConfig.generationType === 'image'
    ? hostedImageEnabled
      ? '30-90s'
      : '15-30s'
    : huggingFaceVideoEnabled
      ? '1-3min'
      : '2-5min';

  const isGenerateSectionCollapsed = useCallback(
    (sectionId: GenerateCollapsibleSectionId) => collapsedGenerateSections.includes(sectionId),
    [collapsedGenerateSections],
  );

  const toggleGenerateSection = useCallback(
    (sectionId: GenerateCollapsibleSectionId) => {
      setGenerateSectionCollapsed(sectionId, !collapsedGenerateSections.includes(sectionId));
    },
    [collapsedGenerateSections, setGenerateSectionCollapsed],
  );

  const referenceSummary = totalReferenceItems > 0
    ? `${totalReferenceItems} reference image${totalReferenceItems === 1 ? '' : 's'} across ${activeReferenceSetCount} set${activeReferenceSetCount === 1 ? '' : 's'}${motionReferenceLabel ? `, primary ${motionReferenceLabel}` : ''}`
    : selectedTimelineSourceImage
      ? `Timeline source ready${selectedTimelineSourceLabel ? `: ${selectedTimelineSourceLabel}` : ''}`
      : videoModelRequiresReference
        ? 'Reference image required for Stable Video Diffusion'
        : 'No reference media attached';
  const controlLayersSummary = resolvedCanvasControlLayers.visibleLayerCount > 0
    ? `${resolvedCanvasControlLayers.visibleLayerCount} canvas layer${resolvedCanvasControlLayers.visibleLayerCount === 1 ? '' : 's'}, ${resolvedCanvasControlLayers.controlnet.length} ControlNet, ${resolvedCanvasControlLayers.referenceImages.length} reference${resolvedCanvasControlLayers.referenceImages.length === 1 ? '' : 's'}${resolvedCanvasControlLayers.inpaint ? ', inpaint ready' : ''}${resolvedCanvasControlLayers.errors.length > 0 ? ', action needed' : ''}, ${refConfig.loraConfigs.length} LoRA${refConfig.loraConfigs.length === 1 ? '' : 's'}`
    : `No canvas layers, ${refConfig.loraConfigs.length} LoRA${refConfig.loraConfigs.length === 1 ? '' : 's'}`;
  // Video timing (duration, fps) lives in the Motion section's VideoControls,
  // its single source of truth, so Advanced is an image-only section (#J8).
  const advancedSummary = `${advancedGeneration.steps} steps, CFG ${advancedGeneration.cfgScale}, ${advancedGeneration.scheduler}`;
  const timelineTargetSummary = activeTimelineClip
    ? `${activeTimelineClip.label} on ${activeTimelineTrack?.name ?? 'timeline'}${activeTimelineBinding ? ', AI-bound clip' : ', new variant target'}`
    : activeTimelineSequence
      ? `Append to ${activeTimelineSequence.name}`
      : null;
  const footerWarning = hostedRouteEnabled
    ? hostedRouteWarning
    : !backendConnected
      ? 'Backend offline. Start it from Settings before generating.'
      : imageConfig.generationType === 'image' && resolvedCanvasControlLayers.errors.length > 0
        ? resolvedCanvasControlLayers.errors[0]
        : imageConfig.generationType === 'image' && controlNetPreflight.errors.length > 0
          ? controlNetPreflight.errors[0]
          : imageConfig.generationType === 'image' && referencePreflight.errors.length > 0
            ? referencePreflight.errors[0]
            : videoModelRequiresReference && !videoSourceImage
              ? 'Stable Video Diffusion requires a start frame or reference image.'
              : null;
  const footerStatusLabel = genStatus.isGenerating
    ? `Generating ${imageConfig.generationType}`
    : activeTimelineClip
      ? `Ready to generate a timeline ${imageConfig.generationType} variant`
      : activeTimelineSequence
        ? `Ready to generate ${imageConfig.generationType} to the timeline`
        : openRouterImageEnabled
          ? 'Ready to generate image with OpenRouter'
          : huggingFaceImageEnabled
            ? 'Ready to generate image with HuggingFace'
            : huggingFaceVideoEnabled
              ? 'Ready to generate video with HuggingFace'
              : `Ready to generate ${imageConfig.generationType}`;
  const byokSupportLabel = openRouterImageEnabled
    ? 'OpenRouter BYOK'
    : huggingFaceImageEnabled || huggingFaceVideoEnabled
      ? 'HuggingFace BYOK'
      : null;
  // The run summary is a labelled readout: one row per fact, the label in the
  // instrument mono, the value in data mono. It replaces a line of values
  // joined by slashes, which read as one long string in a narrow dock.
  const runSummaryRows: Array<{ label: string; value: string }> = [
    { label: 'Model', value: currentModel },
    { label: 'Size', value: formatDimensions(dimensions.width, dimensions.height) },
    { label: 'Runtime', value: byokSupportLabel ?? (isGpuAvailable ? 'GPU' : 'CPU') },
    { label: 'Estimate', value: estimatedDuration },
    ...(genStatus.isGenerating && !hostedRouteEnabled
      ? [{ label: 'Step', value: `${Math.max(genStatus.step, 1)}/${advancedGeneration.steps}` }]
      : []),
  ];
  const generateActionLabel = activeTimelineClip
    ? 'Generate Clip Variant'
    : activeTimelineSequence
      ? 'Generate To Timeline'
      : `Generate ${imageConfig.generationType === 'image' ? 'Image' : 'Video'}`;
  const successMessage = activeTimelineSequence
    ? 'Generation completed and the result is attached to the timeline.'
    : 'Generation completed. Review the result in the gallery or assets panel.';

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-panel" data-testid="generate-panel">
      <h1 className="sr-only">Generate</h1>

      <OverBudgetFallbackDialog
        open={overBudgetCandidates !== null}
        candidates={overBudgetCandidates ?? []}
        onRouteTo={handleOverBudgetRouteTo}
        onRunLocally={handleOverBudgetRunLocally}
        onCancel={handleOverBudgetCancel}
      />

      <div className="h-0 flex-1 overflow-y-auto p-3 space-y-3">
        {/* Pinned inside the scroller rather than above it: here the mode
            switch sits in the same content box as the section cards, so the
            two share edges whatever width the scrollbar takes. The negative
            margins undo the scroller's padding so the band spans the dock.
            The switch is the whole band: its selected segment already says
            Image or Video, so no separate STILL / MOTION readout repeats it. */}
        <div className="sticky top-0 z-10 -mx-3 -mt-3 flex items-center justify-between gap-3 border-b border-border bg-panel px-3 py-2">
          <h2 id={workflowLabelId} className="type-section">Workflow</h2>
          <div className={SEGMENT_GROUP_CLASS} role="group" aria-labelledby={workflowLabelId}>
            {(['image', 'video'] as const).map((type) => {
              const isActive = imageConfig.generationType === type;
              return (
                <button
                  key={type}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => updateImageConfig({ generationType: type })}
                  className={segmentClass(isActive, 'min-w-16')}
                >
                  {type === 'image' ? 'Image' : 'Video'}
                </button>
              );
            })}
          </div>
        </div>
        <GenerateSectionCard
          sectionId="prompt"
          title="Prompt"
          description="Set the creative direction first, then keep your negative prompt close for cleanup passes."
        >
          <div className="relative">
            <PromptArea
              prompt={imageConfig.prompt}
              onPromptChange={(value) => updateImageConfig({ prompt: value })}
              negativePrompt={imageConfig.negativePrompt}
              onNegativePromptChange={(value) => updateImageConfig({ negativePrompt: value })}
              generationType={imageConfig.generationType}
              isFavorited={isFavorited}
              onRandomize={handleRandomPrompt}
              onEnhance={handleEnhancePrompt}
              onShowHistory={() => setShowHistory(!showHistory)}
              onToggleFavorite={() => toggleFavoritePrompt(imageConfig.prompt.trim())}
            />
            <PromptHistory
              isOpen={showHistory}
              onClose={() => setShowHistory(false)}
              onSelectPrompt={(prompt, negativePrompt) => {
                updateImageConfig({ prompt, negativePrompt });
                setShowHistory(false);
              }}
            />
          </div>
        </GenerateSectionCard>

        <GenerateSectionCard
          sectionId="style-model"
          title="Style and Model"
          description="Pick the visual treatment and runtime profile for this pass before you add heavier control layers."
        >
          <div className="space-y-4">
            <StylePresetsBar
              activePresets={imageConfig.activeStylePresets}
              onTogglePreset={handleToggleStylePreset}
            />

            {/* A titled group of route controls, not a single form field. */}
            <div className="space-y-3" role="group" aria-labelledby={modelRouterLabelId}>
              <div>
                <span id={modelRouterLabelId} className="block mono-label text-text-body">Model Router</span>
                <p className="mt-1 type-caption">
                  {openRouterImageEnabled
                    ? 'The active account is routing still images through OpenRouter. Local advanced canvas controls stay on the Local provider.'
                    : 'Pick the capability, runtime, and hardware profile for this generation.'}
                </p>
              </div>
              {openRouterImageEnabled ? (
                <RouteStatusCard
                  title="OpenRouter Still Image Route"
                  ready={Boolean(openRouterImageModel) && Boolean(activeAccount?.openRouter.apiKeyStored)}
                >
                  <dl className="mt-2 grid grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-3 gap-y-1">
                    <dt className="mono-label text-text-muted">Account</dt>
                    <dd className="truncate text-text-body" title={activeAccount?.name ?? undefined}>
                      {activeAccount?.name ?? 'No active account'}
                    </dd>
                    <dt className="mono-label text-text-muted">Model</dt>
                    <dd className="truncate data-mono text-text-body" title={openRouterImageModel || undefined}>
                      {openRouterImageModel || 'Not set in Settings'}
                    </dd>
                  </dl>
                  <p className="mt-2 type-caption">
                    Prompt, negative prompt, aspect ratio, and seed flow through OpenRouter.
                    ControlNet, inpaint, and canvas-guided passes remain local-only for now.
                  </p>
                </RouteStatusCard>
              ) : (
                <ModelSelector
                  value={currentModel}
                  onChange={(id) => {
                    if (imageConfig.generationType === 'image') updateImageConfig({ model: id });
                    else updateImageConfig({ videoModel: id });
                  }}
                  generationType={imageConfig.generationType}
                />
              )}
            </div>
          </div>
        </GenerateSectionCard>

        <GenerateSectionCard
          sectionId="reference-inputs"
          title="Reference Inputs"
          description="Images kept with the current run, the active scene, and the whole board."
          summary={referenceSummary}
          collapsible
          collapsed={isGenerateSectionCollapsed('reference-inputs')}
          onToggle={() => toggleGenerateSection('reference-inputs')}
        >
          <div className="space-y-4">
            <ReferenceMediaPanel
              testId="generate-run-reference-panel"
              title="Current Run"
              description="References recorded with this run."
              scope="adhoc"
              projectId={activeProjectId}
              sceneId={activeSceneId}
              preferredSlots={
                imageConfig.generationType === 'video'
                  ? ['motion', 'composition', 'character', 'style', 'pose']
                  : ['composition', 'style', 'character', 'pose', 'motion']
              }
            />

            {activeScene ? (
              <ReferenceMediaPanel
                testId="generate-scene-reference-panel"
                title={`${activeScene.name} Scene References`}
                description="Shot-specific references that should stay attached to the selected scene."
                scope="scene"
                projectId={activeProjectId}
                sceneId={activeScene.id}
              />
            ) : null}

            {activeProject ? (
              <ReferenceMediaPanel
                testId="generate-project-reference-panel"
                title={`${activeProject.name} Board References`}
                description="Board-level references that set shared style, character, and composition language."
                scope="project"
                projectId={activeProject.id}
              />
            ) : null}

            {imageConfig.generationType === 'image' ? (
              <div className="recessed-well space-y-3 px-3 py-3">
                <p data-testid="reference-inputs-hint" className="type-caption">
                  These images do not change a still image. To guide one, add a Reference, ControlNet
                  or Inpaint Mask layer in the Control tab on Canvas. Denoising strength applies to
                  the Reference and Inpaint Mask layers.
                </p>
                <Slider
                  label="Denoising strength"
                  value={refConfig.denoisingStrength}
                  min={DENOISING_STRENGTH_MIN}
                  max={DENOISING_STRENGTH_MAX}
                  step={0.05}
                  onChange={(value) => updateRefConfig({ denoisingStrength: value })}
                  valueFormatter={(v) => v.toFixed(2)}
                />
              </div>
            ) : (
              <p data-testid="reference-inputs-hint" className="type-caption">
                {huggingFaceVideoEnabled
                  ? 'Hosted video works from the prompt alone and ignores these images.'
                  : !videoReadsImage
                  ? 'This model works from the prompt alone and ignores these images. Stable Video Diffusion uses them.'
                  : startFrameImage
                  ? 'The Start Frame in Motion drives this run; references stay attached for later passes.'
                  : motionReferenceImage
                    ? `Primary motion reference ready${motionReferenceLabel ? `: ${motionReferenceLabel}` : ''}.`
                    : 'Attach at least one reference image when you need shot continuity or motion steering.'}
              </p>
            )}

            {videoModelRequiresReference && !videoSourceImage && (
              <p className="flex items-start gap-2 text-xs text-status-warning">
                <Led color="cue" className="mt-1" />
                Stable Video Diffusion requires a start frame or reference image before launch.
              </p>
            )}
          </div>
        </GenerateSectionCard>

        {imageConfig.generationType === 'video' && (
          <GenerateSectionCard
            sectionId="motion"
            title="Motion"
            description="Set the start frame and timing for motion generation so the run stays bounded."
          >
            <div className="space-y-4">
              <div>
                <CompactImageDropZone
                  label="Start Frame"
                  image={startFrameImage}
                  onImageChange={setStartFrameImage}
                />
                <p data-testid="start-frame-hint" className="mt-1.5 type-caption">
                  {huggingFaceVideoEnabled
                    ? 'Hosted video routes are prompt-only; the start frame is used on the Local route.'
                    : videoReadsImage
                    ? 'Stable Video Diffusion animates this image. Leave it empty to use the primary reference.'
                    : 'This model works from the prompt alone and ignores a start frame. Stable Video Diffusion uses one.'}
                </p>
              </div>
              <VideoControls
                duration={advancedGeneration.duration}
                fps={advancedGeneration.fps}
                onDurationChange={handleDurationChange}
                onFpsChange={handleFpsChange}
                frameLimit={
                  huggingFaceVideoEnabled
                    ? null
                    : (VIDEO_FRAME_LIMITS[selectedVideoBaseArch ?? ''] ?? null)
                }
              />
              {huggingFaceVideoEnabled ? (
                <p className="type-caption">
                  Hugging Face takes the prompt, length and seed. The model picks the size and frame rate, and
                  the negative prompt is not sent.
                </p>
              ) : null}
              <LoRAMixer
                configs={refConfig.loraConfigs}
                onChange={(value) => updateRefConfig({ loraConfigs: value })}
                baseArchitecture={selectedVideoBaseArch}
                onInsertTrigger={(trigger) =>
                  updateImageConfig({ prompt: appendTrigger(imageConfig.prompt, trigger) })
                }
                disabledReason={
                  videoLorasEnabled ? null : 'LoRA is not supported for this video model.'
                }
              />
            </div>
          </GenerateSectionCard>
        )}

        {imageConfig.generationType === 'image' && (
          <GenerateSectionCard
            sectionId="control-layers"
            title="Control Layers"
            description="Layer structural guidance and LoRAs only when the base prompt is already close."
            summary={controlLayersSummary}
            collapsible
            collapsed={isGenerateSectionCollapsed('control-layers')}
            onToggle={() => toggleGenerateSection('control-layers')}
          >
            <div className="space-y-4">
              <LoRAMixer
                configs={refConfig.loraConfigs}
                onChange={(value) => updateRefConfig({ loraConfigs: value })}
                baseArchitecture={selectedImageBaseArch}
                onInsertTrigger={(trigger) =>
                  updateImageConfig({ prompt: appendTrigger(imageConfig.prompt, trigger) })
                }
              />
            </div>
          </GenerateSectionCard>
        )}

        <GenerateSectionCard
          sectionId="output"
          title="Output"
          description="Dial the frame and expected runtime before you send the job."
          summary={`${formatDimensions(dimensions.width, dimensions.height)}, ${estimatedDuration}, ${isGpuAvailable ? 'GPU' : 'CPU'} mode`}
        >
          {/* The picker carries the output size; runtime and estimate live in
              the run summary below, so this section no longer repeats them. */}
          <AspectRatioPicker isLocalVideo={imageConfig.generationType === 'video' && !huggingFaceVideoEnabled} />
        </GenerateSectionCard>

        {imageConfig.generationType === 'image' && (
          <GenerateSectionCard
            sectionId="advanced"
            title="Advanced"
            description="Tune sampler behavior and seed only when the default pass is not enough."
            summary={advancedSummary}
            collapsible
            collapsed={isGenerateSectionCollapsed('advanced')}
            onToggle={() => toggleGenerateSection('advanced')}
          >
            <AdvancedGenerationSettings />
          </GenerateSectionCard>
        )}

        {genStatus.status === 'error' && (
          <motion.div
            role="alert"
            initial={reduced ? {} : { opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={transition}
            className="flex items-start gap-2 rounded-md border border-status-error-border bg-status-error-muted p-3"
          >
            <Led color="rec" className="mt-1.5" />
            <p className="min-w-0 break-words text-xs text-status-error">{genStatus.errorMessage}</p>
          </motion.div>
        )}

        {genStatus.status === 'success' && (
          <motion.div
            role="status"
            initial={reduced ? {} : { opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={transition}
            className="flex items-start gap-2 rounded-md border border-status-success-border bg-status-success-muted p-3"
          >
            <Led color="play" className="mt-1.5" />
            <p className="min-w-0 text-xs text-status-success">
              {successMessage}
            </p>
          </motion.div>
        )}

        {/* The run summary and readiness detail scroll with the form. Only the
            action itself (and any blocking warning) is pinned below, so the
            button is always on screen without the footer crowding the form. */}
        <div
          data-testid="generate-preflight-summary"
          className="recessed-well px-3 py-3"
        >
          <p className="type-caption">{footerStatusLabel}</p>
          <dl className="mt-2 grid grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-3 gap-y-1">
            {runSummaryRows.map((row) => (
              <div key={row.label} className="contents">
                <dt className="mono-label text-text-muted">{row.label}</dt>
                <dd className="truncate data-mono text-text-primary" title={row.value}>
                  {row.value}
                </dd>
              </div>
            ))}
            {timelineTargetSummary ? (
              <div className="contents">
                <dt className="mono-label text-text-muted">Target</dt>
                <dd
                  data-testid="generate-target-summary"
                  className="truncate text-xs text-text-body"
                  title={timelineTargetSummary}
                >
                  {timelineTargetSummary}
                </dd>
              </div>
            ) : null}
          </dl>
          {lastGuidedNotices.length > 0 && (
            <div data-testid="guided-notices" className="mt-3 border-t border-border pt-2">
              <span className="mono-label text-text-muted">Pass Notices</span>
              <ul className="mt-1 space-y-1">
                {lastGuidedNotices.map((notice) => (
                  <li key={notice} className="type-caption">
                    {notice}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        {/* Run-readiness preflight (M5): resolves the local runtime plan for
            the selected model. Hosted routes (OpenRouter, HuggingFace image,
            HuggingFace video) bypass the local pipeline, so no local model id
            is in play there. */}
        <PreflightFooter modelId={hostedRouteEnabled ? null : currentModel} />
      </div>

      <div className="flex-shrink-0 border-t border-border bg-panel p-3">
        {footerWarning && (
          <div data-testid="generate-preflight-warning" className="mb-2 flex items-start gap-2">
            <Led color="cue" className="mt-1.5" />
            <p className="min-w-0 flex-1 text-xs text-status-warning">{footerWarning}</p>
            {(controlNetPreflight.missingRecordIds.length > 0 ||
              referencePreflight.missingRecordIds.length > 0) && (
              <button
                type="button"
                onClick={() => setActiveTab('foundry')}
                className="mono-label flex-shrink-0 rounded-md px-2 py-1 text-status-warning transition hover:bg-elevated hover:text-text-primary"
              >
                Manage in Foundry
              </button>
            )}
          </div>
        )}
        <AnimatePresence mode="wait">
          {genStatus.isGenerating ? (
            <motion.div
              key="progress"
              data-testid="generation-progress"
              initial={reduced ? {} : { opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={reduced ? {} : { opacity: 0, scale: 0.98 }}
              transition={transition}
              className="relative overflow-hidden rounded-md border border-border bg-elevated"
            >
              <motion.div
                className="absolute inset-y-0 left-0 rounded-md"
                role="progressbar"
                aria-valuenow={Math.round(genStatus.progress)}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label="Generation progress"
                initial={{ width: 0 }}
                animate={{ width: `${genStatus.progress}%` }}
                transition={{ duration: 0.3, ease: 'easeOut' }}
                style={{
                  background: 'linear-gradient(90deg, var(--color-gradient-progress-start), var(--color-gradient-progress-end))',
                  boxShadow:
                    '0 0 12px var(--color-accent-primary-glow), inset 0 1px 0 var(--color-border-hover)',
                }}
              />

              <div className="relative flex h-11 items-center justify-between gap-3 px-3">
                <div className="flex min-w-0 items-center gap-2">
                  <BusyIndicator label="Generating" labelHidden />
                  <span className="data-mono text-text-primary">
                    Step {genStatus.step}/{advancedGeneration.steps}
                  </span>
                </div>

                <div className="flex flex-shrink-0 items-center gap-3">
                  <span className="data-mono text-text-primary">{Math.round(genStatus.progress)}%</span>
                  <button
                    type="button"
                    onClick={handleCancel}
                    disabled={!genStatus.isGenerating}
                    className="mono-label h-7 rounded-md bg-void/40 px-2 text-text-body transition hover:bg-void/60 hover:text-text-primary disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            </motion.div>
          ) : (
            <Button
              key="generate"
              type="button"
              data-testid="generate-button"
              onClick={handleGenerate}
              disabled={!imageConfig.prompt.trim()}
              size="lg"
              fullWidth
            >
              {generateActionLabel}
            </Button>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
