/**
 * Central type definitions for the Vision Studio app store.
 *
 * This file owns the `AppState` interface and all locally-defined types
 * consumed by the store and its slices. Re-exports of external types are
 * also centralized here so consumers need only import from this module.
 */

// ---------------------------------------------------------------------------
// Re-exports of types from other modules
// ---------------------------------------------------------------------------

export type {
  WorkflowStepState,
  WorkflowStepRecord,
  WorkflowRunRecord,
  WorkflowRunInput,
  WorkflowExecutionIssue,
  WorkflowExecutionSummary,
  WorkflowRuntimeState,
  WorkflowExecutionContext,
  WorkflowExecutionValidationResult,
  WorkflowGraph,
  WorkflowGraphNode,
  WorkflowGraphInput,
  WorkflowGraphEdge,
  WorkflowRecord,
} from '@/types/workflow';

export type { ProjectTemplate } from '@/types/template';

export type { ModelInfo, ModelStatus } from '@/types/model';

export type { AspectRatio, ResolutionTier } from '@/types/resolution';

export type {
  TimelineMode,
  PlayState,
  KeyframeInterpolation,
  Keyframe,
  TimelineClipRetakeRangeStatus,
  TimelineClipRetakeRange,
  ClipRetakeTakeStatus,
  ClipRetakeTake,
  TimelineBeatMarker,
  TimelinePlayRange,
  TimelineSequence,
  TimelineTrack,
  TimelineClip,
  TimelineClipMoveOptions,
  TimelineClipTrimOptions,
  TimelineSplitResult,
  TimelineTransition,
  TimelineTransitionEdge,
  ClipGenerationBinding,
} from '@/types/timeline';

export type {
  MediaAsset,
  MediaAssetType,
  MediaAssetSource,
  ReferenceSet,
  ReferenceSetItem,
  ReferenceSlotType,
} from '@/types/media';

export type {
  PipelineStepType,
  PipelineStep,
  PipelineDefinition,
  StepExecutionStatus,
  StepExecutionResult,
  PipelineExecution,
} from '@/types/pipeline';

export type {
  TriState,
  AccelerationSettings,
  AppliedAcceleration,
} from '@/types/acceleration';

// ---------------------------------------------------------------------------
// Imports used only internally by AppState (not re-exported)
// ---------------------------------------------------------------------------

import type {
  Project,
  Scene,
  CharacterRef,
  ImportDraft,
  RegionLock,
  RegionMask,
  CanvasControlLayer,
  SceneStatus,
  MaskType,
} from '@/types/project';

import type {
  EditTool,
  Layer,
  EditHistoryEntry,
  ImageAdjustments,
  EditStroke,
  EditFilterState,
  RetouchStroke,
  ShapeKind,
  ShapeStyle,
} from '@/types/editor';

import type {
  PromptHistoryEntry,
  StylePreset,
  GenerationQueueItem,
  BatchResult,
  GenerationDraft,
  GenerateFormState,
  QuickFormState,
} from '@/types/generation';

import type {
  AssetJobStatus,
  AssetRecord,
  DerivedAssetResult,
} from '@/types/assets';

import type {
  AccelerationSettings,
  AppliedAcceleration,
  OptionalFeatureAvailability,
} from '@/types/acceleration';

import type {
  WorkflowRunInput,
  WorkflowRuntimeState,
  WorkflowGraphNode,
  WorkflowGraphEdge,
  WorkflowGraph,
  WorkflowRecord,
} from '@/types/workflow';

import type { ProjectTemplate } from '@/types/template';
import type {
  ModelRecord,
  DownloadJob,
  LibraryRoot,
  DetectedRoot,
  LayoutHint,
  SearchResult,
  SearchSource,
  ConsentKind,
  HardwareProfile,
  ProvisionStatus,
  RuntimePlan,
} from '@/types/model';

import type { AspectRatio, ResolutionTier } from '@/types/resolution';

import type { ActiveTab, ActiveSubMode, CenterView } from '@/types/navigation';

import type {
  IterationNode,
  IterationNodePatch,
  IterationBranch,
  IterationView,
  ComparisonMode as IterationComparisonMode,
  ComparisonIds,
} from '@/types/iteration';
import type { Collection, AssetTag, AssetMetadata, TaggingMode, SmartQuery } from '@/types/collections';

import type { PromptTemplate, CompositionLayerState } from '@/types/promptStudio';

import type {
  TimelineMode,
  PlayState,
  Keyframe,
  TimelineClipRetakeRange,
  ClipRetakeTake,
  TimelineBeatMarker,
  TimelineSequence,
  TimelineTrack,
  TimelineClip,
  TimelineClipMoveOptions,
  TimelineClipTrimOptions,
  TimelineSplitResult,
  TimelineTransition,
  TimelineTransitionEdge,
  TimelinePlayRange,
  ClipGenerationBinding,
} from '@/types/timeline';

import type {
  MediaAsset,
  ReferenceSet,
  ReferenceSetItem,
} from '@/types/media';

import type { PipelineDefinition, PipelineExecution } from '@/types/pipeline';
import type { GenerateCollapsibleSectionId, ReviewDensity } from './layoutPreferences';

// ---------------------------------------------------------------------------
// Local type definitions
// ---------------------------------------------------------------------------

/** Lightweight recent-project entry (file-system project, not the storyboard Project). */
export interface RecentProject {
  id: string;
  name: string;
  path: string;
  createdAt: Date;
  updatedAt: Date;
  thumbnail?: string;
  template?: ProjectTemplate;
}

export interface GenerationJobParams {
  prompt?: string;
  negativePrompt?: string;
  model?: string;
  steps?: number;
  cfgScale?: number;
  seed?: number;
  width?: number;
  height?: number;
  scheduler?: string;
  /** The raw output was superseded: job-status sync must not register it (features/jobs/jobOutput.ts). */
  suppressAssetSync?: boolean;
  /** Library path of the file that replaced the raw output (a Blend Edges composite). */
  replacedByAssetPath?: string;
  // Dynamic param bag: callers attach arbitrary backend params (control layers,
  // masks, reference images, etc.), so the index value is intentionally unknown.
  [key: string]: unknown;
}

export interface GenerationJobResult {
  images?: string[];
  video?: string;
  seed?: number;
  // Dynamic result bag mirroring the backend's open-ended job payload.
  [key: string]: unknown;
}

export interface GenerationJob {
  id: string;
  type: 'image' | 'video' | 'edit';
  status: 'pending' | 'processing' | 'completed' | 'failed' | 'cancelled';
  progress: number;
  params: GenerationJobParams;
  result?: GenerationJobResult;
  error?: string;
  /** Sampler step last reported for the run (image/video diffusion jobs). */
  step?: number;
  createdAt: Date;
  completedAt?: Date;
}

export interface BatchJob {
  id: string;
  name: string;
  prompts: string[];
  /** Backend job id per submitted prompt, index-aligned with `prompts`. */
  jobIds: string[];
  currentIndex: number;
  completedJobs: string[];
  failedJobs: string[];
  status: 'pending' | 'running' | 'completed' | 'failed';
  createdAt: Date;
}

/** One card in the Batch prompt queue (session state, never persisted). */
export interface BatchQueuePrompt {
  id: string;
  prompt: string;
  status: 'pending' | 'generating' | 'completed' | 'failed';
  /** Backend job id once the prompt has been submitted. */
  jobId?: string;
  /** Output path reported by the finished job. */
  result?: string;
  /** Seed submitted for (or reported by) this prompt's run. */
  seed?: number;
}

/**
 * How a batch assigns seeds: one fixed seed for every prompt, a run of
 * consecutive seeds from a base, or a fresh random seed per prompt.
 */
export type BatchSeedMode = 'random' | 'fixed' | 'increment';

export interface BatchSeedStrategy {
  mode: BatchSeedMode;
  /** Seed used by 'fixed', and the first seed of an 'increment' run. */
  baseSeed: number;
}

/** The settings every prompt of a local batch runs with. */
export interface BatchSettings {
  width: number;
  height: number;
  steps: number;
  cfgScale: number;
  model: string;
}

export interface BatchNotice {
  tone: 'error' | 'info';
  message: string;
}

/** Outcome of a model download control (enqueue / pause / resume / cancel). */
export type DownloadActionResult = { ok: true } | { ok: false; error: string };

export interface LayoutPreferences {
  leftDockWidth: number;
  rightDockWidth: number;
  rightDockCanvasRatios: [number, number];
  rightDockDualRatios: [number, number];
  rightDockTripleRatios: [number, number, number];
  reviewDensity: ReviewDensity;
  collapsedGenerateSections: GenerateCollapsibleSectionId[];
}

export interface StoryboardTimelineDerivationResult {
  projectId: string;
  sequenceId: string;
  sceneIds: string[];
  clipIds: string[];
  added: number;
  updated: number;
  skipped: number;
  placeholders: number;
}

// ---------------------------------------------------------------------------
// AppState - the central type for the entire store
// ---------------------------------------------------------------------------

export interface AppState {
  // --- UI State ------------------------------------------------------------
  activeViewerItemId: string | null;
  layoutPreferences: LayoutPreferences;

  // Navigation model
  activeTab: ActiveTab;
  activeSubMode: ActiveSubMode;
  centerView: CenterView;

  // Resolution
  aspectRatio: AspectRatio;
  resolutionTier: ResolutionTier;
  customWidth: number;
  customHeight: number;

  // --- Workflow ------------------------------------------------------------
  workflowRecords: WorkflowRecord[];
  activeWorkflowId: string;
  workflowRuntimeById: Record<string, WorkflowRuntimeState>;

  // --- Recent Projects (file-system level, not storyboard) ----------------
  currentProject: RecentProject | null;

  // --- Projects (Storyboard) -----------------------------------------------
  projects: Project[];
  activeProjectId: string | null;
  activeSceneId: string | null;
  storyboardImportDrafts: ImportDraft[];
  activeStoryboardImportDraftId: string | null;

  // --- Region Lock ---------------------------------------------------------
  regionMode: boolean;
  activeRegionId: string | null;
  activeMaskTool: MaskType | 'select';
  maskBrushSize: number;
  maskInverted: boolean;

  // --- Generation ----------------------------------------------------------
  /** Image-to-video start frame (a data URL) for the next video run. */
  startFrameImage: string | null;
  activeJobs: GenerationJob[];
  completedJobs: GenerationJob[];

  // --- Batch --------------------------------------------------------------
  batchJobs: BatchJob[];
  batchQueue: BatchQueuePrompt[];
  batchSeedStrategy: BatchSeedStrategy;
  batchSettings: BatchSettings;
  /** The batch whose jobs the job watcher is still tracking, if any. */
  activeBatchId: string | null;
  batchNotice: BatchNotice | null;

  // --- System --------------------------------------------------------------
  systemInfo: {
    gpuAvailable: boolean;
    gpuName?: string;
    gpuVram?: string;
    cudaVersion?: string;
    comfyuiConnected: boolean;
    modelsCount: number;
    backendConnected: boolean;
    backendRunning?: boolean;
    bundledBackend?: boolean;
    /** Optional-feature availability reported by the backend (absent = unknown). */
    availability?: OptionalFeatureAvailability;
  };

  // --- Models --------------------------------------------------------------
  availableModels: ModelRecord[];
  downloads: Record<string, DownloadJob>;
  libraryRoots: LibraryRoot[];
  detectedRoots: DetectedRoot[];
  // Hub search (M4) - transient, never persisted
  searchResults: SearchResult[];
  /** 'offline': the hub could not be reached; 'failed': it was reached but the search failed. */
  searchStatus: 'idle' | 'loading' | 'ready' | 'offline' | 'failed';
  searchQuery: string;
  searchSource: SearchSource;
  searchPage: number;
  searchWarning: string | null;
  nsfwOptIn: boolean;
  // Hardware snapshot (M5) - transient, never persisted (hardware can change
  // between sessions; the partialize allowlist excludes it)
  hardwareProfile: HardwareProfile | null;
  // #34 PR3: the GeneratePanel's live image-checkpoint selection, mirrored so
  // panels outside GeneratePanel (canvas layer properties) can show honest
  // per-checkpoint install/compat state. Session-only, never persisted.
  selectedImageModelId: string;

  // --- Provisioning (#34 installer PR3) ------------------------------------
  // Last-known auto-set snapshot from the backend orchestrator. Transient.
  provisionStatus: ProvisionStatus | null;
  // One in-flight provisioning user action at a time.
  provisionBusy: boolean;
  // Surfaced envelope failure from a provisioning user action.
  provisionActionError: string | null;
  // First-run overlay dismissal; persisted so a restart does not re-take-over.
  firstRunProvisionDismissed: boolean;

  // --- Prompt Intelligence -------------------------------------------------
  promptHistory: PromptHistoryEntry[];
  favoritePrompts: string[];
  stylePresets: StylePreset[];
  customStylePresets: StylePreset[];

  // --- Templates -----------------------------------------------------------
  userTemplates: ProjectTemplate[];

  // --- Generation Queue & Batch Results ------------------------------------
  generationQueue: GenerationQueueItem[];
  batchResults: BatchResult[];

  // --- Comparison ----------------------------------------------------------
  comparisonMode: 'off' | 'side-by-side' | 'slider' | 'onion' | 'grid';
  comparisonImages: string[];

  // --- Assets --------------------------------------------------------------
  assetLibrary: AssetRecord[];

  // --- Media Timeline Domain -----------------------------------------------
  mediaAssets: MediaAsset[];
  referenceSets: ReferenceSet[];
  timelineSequences: TimelineSequence[];
  timelineTracks: TimelineTrack[];
  timelineClips: TimelineClip[];
  clipRetakeTakes: ClipRetakeTake[];
  clipGenerationBindings: ClipGenerationBinding[];
  activeTimelineSequenceId: string | null;
  activeTimelineClipId: string | null;
  activeTimelineRetakeRangeId: string | null;
  activeTimelineRetakeTakeId: string | null;

  // --- Edit Mode ----------------------------------------------------------
  activeEditTool: EditTool;
  editLayers: Layer[];
  /** #32: layer selection shared by EditCanvas, LayerPanel, and TextControls. */
  selectedEditLayerId: string | null;
  /** #32: intrinsic pixel size of the loaded edit image (text placement). */
  currentImageSize: { width: number; height: number } | null;
  editHistory: EditHistoryEntry[];
  editHistoryIndex: number; // Current position in history (-1 = no history)
  currentImage: string | null;
  currentImageAssetPath: string | null;
  imageAdjustments: ImageAdjustments;
  /** Committed brush/eraser strokes, in image pixels; part of undo state. */
  editStrokes: EditStroke[];
  /** Filters-tab selection applied to the base image; part of undo state. */
  editFilters: EditFilterState;
  /** Brush colour; the eyedropper samples into it. */
  editBrushColor: string;
  editBrushSize: number;
  /** Before/After compare: true renders the base image without adjustments or filters. */
  editCompareOriginal: boolean;
  /** #34 PR2: shared AI-tool inpaint mask (Generative Fill / Object Removal). */
  editAiMask: RegionMask | null;
  editAiMaskTool: 'brush' | 'rectangle';
  editAiMaskBrushSize: number;
  editAiMaskDrawing: boolean;
  /** Committed Clone Stamp / Heal strokes, in image pixels; part of undo state. */
  editRetouchStrokes: RetouchStroke[];
  /** Clone Stamp / Heal brush hardness and opacity, 0-1. Size is editBrushSize. */
  editRetouchHardness: number;
  editRetouchOpacity: number;
  /** Alt+click sampling point, in image pixels. Null until one is set. */
  editCloneSource: { x: number; y: number } | null;
  /**
   * Aligned sampling: the source-minus-destination offset fixed by the first
   * stroke after a source is set, reused by later strokes until a new one.
   */
  editCloneOffset: { x: number; y: number } | null;
  /** Shape tool: kind drawn by the next drag, and the style new shapes and paths get. */
  editShapeKind: Exclude<ShapeKind, 'path'>;
  editShapeStyle: ShapeStyle;
  /** Pen tool: smooth curves through the anchors instead of straight segments. */
  editPenSmooth: boolean;
  /** Pen tool: anchors of the path being drawn, in image pixels. Null when idle. */
  editPenDraft: number[] | null;
  generationDraft: GenerationDraft | null;
  /** The Generate panel's form; session-only, survives a panel remount. */
  generateForm: GenerateFormState;
  quickForm: QuickFormState;
  /** The template project the Generate form last took its settings from. */
  generateFormTemplateSource: RecentProject | null;

  // --- Advanced Generation -------------------------------------------------
  advancedGeneration: {
    generationType: 'image' | 'video';
    steps: number;
    cfgScale: number;
    scheduler: string;
    clipSkip: number;
    seed: number;
    duration: number;
    fps: number;
  };
  /** #34 PR4: guided-pass notices from the most recent completed job (session-only). */
  lastGuidedNotices: string[];

  // --- Acceleration (M9 Performance) -------------------------------------------
  accelerationSettings: AccelerationSettings;
  lastAppliedAcceleration: AppliedAcceleration | null;

  // --- Prompt Studio ----------------------------------------------------------
  promptTemplates: PromptTemplate[];
  compositionLayers: CompositionLayerState;

  // --- Generation Preview ------------------------------------------------------
  stepImages: Map<number, string>;
  currentStep: number;
  totalSteps: number;
  isPreviewActive: boolean;
  previewJobId: string | null;
  previewError: string | null;

  // --- Iteration History ------------------------------------------------------
  iterationNodes: Map<string, IterationNode>;
  iterationBranches: IterationBranch[];
  activeIterationId: string | null;
  iterationView: IterationView;
  iterationComparisonMode: IterationComparisonMode;
  comparisonIds: ComparisonIds;
  /** Iteration the next generation descends from, if it was forked/re-rolled. */
  pendingIterationParentId: string | null;
  /** Whether that next generation opens its own branch. */
  pendingIterationNewBranch: boolean;

  // --- Collections ----------------------------------------------------------
  collections: Collection[];
  assetMetadata: Map<string, AssetMetadata>;
  availableTags: AssetTag[];
  taggingMode: TaggingMode;
  taggingQueue: string[];
  activeCollectionId: string | null;

  // --- Timeline ----------------------------------------------------------
  timelineMode: TimelineMode;
  playState: PlayState;
  currentTime: number;
  timelineFps: number;
  timelineLoop: boolean;
  timelineSpeed: number;
  onionSkinEnabled: boolean;
  onionSkinFrameCount: number;
  onionSkinOpacity: number;
  onionSkinDirection: 'prev' | 'next' | 'both';
  keyframes: Keyframe[];
  activeKeyframeId: string | null;

  // --- Pipeline ----------------------------------------------------------
  pipelines: PipelineDefinition[];
  activePipelineId: string | null;
  pipelineExecutions: PipelineExecution[];

  // --- Actions -------------------------------------------------------------

  // UI
  setActiveViewerItemId: (itemId: string | null) => void;
  setLeftDockWidth: (width: number) => void;
  setRightDockWidth: (width: number) => void;
  setRightDockCanvasRatios: (ratios: [number, number]) => void;
  setRightDockDualRatios: (ratios: [number, number]) => void;
  setRightDockTripleRatios: (ratios: [number, number, number]) => void;
  setReviewDensity: (density: ReviewDensity) => void;
  setGenerateSectionCollapsed: (sectionId: GenerateCollapsibleSectionId, collapsed: boolean) => void;
  setActiveTab: (tab: ActiveTab) => void;
  setActiveSubMode: (subMode: ActiveSubMode) => void;
  setCenterView: (view: CenterView) => void;

  // Resolution
  setAspectRatio: (ratio: AspectRatio) => void;
  setResolutionTier: (tier: ResolutionTier) => void;
  setCustomWidth: (width: number) => void;
  setCustomHeight: (height: number) => void;
  /** Sets the size controls to make a picture or clip of this size. */
  setGenerationSize: (width: number, height: number) => void;

  // Workflow
  setActiveWorkflow: (workflowId: string) => void;
  createWorkflowFromGraph: (name: string, graph: WorkflowGraph) => WorkflowRecord;
  setWorkflowStatus: (workflowId: string, status: WorkflowRecord['status']) => void;
  setWorkflowRuntimeState: (workflowId: string, patch: Partial<WorkflowRuntimeState>) => void;
  recordWorkflowRun: (workflowId: string, run: WorkflowRunInput) => void;
  addWorkflowNode: (
    workflowId: string,
    node: Omit<WorkflowGraphNode, 'id'>,
  ) => WorkflowGraphNode | null;
  moveWorkflowNode: (
    workflowId: string,
    nodeId: string,
    position: WorkflowGraphNode['position'],
  ) => void;
  updateWorkflowNode: (
    workflowId: string,
    nodeId: string,
    updates: Partial<Omit<WorkflowGraphNode, 'id'>>,
  ) => void;
  deleteWorkflowNode: (workflowId: string, nodeId: string) => void;
  connectWorkflowNodes: (
    workflowId: string,
    edge: Omit<WorkflowGraphEdge, 'id'>,
  ) => WorkflowGraphEdge | null;
  /** Remove the link into one node input (and its edge); a literal input is left alone. */
  disconnectWorkflowInput: (workflowId: string, nodeId: string, inputName: string) => void;
  deleteWorkflowEdge: (workflowId: string, edgeId: string) => void;
  setWorkflowGraphViewport: (
    workflowId: string,
    viewport: NonNullable<WorkflowGraph['viewport']>,
  ) => void;

  // Recent project / generation jobs
  setCurrentProject: (project: RecentProject | null) => void;
  addJob: (job: GenerationJob) => void;
  /**
   * Patch a job. Active jobs move through their lifecycle (a terminal status
   * moves them to completedJobs and records the iteration node); a finished
   * job's record in completedJobs takes non-lifecycle patches only.
   */
  /**
   * Patch a job. An active job moves through its lifecycle (a terminal status
   * moves it to completedJobs and records its iteration node); a finished
   * job's completedJobs record takes non-lifecycle patches only.
   */
  updateJob: (jobId: string, updates: Partial<GenerationJob>) => void;
  removeJob: (jobId: string) => void;
  deleteCompletedJob: (jobId: string) => void;
  setSystemInfo: (info: AppState['systemInfo']) => void;
  setAvailableModels: (models: ModelRecord[]) => void;
  setSelectedImageModelId: (modelId: string) => void;
  loadModels: () => Promise<void>;
  refreshDownloads: () => Promise<void>;
  enqueueDownload: (modelId: string) => Promise<DownloadActionResult>;
  pauseDownload: (modelId: string) => Promise<DownloadActionResult>;
  resumeDownload: (modelId: string) => Promise<DownloadActionResult>;
  cancelDownload: (modelId: string) => Promise<DownloadActionResult>;
  loadLibraryRoots: () => Promise<void>;
  addLibraryRoot: (path: string, layoutHint: LayoutHint) => Promise<void>;
  removeLibraryRoot: (rootId: string) => Promise<void>;
  scanLibraries: () => Promise<void>;
  detectLibraries: () => Promise<void>;
  searchModels: (query: string, source: SearchSource, page?: number) => Promise<void>;
  setNsfwOptIn: (optIn: boolean) => void;
  // Consent/convert return the backend envelope so callers can react to
  // failures - these deliberately do NOT follow the local-first swallow
  // pattern (a lost consent grant must surface, never vanish).
  grantConsent: (
    modelId: string,
    kind: ConsentKind,
    granted: boolean,
  ) => Promise<{ success?: boolean; error?: string; [k: string]: unknown }>;
  convertModel: (
    modelId: string,
  ) => Promise<{ success?: boolean; error?: string; [k: string]: unknown }>;
  // Hardware + preflight (M5). loadHardwareProfile is local-first (keeps the
  // last-known profile on failure); resolveRuntime deliberately does NOT
  // swallow - preflight truth must surface to the caller (same deviation as
  // consent/convert above).
  loadHardwareProfile: () => Promise<void>;
  resolveRuntime: (modelId: string) => Promise<RuntimePlan>;
  // Provisioning (#34 installer PR3). refresh is local-first (keeps the
  // last-known snapshot on failure); the user actions surface envelope
  // failures via provisionActionError (a lost start/cancel must never vanish).
  refreshProvisionStatus: () => Promise<void>;
  /** Provisions the core set, or only `modelIds` when given. */
  startProvisioning: (options?: { modelIds?: string[] }) => Promise<void>;
  pauseProvisioning: () => Promise<void>;
  resumeProvisioning: () => Promise<void>;
  cancelProvisioning: () => Promise<void>;
  reverifyProvisioning: () => Promise<void>;
  dismissFirstRunProvisioning: () => void;
  openFirstRunProvisioning: () => void;
  addBatchJob: (batchJob: BatchJob) => void;
  /** Records one batch job's terminal outcome; settles the batch when every job has one. */
  recordBatchJobOutcome: (batchId: string, jobId: string, outcome: 'completed' | 'failed') => void;

  // Batch prompt queue
  addBatchQueuePrompt: (prompt?: string) => void;
  appendBatchQueuePrompts: (prompts: string[]) => number;
  updateBatchQueuePrompt: (id: string, patch: Partial<Omit<BatchQueuePrompt, 'id'>>) => void;
  updateBatchQueuePromptByJob: (jobId: string, patch: Partial<Omit<BatchQueuePrompt, 'id' | 'jobId'>>) => void;
  removeBatchQueuePrompt: (id: string) => void;
  duplicateBatchQueuePrompt: (id: string) => void;
  moveBatchQueuePrompt: (activeId: string, overId: string) => void;
  clearBatchQueue: () => void;
  setBatchQueue: (prompts: BatchQueuePrompt[]) => void;
  setBatchSeedStrategy: (patch: Partial<BatchSeedStrategy>) => void;
  updateBatchSettings: (patch: Partial<BatchSettings>) => void;
  setActiveBatchId: (batchId: string | null) => void;
  setBatchNotice: (notice: BatchNotice | null) => void;

  // Prompt intelligence
  addToPromptHistory: (entry: PromptHistoryEntry) => void;
  toggleFavoritePrompt: (prompt: string) => void;
  addCustomStylePreset: (preset: StylePreset) => void;
  removeCustomStylePreset: (id: string) => void;

  // Templates
  addUserTemplate: (template: ProjectTemplate) => void;
  updateUserTemplate: (id: string, updates: Partial<ProjectTemplate>) => void;
  deleteUserTemplate: (id: string) => void;

  // Generation queue
  addToGenerationQueue: (item: GenerationQueueItem) => void;
  updateGenerationQueueItem: (id: string, patch: Partial<Omit<GenerationQueueItem, 'id'>>) => void;
  removeFromGenerationQueue: (id: string) => void;

  // Batch results
  addBatchResult: (result: BatchResult) => void;
  toggleBatchResultFavorite: (id: string) => void;

  // Comparison
  setComparisonMode: (mode: AppState['comparisonMode']) => void;
  setComparisonImages: (images: string[]) => void;

  // Assets
  syncAssetsFromJobStatus: (status: AssetJobStatus) => void;
  deleteAssetRecord: (assetId: string) => void;
  toggleAssetFavorite: (assetId: string) => void;
  clearBatchResults: () => void;
  removeAssetsByRoot: (rootPath: string) => void;
  removeAssetRecordsByPaths: (paths: string[]) => void;
  upsertDerivedAsset: (
    result: DerivedAssetResult,
    context: {
      prompt: string;
      negativePrompt?: string;
      model?: string;
      seed?: number;
      params?: Record<string, unknown>;
    },
  ) => void;
  removeBatchResults: (ids: string[]) => void;

  // Media timeline domain
  setActiveTimelineSequence: (id: string | null) => void;
  setActiveTimelineClip: (id: string | null) => void;
  setActiveTimelineRetakeRange: (id: string | null) => void;
  setActiveTimelineRetakeTake: (id: string | null) => void;
  upsertMediaAsset: (asset: MediaAsset) => void;
  createReferenceSet: (params: {
    name: string;
    scope: ReferenceSet['scope'];
    projectId?: string | null;
    sceneId?: string | null;
    clipId?: string | null;
    items?: ReferenceSetItem[];
    notes?: string;
    tags?: string[];
  }) => ReferenceSet;
  updateReferenceSet: (
    id: string,
    updates: Partial<Omit<ReferenceSet, 'id' | 'createdAt'>>,
  ) => void;
  deleteReferenceSet: (id: string) => void;
  setElementReferenceSetLink: (
    projectId: string,
    elementId: string,
    referenceSetId: string,
    linked: boolean,
  ) => void;
  ensureTimelineSequenceForProject: (
    projectId: string,
    params?: { name?: string; fps?: number },
  ) => TimelineSequence | null;
  createTimelineTrack: (
    sequenceId: string,
    params?: {
      kind?: TimelineTrack['kind'];
      name?: string;
      locked?: boolean;
      muted?: boolean;
      solo?: boolean;
      hidden?: boolean;
    },
  ) => TimelineTrack | null;
  updateTimelineTrack: (
    trackId: string,
    updates: Partial<Omit<TimelineTrack, 'id' | 'sequenceId'>>,
  ) => void;
  deleteTimelineTrack: (trackId: string) => void;
  createTimelineClip: (params: {
    trackId: string;
    mediaAssetId: string;
    sceneId?: string | null;
    startMs: number;
    durationMs: number;
    sourceInMs?: number;
    sourceOutMs?: number;
    transitionIn?: TimelineTransition | null;
    transitionOut?: TimelineTransition | null;
    gain?: number;
    fadeInMs?: number;
    fadeOutMs?: number;
    label?: string;
    posterUrl?: string | null;
    referenceSetIds?: string[];
    generationBindingId?: string | null;
    storyboardDerived?: boolean;
    storyboardBeatMarkers?: TimelineBeatMarker[];
    storyboardDerivedAt?: string | null;
    retakeRanges?: TimelineClipRetakeRange[];
  }) => TimelineClip | null;
  updateTimelineClip: (
    clipId: string,
    updates: Partial<Omit<TimelineClip, 'id' | 'trackId' | 'createdAt'>>,
  ) => void;
  moveTimelineClip: (clipId: string, updates: TimelineClipMoveOptions) => void;
  trimTimelineClip: (clipId: string, updates: TimelineClipTrimOptions) => void;
  splitTimelineClip: (clipId: string, splitMs: number) => TimelineSplitResult | null;
  duplicateTimelineClip: (clipId: string) => TimelineClip | null;
  setTimelineClipTransition: (
    clipId: string,
    edge: TimelineTransitionEdge,
    transition: TimelineTransition | null,
  ) => void;
  deleteTimelineClip: (clipId: string) => void;
  createTimelineClipRetakeRange: (
    clipId: string,
    params: {
      startMs: number;
      endMs: number;
    },
  ) => TimelineClipRetakeRange | null;
  updateTimelineClipRetakeRange: (
    clipId: string,
    rangeId: string,
    updates: Partial<Omit<TimelineClipRetakeRange, 'id' | 'clipId' | 'createdAt'>>,
  ) => void;
  deleteTimelineClipRetakeRange: (clipId: string, rangeId: string) => void;
  createClipRetakeTake: (params: {
    clipId: string;
    retakeRangeId: string;
    mediaAssetId?: string | null;
    prompt?: string;
    negativePrompt?: string;
    model?: string;
    settings?: Record<string, unknown>;
    referenceSetIds?: string[];
  }) => ClipRetakeTake | null;
  updateClipRetakeTake: (
    takeId: string,
    updates: Partial<Omit<ClipRetakeTake, 'id' | 'clipId' | 'retakeRangeId' | 'createdAt'>>,
  ) => void;
  deleteClipRetakeTake: (takeId: string) => void;
  acceptClipRetakeTake: (takeId: string) => void;
  rejectClipRetakeTake: (takeId: string) => void;
  revertClipRetakeRange: (clipId: string, rangeId: string) => void;
  setTimelineSequencePlayRange: (sequenceId: string, range: TimelinePlayRange | null) => void;
  upsertClipGenerationBinding: (binding: ClipGenerationBinding) => void;
  deriveStoryboardTimeline: (
    projectId: string,
    options?: {
      sceneIds?: string[];
    },
  ) => StoryboardTimelineDerivationResult | null;
  /**
   * Writes the storyboard's scene transitions onto the outgoing edge of each
   * storyboard-derived clip (features/timeline/storyboardTransitions.ts),
   * limited to one sequence or some scenes. Returns how many clips changed.
   * deriveStoryboardTimeline runs it for the sequence it builds.
   */
  syncStoryboardTransitions: (
    projectId: string,
    scope?: { sequenceId?: string | null; sceneIds?: readonly string[] },
  ) => number;

  // Video generation
  setStartFrameImage: (image: string | null) => void;

  // Generation draft & advanced generation
  setGenerationDraft: (draft: GenerationDraft | null) => void;
  updateGenerateForm: (patch: Partial<GenerateFormState>) => void;
  updateQuickForm: (patch: Partial<QuickFormState>) => void;
  setGenerateFormTemplateSource: (project: RecentProject | null) => void;
  updateAdvancedGeneration: (patch: Partial<AppState['advancedGeneration']>) => void;
  setLastGuidedNotices: (notices: string[]) => void;

  // Acceleration (M9 Performance)
  updateAccelerationSettings: (patch: Partial<AccelerationSettings>) => void;
  setLastAppliedAcceleration: (applied: AppliedAcceleration | null) => void;

  // Prompt Studio
  addUserPromptTemplate: (template: PromptTemplate) => void;
  deleteUserPromptTemplate: (id: string) => void;
  togglePromptTemplateFavorite: (id: string) => void;
  setCompositionLayerVisibility: (layer: keyof CompositionLayerState, visible: boolean) => void;
  setCompositionLayerOpacity: (layer: keyof CompositionLayerState, opacity: number) => void;
  applyPromptTemplate: (id: string, mode: 'replace' | 'merge') => void;

  // Generation Preview
  addStepImage: (step: number, imageData: string) => void;
  setTotalSteps: (total: number) => void;
  beginPreview: (jobId: string, totalSteps: number) => void;
  setPreviewStep: (step: number) => void;
  setPreviewError: (message: string | null) => void;
  clearPreview: () => void;

  // Iteration History
  addIteration: (params: { job: GenerationJob; parentId: string | null; thumbnail: string; branchId?: string }) => void;
  /** Record which iteration the next generation descends from (creates no node). */
  setPendingIterationParent: (parentId: string | null, options?: { newBranch?: boolean }) => void;
  /** Forget any recorded lineage for the next generation. */
  clearPendingIterationParent: () => void;
  pinIteration: (id: string) => void;
  setIterationNote: (id: string, note: string) => void;
  /** Patch a recorded node's thumbnail / job snapshot / note / pin (no-op when absent or unchanged). */
  updateIterationNode: (id: string, patch: IterationNodePatch) => void;
  setActiveIteration: (id: string | null) => void;
  setIterationView: (view: IterationView) => void;
  setIterationComparisonMode: (mode: IterationComparisonMode) => void;
  toggleIterationComparison: (id: string) => void;
  swapIterationComparison: () => void;
  clearIterationComparison: () => void;
  deleteIterationBranch: (branchId: string) => void;

  // Collections
  createCollection: (params: { name: string; type: Collection['type']; smartQuery?: SmartQuery; isAutoGenerated?: boolean }) => Collection;
  deleteCollection: (id: string) => void;
  renameCollection: (id: string, name: string) => void;
  addAssetToCollection: (collectionId: string, assetId: string) => void;
  removeAssetFromCollection: (collectionId: string, assetId: string) => void;
  createSmartCollection: (params: { name: string; smartQuery: SmartQuery; isAutoGenerated?: boolean }) => Collection;
  refreshSmartCollection: (id: string) => void;
  analyzeAssets: (assetIds: string[]) => void;
  /** Analyse every library asset that has no metadata yet. */
  analyzeUntaggedAssets: () => void;
  /** Route new assets by the user's `taggingMode` (analyse now, queue, or skip). */
  enqueueForTagging: (assetIds: string[]) => void;
  /** Re-evaluate every smart collection against the current library + metadata. */
  refreshAllSmartCollections: () => void;
  setTaggingMode: (mode: TaggingMode) => void;
  addUserTag: (tag: AssetTag) => void;
  removeUserTag: (tagId: string) => void;
  setActiveCollection: (id: string | null) => void;

  // Edit mode
  setActiveEditTool: (tool: EditTool) => void;
  addEditLayer: (layer: Layer, historyLabel?: string) => void;
  updateEditLayer: (id: string, updates: Partial<Layer>, historyLabel?: string) => void;
  removeEditLayer: (id: string, historyLabel?: string) => void;
  reorderEditLayers: (layerIds: string[]) => void;
  addEditStroke: (stroke: EditStroke) => void;
  clearEditStrokes: () => void;
  setEditFilters: (filters: Partial<EditFilterState>) => void;
  setEditBrushColor: (color: string) => void;
  setEditBrushSize: (size: number) => void;
  setEditCompareOriginal: (on: boolean) => void;
  /** Jump to a history entry (the History popover). */
  jumpToEditHistory: (index: number) => void;
  setSelectedEditLayerId: (id: string | null) => void;
  setCurrentImageSize: (size: { width: number; height: number } | null) => void;
  undo: () => void;
  redo: () => void;
  canUndo: () => boolean;
  canRedo: () => boolean;
  setCurrentImage: (imagePath: string | null, assetPath?: string | null) => void;
  setImageAdjustments: (adjustments: Partial<ImageAdjustments>) => void;
  resetImageAdjustments: () => void;
  setEditAiMask: (mask: RegionMask | null) => void;
  setEditAiMaskTool: (tool: 'brush' | 'rectangle') => void;
  setEditAiMaskBrushSize: (size: number) => void;
  setEditAiMaskDrawing: (drawing: boolean) => void;
  addRetouchStroke: (stroke: RetouchStroke) => void;
  clearRetouchStrokes: () => void;
  setEditRetouchHardness: (hardness: number) => void;
  setEditRetouchOpacity: (opacity: number) => void;
  setEditCloneSource: (point: { x: number; y: number } | null) => void;
  setEditCloneOffset: (offset: { x: number; y: number } | null) => void;
  setEditShapeKind: (kind: Exclude<ShapeKind, 'path'>) => void;
  setEditShapeStyle: (style: Partial<ShapeStyle>) => void;
  setEditPenSmooth: (smooth: boolean) => void;
  setEditPenDraft: (points: number[] | null) => void;

  // Project CRUD
  createProject: (name: string, dimensions?: { width: number; height: number }) => Project;
  deleteProject: (id: string) => void;
  setActiveProject: (id: string | null) => void;
  updateProject: (
    id: string,
    updates: Partial<Pick<Project, 'name' | 'dimensions' | 'fps' | 'metadata' | 'timelineSequenceId' | 'referenceSetIds'>>,
  ) => void;
  upsertStoryboardImportDraft: (draft: ImportDraft) => ImportDraft;
  createStoryboardImportDraftFromText: (
    projectId: string,
    sourceText: string,
    options?: {
      title?: string;
    },
  ) => ImportDraft | null;
  commitStoryboardImportDraft: (
    draftId: string,
  ) => {
    projectId: string;
    sceneIds: string[];
    elementIds: string[];
  } | null;
  deleteStoryboardImportDraft: (id: string) => void;
  setActiveStoryboardImportDraft: (id: string | null) => void;

  // Scene CRUD
  addScene: (projectId: string, config?: Partial<Scene>) => Scene;
  deleteScene: (projectId: string, sceneId: string) => void;
  reorderScenes: (projectId: string, sceneIds: string[]) => void;
  duplicateScene: (projectId: string, sceneId: string) => Scene | undefined;
  setActiveScene: (id: string | null) => void;
  updateScene: (projectId: string, sceneId: string, updates: Partial<Scene>) => void;
  setSceneStatus: (projectId: string, sceneId: string, status: SceneStatus) => void;

  // Character CRUD
  addCharacter: (projectId: string, char: Omit<CharacterRef, 'id' | 'projectId'>) => CharacterRef;
  updateCharacter: (projectId: string, charId: string, updates: Partial<CharacterRef>) => void;
  deleteCharacter: (projectId: string, charId: string) => void;
  assignCharacterToScene: (projectId: string, sceneId: string, charId: string) => void;
  removeCharacterFromScene: (projectId: string, sceneId: string, charId: string) => void;

  // Region lock CRUD
  createRegionLock: (sceneId: string, frameId: string, config: Partial<RegionLock>) => RegionLock;
  updateRegionLock: (sceneId: string, lockId: string, updates: Partial<RegionLock>) => void;
  deleteRegionLock: (sceneId: string, lockId: string) => void;
  createCanvasControlLayer: (
    sceneId: string,
    config?: Partial<Omit<CanvasControlLayer, 'id' | 'sceneId'>>,
  ) => CanvasControlLayer | null;
  updateCanvasControlLayer: (
    sceneId: string,
    layerId: string,
    updates: Partial<Omit<CanvasControlLayer, 'id' | 'sceneId'>>,
  ) => void;
  deleteCanvasControlLayer: (sceneId: string, layerId: string) => void;
  duplicateCanvasControlLayer: (sceneId: string, layerId: string) => CanvasControlLayer | null;
  reorderCanvasControlLayers: (sceneId: string, layerIds: string[]) => void;
  setActiveCanvasControlLayerId: (sceneId: string, layerId: string | null) => void;

  // Region mode state
  setRegionMode: (mode: boolean) => void;
  setActiveRegionId: (id: string | null) => void;
  setActiveMaskTool: (tool: MaskType | 'select') => void;
  setMaskBrushSize: (size: number) => void;
  toggleMaskInverted: () => void;

  // Timeline
  setTimelineMode: (mode: TimelineMode) => void;
  timelinePlay: () => void;
  timelinePause: () => void;
  timelineStop: () => void;
  toggleTimelinePlayback: () => void;
  seekTo: (time: number) => void;
  seekBy: (deltaMs: number) => void;
  setTimelineFps: (fps: number) => void;
  setTimelineSpeed: (speed: number) => void;
  toggleTimelineLoop: () => void;
  setOnionSkinEnabled: (enabled: boolean) => void;
  setOnionSkinFrameCount: (count: number) => void;
  setOnionSkinOpacity: (opacity: number) => void;
  setOnionSkinDirection: (dir: 'prev' | 'next' | 'both') => void;
  addKeyframe: (kf: Keyframe) => void;
  updateKeyframe: (id: string, updates: Partial<Keyframe>) => void;
  deleteKeyframe: (id: string) => void;
  setActiveKeyframeId: (id: string | null) => void;

  // Pipeline
  createPipeline: (params: { name: string; description: string; steps: import('@/types/pipeline').PipelineStep[] }) => void;
  updatePipeline: (id: string, updates: Partial<Pick<PipelineDefinition, 'name' | 'description' | 'steps'>>) => void;
  deletePipeline: (id: string) => void;
  duplicatePipeline: (id: string, newName: string) => void;
  /** Records a queued execution and returns its id; startPipelineRun executes it. */
  runPipeline: (pipelineId: string, sourceImageId: string) => string | null;
  updatePipelineExecution: (
    executionId: string,
    updates: Partial<Pick<PipelineExecution, 'status' | 'currentStepIndex' | 'finalOutput' | 'error'>>,
  ) => void;
  updatePipelineStepResult: (
    executionId: string,
    stepId: string,
    updates: Partial<Omit<import('@/types/pipeline').StepExecutionResult, 'stepId'>>,
  ) => void;
  cancelPipelineExecution: (executionId: string) => void;
  setActivePipelineId: (id: string | null) => void;
}

// ---------------------------------------------------------------------------
// Helper types for slice creators
// ---------------------------------------------------------------------------

export type AppSet = (
  partial: Partial<AppState> | ((state: AppState) => Partial<AppState>),
) => void;

export type AppGet = () => AppState;
