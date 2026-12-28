import { memo, type ReactNode, useCallback, useEffect, useMemo, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';

import { getActiveUserAccount, resolvePromptEnhancementRoute } from '@/features/accounts/providerRouting';
import { useAppStore } from '@/store/appStore';
import type { AppState } from '@/store/appStore.types';
import type { UserAccountSummary } from '@/types/electron';
import type { GenerationDraft, StylePreset } from '@/types/generation';
import { BUILT_IN_STYLE_PRESETS } from '@/types/generation';
import { computeDimensions } from '@/types/resolution';
import { cn } from '@/utils/cn';
import { Led } from '@/components/hardware';
import { DisclosureState } from '@/components/ui/DisclosureState';
import { SEGMENT_GROUP_CLASS, segmentClass } from '@/components/ui/segment';
import { PromptEnhancementToolkit } from './PromptEnhancementToolkit';
import { PromptTemplateLibrary } from './PromptTemplateLibrary';
import { TokenWeightedEditor } from './TokenWeightedEditor';
import {
  AI_DIRECTOR_DEFAULTS,
  enabledSources,
  type AiDirectorSettings,
  type ContextProvenanceItem,
} from '../../../shared/retrieval';
import { inferModelFamily } from '@/features/director/inferModelFamily';

interface CollapsibleSectionProps {
  title: string;
  defaultOpen?: boolean;
  children: ReactNode;
}

type StudioBannerState = {
  tone: 'success' | 'error' | 'info';
  message: string;
};

// The hosted call succeeded but the model's reply could not be read, so the
// service echoed the input back. Say so rather than claim an enhancement.
const FALLBACK_NOTICE = "The model's reply could not be read, so nothing was changed.";

const FEATURED_STYLE_PRESET_IDS = new Set([
  'cinematic',
  'photorealistic',
  'anime',
  'oil-painting',
  'storybook',
  'neon',
]);

function CollapsibleSection({
  title,
  defaultOpen = false,
  children,
}: CollapsibleSectionProps) {
  const [isOpen, setIsOpen] = useState(defaultOpen);

  return (
    <section className="flex flex-col border-t border-border pt-3">
      <h2>
        <button
          type="button"
          onClick={() => setIsOpen((prev) => !prev)}
          className="flex min-h-7 w-full items-center justify-between gap-3 text-left transition-colors duration-normal hover:text-text-primary"
          aria-expanded={isOpen}
        >
          <span className="type-section">{title}</span>
          <DisclosureState open={isOpen} />
        </button>
      </h2>
      {isOpen && <div className="mt-3">{children}</div>}
    </section>
  );
}

const TEXT_KEPT_NOTICE = 'You changed the text while the suggestion was on its way. Your text was kept.';

const BANNER_LED: Record<StudioBannerState['tone'], 'play' | 'rec' | 'jog'> = {
  success: 'play',
  error: 'rec',
  info: 'jog',
};

export const PromptStudioPanel = memo(function PromptStudioPanel() {
  const {
    generationDraft,
    setGenerationDraft,
    applyPromptTemplate,
    advancedGeneration,
    aspectRatio,
    resolutionTier,
    customWidth,
    customHeight,
    selectedImageModelId,
    generateForm,
  } = useAppStore(
    useShallow((state) => ({
      generationDraft: state.generationDraft,
      setGenerationDraft: state.setGenerationDraft,
      applyPromptTemplate: state.applyPromptTemplate,
      advancedGeneration: state.advancedGeneration,
      aspectRatio: state.aspectRatio,
      resolutionTier: state.resolutionTier,
      customWidth: state.customWidth,
      customHeight: state.customHeight,
      selectedImageModelId: state.selectedImageModelId,
      generateForm: state.generateForm,
    })),
  );

  const [activeAccount, setActiveAccount] = useState<UserAccountSummary | null>(null);
  const [banner, setBanner] = useState<StudioBannerState | null>(null);
  const [isEnhancing, setIsEnhancing] = useState(false);
  const [isExpanding, setIsExpanding] = useState(false);
  const [isNegativeSuggesting, setIsNegativeSuggesting] = useState(false);
  const [isStyleTransferOpen, setIsStyleTransferOpen] = useState(false);
  const [activeStylePresets, setActiveStylePresets] = useState<string[]>([]);
  const [aiDirector, setAiDirector] = useState<AiDirectorSettings>(AI_DIRECTOR_DEFAULTS);
  const [contextProvenance, setContextProvenance] = useState<ContextProvenanceItem[]>([]);
  const [contextMode, setContextMode] = useState<'semantic' | 'lexical' | undefined>(undefined);

  const draft = useMemo(
    () =>
      generationDraft ??
      buildDefaultGenerationDraft({
        advancedGeneration,
        aspectRatio,
        resolutionTier,
        customWidth,
        customHeight,
        selectedImageModelId,
        generateForm,
      }),
    [
      advancedGeneration,
      aspectRatio,
      customHeight,
      customWidth,
      generateForm,
      generationDraft,
      resolutionTier,
      selectedImageModelId,
    ],
  );
  const promptRoute = resolvePromptEnhancementRoute(activeAccount);
  const featuredStylePresets = useMemo(
    () => BUILT_IN_STYLE_PRESETS.filter((preset) => FEATURED_STYLE_PRESET_IDS.has(preset.id)),
    [],
  );

  const updateDraft = useCallback(
    (patch: Partial<GenerationDraft>) => {
      // The newest draft, not this render's: an answer that took a while must
      // not undo an edit made while it was on its way.
      setGenerationDraft({ ...(useAppStore.getState().generationDraft ?? draft), ...patch });
    },
    [draft, setGenerationDraft],
  );
  /** Applies a suggestion, unless the text it was made from has been changed since. */
  const applySuggestion = useCallback(
    (field: 'prompt' | 'negativePrompt', sent: string, suggestion: string): boolean => {
      const current = (useAppStore.getState().generationDraft ?? draft)[field];
      if (current !== sent) {
        setBanner({ tone: 'info', message: TEXT_KEPT_NOTICE });
        return false;
      }
      updateDraft({ [field]: suggestion });
      return true;
    },
    [draft, updateDraft],
  );

  const syncActiveAccount = useCallback(async () => {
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

  // M7: load the AI Director settings so prompt-assist can carry the augmentation
  // directive. Guarded so the panel renders without the preload settings API.
  useEffect(() => {
    if (!window.electron?.settings) return;
    let cancelled = false;
    window.electron.settings
      .get()
      .then((s) => {
        if (!cancelled) setAiDirector(s.aiDirector ?? AI_DIRECTOR_DEFAULTS);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        // Keep the defaults, but say so: prompt assist would otherwise run
        // without the user's AI Director sources and nobody would know why.
        setAiDirector(AI_DIRECTOR_DEFAULTS);
        setBanner({
          tone: 'error',
          message: `AI Director settings could not be loaded (${
            error instanceof Error ? error.message : 'unknown error'
          }). Prompt assist retries them on each request and uses the defaults meanwhile.`,
        });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const buildAugment = useCallback(
    async () => {
      // Re-read settings at call time: the Settings panel can toggle AI Director
      // while this panel stays mounted (DockView keeps tabs alive), so the
      // on-mount snapshot would otherwise go stale and send wrong provenance.
      let current = aiDirector;
      if (window.electron?.settings) {
        try {
          const s = await window.electron.settings.get();
          current = s.aiDirector ?? AI_DIRECTOR_DEFAULTS;
        } catch {
          // Keep the last-known settings if the read fails.
        }
      }
      return current.enabled
        ? { sources: enabledSources(current), modelFamily: inferModelFamily(draft.model) }
        : undefined;
    },
    [aiDirector, draft.model],
  );

  const handleApplyTemplate = useCallback(
    (id: string, mode: 'replace' | 'merge') => {
      applyPromptTemplate(id, mode);
      setBanner({
        tone: 'info',
        message: mode === 'replace' ? 'Template replaced the current draft prompt.' : 'Template merged into the current draft prompt.',
      });
    },
    [applyPromptTemplate],
  );

  const handleTemplatesChanged = useCallback((message: string) => {
    setBanner({ tone: 'success', message });
  }, []);

  const handleEnhance = useCallback(async () => {
    if (!draft.prompt.trim()) {
      setBanner({ tone: 'error', message: 'Enter a prompt before running AI enhancement.' });
      return;
    }

    const nextActiveAccount = await syncActiveAccount().catch(() => activeAccount);
    const nextRoute = resolvePromptEnhancementRoute(nextActiveAccount ?? null);
    if (nextRoute.error) {
      setBanner({ tone: 'error', message: nextRoute.error });
      return;
    }

    setIsEnhancing(true);
    try {
      const result = await window.electron.generation.enhancePrompt({
        prompt: draft.prompt,
        mode: 'clarify',
        augment: await buildAugment(),
      });
      if (result.success && result.fallback) {
        setBanner({ tone: 'info', message: FALLBACK_NOTICE });
        return;
      }
      if (!result.success || !result.prompt) {
        throw new Error(result.error || 'Prompt enhancement failed.');
      }

      if (!applySuggestion('prompt', draft.prompt, result.prompt)) return;
      setContextProvenance(result.provenance ?? []);
      setContextMode(result.contextMode);
      setBanner({
        tone: 'success',
        message:
          nextRoute.provider === 'openrouter'
            ? 'Prompt enhanced through the active OpenRouter account.'
            : nextRoute.provider === 'huggingface'
              ? 'Prompt enhanced through the active HuggingFace account.'
              : 'Prompt enhanced with the local prompt tools.',
      });
    } catch (error) {
      setBanner({
        tone: 'error',
        message: error instanceof Error ? error.message : 'Prompt enhancement failed.',
      });
    } finally {
      setIsEnhancing(false);
    }
  }, [activeAccount, applySuggestion, buildAugment, draft.prompt, syncActiveAccount]);

  const handleExpand = useCallback(async () => {
    if (!draft.prompt.trim()) {
      setBanner({ tone: 'error', message: 'Enter a prompt before expanding it.' });
      return;
    }

    const nextActiveAccount = await syncActiveAccount().catch(() => activeAccount);
    const nextRoute = resolvePromptEnhancementRoute(nextActiveAccount ?? null);
    if (nextRoute.error) {
      setBanner({ tone: 'error', message: nextRoute.error });
      return;
    }

    setIsExpanding(true);
    try {
      const result = await window.electron.generation.enhancePrompt({
        prompt: draft.prompt,
        mode: 'expand',
        augment: await buildAugment(),
      });
      if (result.success && result.fallback) {
        setBanner({ tone: 'info', message: FALLBACK_NOTICE });
        return;
      }
      if (!result.success || !result.prompt) {
        throw new Error(result.error || 'Prompt expansion failed.');
      }

      if (!applySuggestion('prompt', draft.prompt, result.prompt)) return;
      setContextProvenance(result.provenance ?? []);
      setContextMode(result.contextMode);
      setBanner({
        tone: 'success',
        message: 'Prompt expanded with richer detail and context.',
      });
    } catch (error) {
      setBanner({
        tone: 'error',
        message: error instanceof Error ? error.message : 'Prompt expansion failed.',
      });
    } finally {
      setIsExpanding(false);
    }
  }, [activeAccount, applySuggestion, buildAugment, draft.prompt, syncActiveAccount]);

  const handleNegativeSuggest = useCallback(async () => {
    if (!draft.prompt.trim()) {
      setBanner({ tone: 'error', message: 'Enter a prompt before requesting negative suggestions.' });
      return;
    }

    const nextActiveAccount = await syncActiveAccount().catch(() => activeAccount);
    const nextRoute = resolvePromptEnhancementRoute(nextActiveAccount ?? null);
    if (nextRoute.provider === 'openrouter' && nextRoute.error) {
      setBanner({ tone: 'error', message: nextRoute.error });
      return;
    }

    setIsNegativeSuggesting(true);
    try {
      const result = await window.electron.generation.suggestNegativePrompt({
        prompt: draft.prompt,
        negativePrompt: draft.negativePrompt,
        augment: await buildAugment(),
      });
      if (result.success && result.fallback) {
        setBanner({ tone: 'info', message: FALLBACK_NOTICE });
        return;
      }
      if (!result.success || !result.negativePrompt) {
        throw new Error(result.error || 'Negative prompt suggestion failed.');
      }

      if (!applySuggestion('negativePrompt', draft.negativePrompt, result.negativePrompt)) return;
      setContextProvenance(result.provenance ?? []);
      setContextMode(result.contextMode);
      const suggestionCount = result.suggestions?.length ?? 0;
      setBanner({
        tone: 'info',
        message:
          suggestionCount > 0
            ? `Updated negative prompt with ${suggestionCount} ${suggestionCount === 1 ? 'suggestion' : 'suggestions'}.`
            : 'Negative prompt suggestions are ready.',
      });
    } catch (error) {
      setBanner({
        tone: 'error',
        message: error instanceof Error ? error.message : 'Negative prompt suggestion failed.',
      });
    } finally {
      setIsNegativeSuggesting(false);
    }
  }, [activeAccount, applySuggestion, buildAugment, draft.negativePrompt, draft.prompt, syncActiveAccount]);

  const handleStyleTransferToggle = useCallback(() => {
    setIsStyleTransferOpen((prev) => !prev);
    setBanner(null);
  }, []);

  const handleToggleStylePreset = useCallback(
    (preset: StylePreset) => {
      if (activeStylePresets.includes(preset.id)) {
        setActiveStylePresets((prev) => prev.filter((entry) => entry !== preset.id));
        updateDraft({
          prompt: draft.prompt.replace(`, ${preset.modifier}`, '').replace(preset.modifier, '').trim(),
        });
        return;
      }

      setActiveStylePresets((prev) => [...prev, preset.id]);
      updateDraft({
        prompt: draft.prompt ? `${draft.prompt}, ${preset.modifier}` : preset.modifier,
      });
      setBanner({
        tone: 'info',
        message: `${preset.name} style modifiers added to the current draft prompt.`,
      });
    },
    [activeStylePresets, draft.prompt, updateDraft],
  );

  return (
    <div className="flex h-full flex-col gap-4 overflow-y-auto p-3">
      <h1 className="sr-only">Prompt Studio</h1>
      <div className="recessed-well p-3">
        <div className="flex min-w-0 items-center gap-2">
          <Led color={promptRoute.error ? 'cue' : 'play'} className="shrink-0" />
          <p className="type-section min-w-0 truncate" title={promptRoute.providerLabel}>
            {promptRoute.providerLabel}
          </p>
        </div>
        <p className="mt-1 type-caption">
          {promptRoute.provider === 'openrouter'
            ? `Account ${activeAccount?.name ?? 'No active account'} / Model ${promptRoute.model || 'OpenRouter default router'}`
            : promptRoute.provider === 'huggingface'
              ? `Account ${activeAccount?.name ?? 'No active account'} / Model ${promptRoute.model || 'HuggingFace default model'}`
              : 'Prompt tools run on this machine against the current draft.'}
        </p>
        {promptRoute.error ? (
          <p className="mt-2 type-caption text-status-warning">{promptRoute.error}</p>
        ) : null}
      </div>

      {banner ? (
        <div
          role="status"
          className={cn(
            'flex items-start gap-2 rounded-md border px-3 py-2',
            banner.tone === 'success' && 'border-status-success-border bg-status-success-muted',
            banner.tone === 'error' && 'border-status-error-border bg-status-error-muted',
            banner.tone === 'info' && 'border-border bg-elevated',
          )}
        >
          <Led color={BANNER_LED[banner.tone]} className="mt-1.5 shrink-0" />
          <p
            className={cn(
              'type-caption',
              banner.tone === 'success' && 'text-status-success',
              banner.tone === 'error' && 'text-status-error',
              banner.tone === 'info' && 'text-text-body',
            )}
          >
            {banner.message}
          </p>
        </div>
      ) : null}

      <CollapsibleSection title="Prompt Editor" defaultOpen>
        <div className="flex flex-col gap-4">
          <TokenWeightedEditor
            value={draft.prompt}
            onChange={(value) => updateDraft({ prompt: value })}
            label="Positive Prompt"
            placeholder="Describe what you want to generate"
          />
          <TokenWeightedEditor
            value={draft.negativePrompt}
            onChange={(value) => updateDraft({ negativePrompt: value })}
            label="Negative Prompt"
            placeholder="What to avoid in the generation"
          />
        </div>
      </CollapsibleSection>

      <CollapsibleSection title="Enhancement" defaultOpen={false}>
        <div className="space-y-3">
          <PromptEnhancementToolkit
            onEnhance={handleEnhance}
            onExpand={handleExpand}
            onNegativeSuggest={handleNegativeSuggest}
            onStyleTransfer={handleStyleTransferToggle}
            isEnhancing={isEnhancing}
            isExpanding={isExpanding}
            isNegativeSuggesting={isNegativeSuggesting}
            isStyleTransferActive={isStyleTransferOpen}
          />

          {contextProvenance.length > 0 ? (
            <div className="recessed-well p-3">
              <p className="mono-label text-text-muted">
                Context used: {contextProvenance.length} reference{contextProvenance.length === 1 ? '' : 's'}
                {contextMode === 'lexical' ? ' (lexical match)' : ''}
              </p>
              <ul className="mt-2 space-y-1">
                {contextProvenance.map((item, index) => (
                  <li key={index} className="type-caption truncate text-text-body" title={item.preview}>
                    <span className="data-mono text-text-muted">{item.label}</span> {item.preview}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {isStyleTransferOpen ? (
            <div className="recessed-well p-3">
              <p className="mono-label text-text-muted">Style presets</p>
              <p className="mt-1 type-caption">Add or remove a built-in style modifier.</p>
              <div className={cn(SEGMENT_GROUP_CLASS, 'mt-3')} role="group" aria-label="Style presets">
                {featuredStylePresets.map((preset) => {
                  const isActive = activeStylePresets.includes(preset.id);

                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => handleToggleStylePreset(preset)}
                      aria-pressed={isActive}
                      className={segmentClass(isActive)}
                    >
                      {preset.name}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}
        </div>
      </CollapsibleSection>

      <CollapsibleSection title="Templates" defaultOpen={false}>
        <PromptTemplateLibrary
          onApply={handleApplyTemplate}
          currentPrompt={draft.prompt}
          currentNegativePrompt={draft.negativePrompt}
          onTemplatesChanged={handleTemplatesChanged}
        />
      </CollapsibleSection>
    </div>
  );
});

export function buildDefaultGenerationDraft(
  state: Pick<
    AppState,
    | 'advancedGeneration'
    | 'aspectRatio'
    | 'resolutionTier'
    | 'customWidth'
    | 'customHeight'
    | 'selectedImageModelId'
    | 'generateForm'
  >,
): GenerationDraft {
  const dimensions = computeDimensions(
    state.aspectRatio,
    state.resolutionTier,
    state.customWidth,
    state.customHeight,
  );

  return {
    generationType: 'image',
    // Generate takes the draft over when it opens; its form then holds the text.
    prompt: state.generateForm.prompt,
    negativePrompt: state.generateForm.negativePrompt,
    width: dimensions.width,
    height: dimensions.height,
    steps: state.advancedGeneration.steps,
    cfgScale: state.advancedGeneration.cfgScale,
    // #33: carry the actually-selected checkpoint - a hardcoded id here made
    // Studio drafts silently retarget flux-dev.
    model: state.selectedImageModelId,
    scheduler: state.advancedGeneration.scheduler,
    seed: state.advancedGeneration.seed,
  };
}
