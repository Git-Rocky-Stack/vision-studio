import type { ProjectTemplate } from '@/types/template';
import type {
  PromptHistoryEntry,
  StylePreset,
  GenerationQueueItem,
  BatchResult,
  GenerationDraft,
  GenerateFormState,
  QuickFormState,
} from '@/types/generation';
import { BUILT_IN_STYLE_PRESETS } from '@/types/generation';
import type { AssetJobStatus, AssetRecord, DerivedAssetResult } from '@/types/assets';
import { createDerivedAssetRecord, upsertAssetsFromJobStatus } from '@/features/assets/assetRecords';
import { isAssetSyncSuppressed, resolveJobImageThumbnail } from '@/features/jobs/jobOutput';
import type { AppSet, AppGet, AppState, GenerationJob, BatchJob, RecentProject } from '../appStore.types';
import { withoutAssetMetadata, withoutAssets } from './collectionsSlice';

export const generationInitialState = {
  activeJobs: [] as GenerationJob[],
  completedJobs: [] as GenerationJob[],
  batchJobs: [] as BatchJob[],
  systemInfo: {
    gpuAvailable: false,
    comfyuiConnected: false,
    modelsCount: 0,
    backendConnected: false,
    backendRunning: false,
    bundledBackend: false,
  },
  promptHistory: [] as PromptHistoryEntry[],
  favoritePrompts: [] as string[],
  customStylePresets: [] as StylePreset[],
  stylePresets: BUILT_IN_STYLE_PRESETS as StylePreset[],
  userTemplates: [] as ProjectTemplate[],
  generationQueue: [] as GenerationQueueItem[],
  batchResults: [] as BatchResult[],
  comparisonMode: 'off' as const,
  comparisonImages: [] as string[],
  assetLibrary: [] as AssetRecord[],
  generationDraft: null as GenerationDraft | null,
  // Session-only: the Generate panel's form survives a remount, not a restart.
  generateForm: {
    prompt: '',
    negativePrompt: '',
    activeStylePresets: [],
    videoModel: 'ltx-video',
    denoisingStrength: 0.75,
    loraConfigs: [],
  } as GenerateFormState,
  // Quick Generate's form, kept while another panel is open.
  quickForm: { prompt: '', negativePrompt: '', model: 'flux-dev', ratio: 'Square' } as QuickFormState,
  // The template project whose settings the form last took, so a remount
  // does not re-apply them over the user's edits.
  generateFormTemplateSource: null as RecentProject | null,
  // #34 PR4: guided-pass notices from the most recent completed job
  // (session-only - never persisted).
  lastGuidedNotices: [] as string[],
  advancedGeneration: {
    generationType: 'image' as const,
    steps: 25,
    cfgScale: 7.5,
    scheduler: 'Euler a',
    clipSkip: 1,
    seed: -1,
    duration: 5,
    fps: 24,
  },
};

/**
 * Finished jobs kept for the session (newest first). Each entry carries the
 * full request params, so the history is bounded: enough for the review
 * surfaces and the iteration lineage, without growing for a whole session.
 */
export const COMPLETED_JOB_HISTORY_CAP = 30;

/** Generation-queue tiles kept for the Canvas strip (newest last). */
export const GENERATION_QUEUE_CAP = 24;

/**
 * A finished job's lifecycle fields. Once a job has settled they never change
 * again: a late push frame or a poll racing the completion reports them, and
 * must not move a completed job back to 'processing'.
 */
const SETTLED_LIFECYCLE_FIELDS = new Set<keyof GenerationJob>(['status', 'progress', 'step']);

function shallowEqualRecord<T extends object>(a: T, b: T): boolean {
  if (a === b) return true;
  const aKeys = Object.keys(a) as (keyof T)[];
  const bKeys = Object.keys(b) as (keyof T)[];
  if (aKeys.length !== bKeys.length) return false;
  return aKeys.every((key) => Object.is(a[key], b[key]));
}

export function createGenerationActions(set: AppSet, _get: AppGet) {
  return {
    updateGenerateForm: (patch: Partial<GenerateFormState>) =>
      set((state) => ({ generateForm: { ...state.generateForm, ...patch } })),
    updateQuickForm: (patch: Partial<QuickFormState>) =>
      set((state) => ({ quickForm: { ...state.quickForm, ...patch } })),
    setGenerateFormTemplateSource: (project: RecentProject | null) =>
      set({ generateFormTemplateSource: project }),
    addJob: (job: GenerationJob) => set((state) => ({
      activeJobs: [...state.activeJobs.filter((existing) => existing.id !== job.id), job],
    })),
    updateJob: (jobId: string, updates: Partial<GenerationJob>) => {
      const state = _get();
      const existingJob = state.activeJobs.find((job) => job.id === jobId);
      if (!existingJob) {
        // A finished job keeps its record in completedJobs. Its lifecycle is
        // settled: a late WS frame or a poll racing a cancel changes nothing
        // (and notifies no subscriber, schedules no persist write). Its other
        // fields can still be annotated, e.g. the params flags that mark a
        // superseded edit output.
        const finishedJob = state.completedJobs.find((job) => job.id === jobId);
        if (!finishedJob) return;
        const patch = Object.fromEntries(
          Object.entries(updates).filter(
            ([key]) => !SETTLED_LIFECYCLE_FIELDS.has(key as keyof GenerationJob),
          ),
        ) as Partial<GenerationJob>;
        if (
          (Object.keys(patch) as (keyof GenerationJob)[]).every((key) =>
            Object.is(finishedJob[key], patch[key]),
          )
        ) {
          return;
        }
        set((s) => ({
          completedJobs: s.completedJobs.map((job) => (job.id === jobId ? { ...job, ...patch } : job)),
        }));
        return;
      }
      // The push bridge and the job watcher's poll can report the same
      // progress; an update that changes no field must not re-render anything.
      if (
        (Object.keys(updates) as (keyof GenerationJob)[]).every((key) =>
          Object.is(existingJob[key], updates[key]),
        )
      ) {
        return;
      }

      const updatedJob = { ...existingJob, ...updates };
      const isTerminal =
        updatedJob.status === 'completed' ||
        updatedJob.status === 'failed' ||
        updatedJob.status === 'cancelled';

      // Timeline-native jobs stay attached to clips instead of polluting the iteration tree.
      if (updatedJob.status === 'completed' && updatedJob.params.source !== 'timeline') {
        // A loadable URL (the backend reports a relative /outputs/ path), or
        // the replacement result when the job's raw output was superseded.
        const thumbnail = resolveJobImageThumbnail(updatedJob, state.assetLibrary);
        // Lineage: a run started by forking or re-rolling an existing iteration
        // records that node as its parent. The pending pointer is consumed here
        // so a later, unrelated run still records as a root.
        const parentId = state.pendingIterationParentId;
        state.addIteration({
          job: updatedJob,
          parentId,
          thumbnail,
          ...(parentId && state.pendingIterationNewBranch
            ? { branchId: crypto.randomUUID() }
            : {}),
        });
        if (parentId) state.clearPendingIterationParent();
      }

      set((s) => {
        if (!isTerminal) {
          return { activeJobs: s.activeJobs.map((job) => job.id === jobId ? updatedJob : job) };
        }

        return {
          activeJobs: s.activeJobs.filter((job) => job.id !== jobId),
          completedJobs: [updatedJob, ...s.completedJobs.filter((job) => job.id !== jobId)].slice(
            0,
            COMPLETED_JOB_HISTORY_CAP,
          ),
        };
      });
    },
    removeJob: (jobId: string) => set((state) => {
      const job = state.activeJobs.find((j) => j.id === jobId);
      return {
        activeJobs: state.activeJobs.filter((j) => j.id !== jobId),
        completedJobs: job
          ? [job, ...state.completedJobs.filter((entry) => entry.id !== jobId)].slice(0, COMPLETED_JOB_HISTORY_CAP)
          : state.completedJobs,
      };
    }),
    deleteCompletedJob: (jobId: string) => set((state) => ({
      completedJobs: state.completedJobs.filter((j) => j.id !== jobId),
    })),
    // The health poll reports the same system info every 30s. A fresh object
    // with identical fields would still re-render every systemInfo subscriber.
    // `availability` is a fresh nested object on every report, so it is
    // compared by value (a few booleans and reasons).
    setSystemInfo: (info: AppState['systemInfo']) => {
      const current = _get().systemInfo;
      const { availability: currentAvailability, ...currentFlat } = current;
      const { availability: nextAvailability, ...nextFlat } = info;
      if (
        shallowEqualRecord(currentFlat, nextFlat) &&
        JSON.stringify(currentAvailability ?? null) === JSON.stringify(nextAvailability ?? null)
      ) {
        return;
      }
      set({ systemInfo: info });
    },
    addBatchJob: (batchJob: BatchJob) => set((state) => ({
      // Only the recent runs matter to the session; a long session of batches
      // must not grow this list without bound.
      batchJobs: [...state.batchJobs.filter((entry) => entry.id !== batchJob.id), batchJob].slice(-20),
    })),
    recordBatchJobOutcome: (batchId: string, jobId: string, outcome: 'completed' | 'failed') =>
      set((state) => {
        const batch = state.batchJobs.find((entry) => entry.id === batchId);
        if (!batch) return {};
        if (batch.completedJobs.includes(jobId) || batch.failedJobs.includes(jobId)) return {};
        const completedJobs = outcome === 'completed' ? [...batch.completedJobs, jobId] : batch.completedJobs;
        const failedJobs = outcome === 'failed' ? [...batch.failedJobs, jobId] : batch.failedJobs;
        const settledCount = completedJobs.length + failedJobs.length;
        const settled = settledCount >= batch.jobIds.length;
        const nextBatch: BatchJob = {
          ...batch,
          completedJobs,
          failedJobs,
          currentIndex: Math.min(settledCount, batch.jobIds.length),
          status: settled ? (completedJobs.length > 0 ? 'completed' : 'failed') : 'running',
        };
        return {
          batchJobs: state.batchJobs.map((entry) => (entry.id === batchId ? nextBatch : entry)),
          ...(settled && state.activeBatchId === batchId ? { activeBatchId: null } : {}),
        };
      }),
    addToPromptHistory: (entry: PromptHistoryEntry) => set((state) => ({
      promptHistory: [entry, ...state.promptHistory].slice(0, 50),
    })),
    toggleFavoritePrompt: (prompt: string) => set((state) => ({
      favoritePrompts: state.favoritePrompts.includes(prompt)
        ? state.favoritePrompts.filter((p) => p !== prompt)
        : [...state.favoritePrompts, prompt],
    })),
    addCustomStylePreset: (preset: StylePreset) => set((state) => ({
      customStylePresets: [...state.customStylePresets, preset],
    })),
    removeCustomStylePreset: (id: string) => set((state) => ({
      customStylePresets: state.customStylePresets.filter((p) => p.id !== id),
    })),
    addUserTemplate: (template: ProjectTemplate) => set((state) => ({
      userTemplates: [...state.userTemplates, template],
    })),
    updateUserTemplate: (id: string, updates: Partial<ProjectTemplate>) => set((state) => ({
      userTemplates: state.userTemplates.map((t) =>
        t.id === id ? { ...t, ...updates } : t
      ),
    })),
    deleteUserTemplate: (id: string) => set((state) => ({
      userTemplates: state.userTemplates.filter((t) => t.id !== id),
    })),
    addToGenerationQueue: (item: GenerationQueueItem) => set((state) => ({
      generationQueue: [...state.generationQueue.filter((entry) => entry.id !== item.id), item].slice(
        -GENERATION_QUEUE_CAP,
      ),
    })),
    updateGenerationQueueItem: (id: string, patch: Partial<Omit<GenerationQueueItem, 'id'>>) => {
      if (!_get().generationQueue.some((entry) => entry.id === id)) return;
      set((state) => ({
        generationQueue: state.generationQueue.map((entry) =>
          entry.id === id ? { ...entry, ...patch } : entry,
        ),
      }));
    },
    removeFromGenerationQueue: (id: string) => set((state) => ({
      generationQueue: state.generationQueue.filter((i) => i.id !== id),
    })),
    addBatchResult: (result: BatchResult) => set((state) => ({
      batchResults: [result, ...state.batchResults.filter((entry) => entry.id !== result.id)].slice(0, 200),
    })),
    toggleBatchResultFavorite: (id: string) => set((state) => ({
      batchResults: state.batchResults.map((r) =>
        r.id === id ? { ...r, isFavorite: !r.isFavorite } : r
      ),
    })),
    setComparisonMode: (mode: AppState['comparisonMode']) => set({ comparisonMode: mode }),
    setComparisonImages: (images: string[]) => set({ comparisonImages: images }),
    syncAssetsFromJobStatus: (status: AssetJobStatus) => {
      // The job's raw output was superseded by a renderer-side result (a Blend
      // Edges composite): registering it would list an intermediate, possibly
      // already deleted, next to the real result.
      if (isAssetSyncSuppressed(status.params)) return;
      const before = new Set(_get().assetLibrary.map((asset) => asset.id));
      set((state) => ({
        assetLibrary: upsertAssetsFromJobStatus(state.assetLibrary, status),
      }));
      // Feed genuinely-new assets to the tagger, which routes them by the
      // user's taggingMode. Without this the Settings tagging control writes a
      // preference nothing ever acts on.
      const arrived = _get()
        .assetLibrary.filter((asset) => !before.has(asset.id))
        .map((asset) => asset.id);
      if (arrived.length > 0) _get().enqueueForTagging(arrived);
    },
    // Every library delete also takes the asset out of its collections and
    // drops its analysis metadata.
    deleteAssetRecord: (assetId: string) => set((state) => {
      const removed = new Set([assetId]);
      return {
        assetLibrary: state.assetLibrary.filter((asset) => asset.id !== assetId),
        collections: withoutAssets(state.collections, removed),
        assetMetadata: withoutAssetMetadata(state.assetMetadata, removed),
      };
    }),
    toggleAssetFavorite: (assetId: string) => set((state) => ({
      assetLibrary: state.assetLibrary.map((asset) =>
        asset.id === assetId ? { ...asset, favorite: !asset.favorite } : asset
      ),
    })),
    clearBatchResults: () => set({ batchResults: [] }),
    removeBatchResults: (ids: string[]) => set((state) => ({
      batchResults: state.batchResults.filter((result) => !ids.includes(result.id)),
    })),
    removeAssetsByRoot: (rootPath: string) => set((state) => {
      const normalizedRoot = rootPath.replace(/\\/g, '/').replace(/\/$/, '');
      const removed = new Set<string>();
      const assetLibrary = state.assetLibrary.filter((asset) => {
        const normalizedPath = asset.path.replace(/\\/g, '/');
        const inRoot = normalizedPath.startsWith(`${normalizedRoot}/`) || normalizedPath.startsWith('/outputs/');
        if (inRoot) removed.add(asset.id);
        return !inRoot;
      });
      return {
        assetLibrary,
        collections: withoutAssets(state.collections, removed),
        assetMetadata: withoutAssetMetadata(state.assetMetadata, removed),
      };
    }),
    removeAssetRecordsByPaths: (paths: string[]) => set((state) => {
      const normalizedPaths = paths.map((value) => value.replace(/\\/g, '/'));
      const removed = new Set<string>();
      const assetLibrary = state.assetLibrary.filter((asset) => {
        const deleted = normalizedPaths.includes(asset.path.replace(/\\/g, '/'));
        if (deleted) removed.add(asset.id);
        return !deleted;
      });
      return {
        assetLibrary,
        collections: withoutAssets(state.collections, removed),
        assetMetadata: withoutAssetMetadata(state.assetMetadata, removed),
      };
    }),
    upsertDerivedAsset: (result: DerivedAssetResult, context: { prompt: string; negativePrompt?: string; model?: string; seed?: number; params?: Record<string, unknown> }) => set((state) => ({
      assetLibrary: createDerivedAssetRecord(state.assetLibrary, result, context),
    })),
    setGenerationDraft: (draft: GenerationDraft | null) => set({ generationDraft: draft }),
    setLastGuidedNotices: (notices: string[]) => set({ lastGuidedNotices: notices }),
    updateAdvancedGeneration: (patch: Partial<AppState['advancedGeneration']>) => set((state) => ({
      advancedGeneration: { ...state.advancedGeneration, ...patch },
    })),
  };
}
