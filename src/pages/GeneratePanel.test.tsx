import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { appJobWatcher } from '@/features/jobs/appJobWatcher';

vi.mock('@/components/generate/PromptArea', () => ({
  PromptArea: ({
    prompt,
    onPromptChange,
    onEnhance,
  }: {
    prompt: string;
    onPromptChange: (value: string) => void;
    onEnhance: () => void;
  }) => (
    <div>
      <label htmlFor="mock-prompt-input">Prompt</label>
      <input
        id="mock-prompt-input"
        data-testid="mock-prompt-input"
        value={prompt}
        onChange={(event) => onPromptChange(event.target.value)}
      />
      <button type="button" onClick={onEnhance}>
        Enhance Prompt
      </button>
    </div>
  ),
}));

vi.mock('@/components/generate/StylePresetsBar', () => ({
  StylePresetsBar: () => <div>Style Presets</div>,
}));

vi.mock('@/components/generate/ModelSelector', () => ({
  ModelSelector: ({
    value,
    onChange,
    generationType,
  }: {
    value: string;
    onChange: (value: string) => void;
    generationType: 'image' | 'video';
  }) => (
    <div>
      <p data-testid="mock-model-value">{value}</p>
      {generationType === 'image' ? (
        <button type="button" onClick={() => onChange('sd-1-5')}>
          Use SD 1.5
        </button>
      ) : (
        <button type="button" onClick={() => onChange('svd')}>
          Use SVD
        </button>
      )}
    </div>
  ),
}));

vi.mock('@/components/generate/AdvancedGenerationSettings', () => ({
  AdvancedGenerationSettings: () => <div>Advanced Settings Content</div>,
}));

vi.mock('@/components/reference/ReferenceMediaPanel', () => ({
  ReferenceMediaPanel: ({ title }: { title: string }) => <div>{title} Reference Panel</div>,
}));

vi.mock('@/components/generate/LoRAMixer', () => ({
  LoRAMixer: ({
    onChange,
    onInsertTrigger,
  }: {
    onChange: (configs: unknown[]) => void;
    onInsertTrigger?: (trigger: string) => void;
  }) => (
    <div>
      LoRA Mixer
      <button
        type="button"
        onClick={() =>
          onChange([
            { id: 'lora-test', name: 'Test LoRA', triggerWord: 'trg', weight: 0.7, color: '#000' },
          ])
        }
      >
        Add Test LoRA
      </button>
      <button
        type="button"
        onClick={() =>
          onChange([
            { id: 'lora-hub-flux', name: 'Hub Flux', triggerWord: '', weight: 1, color: '#000' },
          ])
        }
      >
        Add Hub Flux LoRA
      </button>
      <button
        type="button"
        onClick={() =>
          onChange([
            { id: 'lora-hub-flux', name: 'Hub Flux', triggerWord: '', weight: 1, color: '#000' },
            { id: 'lora-test', name: 'Test LoRA', triggerWord: 'trg', weight: 1, color: '#000' },
          ])
        }
      >
        Add Two Hub LoRAs
      </button>
      <button type="button" onClick={() => onInsertTrigger?.('trg')}>
        Insert Test Trigger
      </button>
    </div>
  ),
}));

vi.mock('@/components/generate/PromptHistory', () => ({
  PromptHistory: ({ isOpen }: { isOpen: boolean }) =>
    isOpen ? <div>Prompt History Overlay</div> : null,
}));

vi.mock('@/components/generate/AspectRatioPicker', () => ({
  AspectRatioPicker: () => <div>Aspect Ratio Picker</div>,
}));

vi.mock('@/components/generate/CompactImageDropZone', () => ({
  CompactImageDropZone: ({
    label,
    image,
    onImageChange,
  }: {
    label: string;
    image: string | null;
    onImageChange: (image: string | null) => void;
  }) => (
    <div>
      <span>{label} Drop Zone</span>
      <span data-testid={`${label}-value`}>{image ?? 'empty'}</span>
      <button type="button" onClick={() => onImageChange('data:image/png;base64,START')}>
        Set {label}
      </button>
    </div>
  ),
}));

vi.mock('@/components/generate/VideoControls', () => ({
  VideoControls: ({
    duration,
    fps,
    onDurationChange,
    onFpsChange,
    frameLimit,
  }: {
    duration: number;
    fps: number;
    frameLimit?: number | null;
    onDurationChange: (value: number) => void;
    onFpsChange: (value: number) => void;
  }) => (
    <div>
      <span data-testid="video-controls-values">{`${duration}s ${fps}fps`}</span>
      <span data-testid="video-controls-limit">{frameLimit ?? 'none'}</span>
      <button type="button" onClick={() => onDurationChange(8)}>Set Duration 8</button>
      <button type="button" onClick={() => onFpsChange(30)}>Set FPS 30</button>
    </div>
  ),
}));

vi.mock('@/utils/animation', () => ({
  useMotionConfig: () => ({
    reduced: true,
    transition: { duration: 0 },
  }),
}));

vi.mock('@/features/timeline/runTimelineClipGeneration', () => ({
  runTimelineClipGeneration: vi.fn(),
}));

import { useNoticeStore } from '@/features/notices';
import { useAppStore } from '@/store/appStore';
import { computeDimensions } from '@/types/resolution';
import { runTimelineClipGeneration } from '@/features/timeline/runTimelineClipGeneration';
import type { ModelRecord } from '@/types/model';

import { GeneratePanel } from './GeneratePanel';

function resetStore() {
  const initialState = useAppStore.getInitialState();
  useAppStore.setState({
    ...initialState,
    systemInfo: {
      ...initialState.systemInfo,
      gpuAvailable: true,
      backendConnected: true,
    },
  });
}

function videoModel(id: string, base: string): ModelRecord {
  return {
    id, name: id, artifact_type: 'checkpoint', capability: 'video',
    base_architecture: base, source: 'local', repo_id: null, revision: null,
    aux_repo_id: null, size: '', status: 'ready', tier: 'compatible',
    quality: 'balanced', runtime: 'local', hardware_class: 'creator', vram: '',
    description: '', license: null, gated: false,
  };
}

function buildRecord(overrides: Partial<ModelRecord>): ModelRecord {
  // Only the required (M1) ModelRecord fields; the M3+ fields are optional.
  return {
    id: 'record', name: 'Record', artifact_type: 'controlnet', capability: 'image',
    base_architecture: 'sd15', source: 'huggingface', repo_id: null, revision: null,
    aux_repo_id: null, size: 'Unknown', status: 'ready', tier: 'verified',
    quality: 'balanced', runtime: 'local', hardware_class: 'laptop', vram: 'Unknown',
    description: '', license: null, gated: false,
    ...overrides,
  };
}

function seedInstalledModels(records: ModelRecord[]) {
  useAppStore.setState({ availableModels: records });
}

function seedDurableReferenceImage() {
  useAppStore.setState((state) => ({
    mediaAssets: [
      ...state.mediaAssets,
      {
        id: 'media-reference-1',
        legacyAssetId: null,
        jobId: null,
        name: 'Hero reference',
        type: 'image',
        source: 'generated',
        path: 'C:/vision-studio-output/refs/hero.png',
        previewUrl: 'file:///C:/vision-studio-output/refs/hero.png',
        thumbnailUrl: 'file:///C:/vision-studio-output/refs/hero.png',
        posterUrl: 'file:///C:/vision-studio-output/refs/hero.png',
        width: 1024,
        height: 1024,
        metadata: {},
        createdAt: '2026-04-22T00:00:00.000Z',
      },
    ],
    referenceSets: [
      ...state.referenceSets,
      {
        id: 'reference-set-1',
        name: 'Current Run',
        scope: 'adhoc',
        projectId: null,
        sceneId: null,
        clipId: null,
        items: [
          {
            id: 'reference-item-1',
            slot: 'composition',
            mediaAssetId: 'media-reference-1',
            path: 'C:/vision-studio-output/refs/hero.png',
            label: 'Hero reference',
            orderIndex: 0,
          },
        ],
        notes: '',
        tags: [],
        createdAt: '2026-04-22T00:00:00.000Z',
        updatedAt: '2026-04-22T00:00:00.000Z',
      },
    ],
  }));
}

function installElectronGenerationMock() {
  window.electron = {
    app: {
      getPath: vi.fn().mockResolvedValue('C:/Users/User/AppData/Roaming/VisionStudio'),
    },
    settings: {
      get: vi.fn().mockResolvedValue({
        defaultOutputPath: '',
      }),
    },
    accounts: {
      list: vi.fn().mockResolvedValue({
        activeAccountId: 'account-primary',
        accounts: [
          {
            id: 'account-primary',
            name: 'Primary',
            createdAt: '2026-04-24T00:00:00.000Z',
            updatedAt: '2026-04-24T00:00:00.000Z',
            preferences: {
              promptEnhancementProvider: 'local',
              openRouterModel: '',
              imageGenerationProvider: 'local',
              videoGenerationProvider: 'local',
              openRouterImageModel: '',
              huggingFaceModel: '',
              huggingFaceImageModel: '',
              huggingFaceVideoModel: '',
              fallbackProvider: null,
            },
            openRouter: {
              apiKeyStored: false,
              keyLabel: null,
              lastValidatedAt: null,
            },
            huggingFace: {
              tokenStored: false,
              keyLabel: null,
              lastValidatedAt: null,
            },
          },
        ],
      }),
    },
    generation: {
      generateImage: vi.fn().mockResolvedValue({ success: true, jobId: 'job-generate-image-1' }),
      generateVideo: vi.fn().mockResolvedValue({ success: true, jobId: 'job-generate-video-1' }),
      enhancePrompt: vi.fn().mockResolvedValue({
        success: true,
        prompt: 'enhanced prompt from service',
        variations: [],
      }),
      getStatus: vi.fn().mockResolvedValue({
        job_id: 'job-generate-image-1',
        status: 'completed',
        type: 'image',
        created_at: '2026-04-23T00:00:00.000Z',
        completed_at: '2026-04-23T00:00:03.000Z',
        progress: 100,
        result: {
          images: ['/outputs/job-generate-image-1/frame.png'],
        },
      }),
      cancel: vi.fn().mockResolvedValue({ success: true }),
    },
    notifications: {
      notify: vi.fn().mockResolvedValue({ success: true }),
    },
  } as unknown as typeof window.electron;
}

function seedTimelineTargetClip() {
  const state = useAppStore.getState();
  const project = state.createProject('Timeline Board');
  const sequence = state.ensureTimelineSequenceForProject(project.id)!;
  const track = useAppStore.getState().timelineTracks.find((item) => item.sequenceId === sequence.id)!;

  state.upsertMediaAsset({
    id: 'timeline-source-image',
    legacyAssetId: null,
    jobId: null,
    name: 'Storyboard Frame',
    type: 'image',
    source: 'generated',
    path: 'C:/vision-studio-output/frames/shot.png',
    previewUrl: 'file:///C:/vision-studio-output/frames/shot.png',
    thumbnailUrl: 'file:///C:/vision-studio-output/frames/shot.png',
    posterUrl: null,
    width: 1024,
    height: 576,
    metadata: {},
    createdAt: '2026-04-22T00:00:00.000Z',
  });

  const clip = state.createTimelineClip({
    trackId: track.id,
    mediaAssetId: 'timeline-source-image',
    startMs: 0,
    durationMs: 2000,
    label: 'Opening Shot',
  });

  state.setActiveTimelineClip(clip?.id ?? null);
}

function seedCanvasControlLayerScene(options?: {
  invalidControlnet?: boolean;
  // The backend has declined inpaint + reference together since PR1
  // (MSG_INPAINT_PLUS_REFERENCE) - valid scenes carry one or the other.
  withReference?: boolean;
  withInpaint?: boolean;
}) {
  const state = useAppStore.getState();
  const project = state.createProject('Canvas Controls');
  const scene = state.addScene(project.id, { name: 'Canvas Shot' });

  state.setActiveProject(project.id);
  state.setActiveScene(scene.id);
  useAppStore.setState({
    currentImageAssetPath: 'C:/vision-studio-output/current/canvas-base.png',
  });

  state.upsertMediaAsset({
    id: 'canvas-controlnet-source',
    legacyAssetId: null,
    jobId: null,
    name: 'Pose Map',
    type: 'image',
    source: 'imported',
    path: 'C:/vision-studio-inputs/pose-map.png',
    previewUrl: 'file:///C:/vision-studio-inputs/pose-map.png',
    thumbnailUrl: 'file:///C:/vision-studio-inputs/pose-map.png',
    posterUrl: null,
    width: 1024,
    height: 1024,
    metadata: {},
    createdAt: '2026-04-23T00:00:00.000Z',
  });

  useAppStore.setState((current) => ({
    referenceSets: [
      ...current.referenceSets,
      {
        id: 'canvas-reference-set',
        name: 'Canvas Reference',
        scope: 'scene',
        projectId: project.id,
        sceneId: scene.id,
        clipId: null,
        items: [
          {
            id: 'canvas-reference-item',
            slot: 'composition',
            mediaAssetId: 'canvas-controlnet-source',
            path: 'C:/vision-studio-inputs/reference-style.png',
            label: 'Reference style',
            orderIndex: 0,
          },
        ],
        notes: '',
        tags: [],
        createdAt: '2026-04-23T00:00:00.000Z',
        updatedAt: '2026-04-23T00:00:00.000Z',
      },
    ],
  }));

  const latestState = useAppStore.getState();
  latestState.createCanvasControlLayer(scene.id, {
    name: 'Pose Guide',
    type: 'controlnet',
    sourceMediaAssetId: options?.invalidControlnet ? undefined : 'canvas-controlnet-source',
    preprocessor: 'openpose',
    mask: {
      type: 'rectangle',
      points: [
        { x: 32, y: 48 },
        { x: 256, y: 48 },
        { x: 256, y: 224 },
        { x: 32, y: 224 },
      ],
      bounds: { x: 32, y: 48, width: 224, height: 176 },
      featherRadius: 2,
      blendEdges: true,
    },
  });
  if (options?.withReference ?? true) {
    latestState.createCanvasControlLayer(scene.id, {
      name: 'Reference Area',
      type: 'reference-image',
      referenceSetId: 'canvas-reference-set',
      mask: {
        type: 'rectangle',
        points: [
          { x: 320, y: 64 },
          { x: 512, y: 64 },
          { x: 512, y: 240 },
          { x: 320, y: 240 },
        ],
        bounds: { x: 320, y: 64, width: 192, height: 176 },
        featherRadius: 2,
        blendEdges: true,
      },
    });
  }
  if (options?.withInpaint ?? true) {
    latestState.createCanvasControlLayer(scene.id, {
      name: 'Fill Mask',
      type: 'inpaint-mask',
      prompt: 'repair the missing sleeve',
      mask: {
        type: 'rectangle',
        points: [
          { x: 540, y: 120 },
          { x: 680, y: 120 },
          { x: 680, y: 280 },
          { x: 540, y: 280 },
        ],
        bounds: { x: 540, y: 120, width: 140, height: 160 },
        featherRadius: 2,
        blendEdges: true,
      },
    });
  }
}

describe('GeneratePanel', () => {
  beforeEach(() => {
    // The job watcher is app-level: forget every job a previous test tracked.
    appJobWatcher.reset();
    resetStore();
    installElectronGenerationMock();
    vi.mocked(runTimelineClipGeneration).mockReset();
  });

  afterEach(() => {
    cleanup();
    appJobWatcher.reset();
  });

  it('defaults the advanced section collapsed and restores it from store state', async () => {
    const state = useAppStore.getState();
    const dimensions = computeDimensions(
      state.aspectRatio,
      state.resolutionTier,
      state.customWidth,
      state.customHeight,
    );

    const { unmount } = render(<GeneratePanel />);

    expect(screen.queryByText('Advanced Settings Content')).not.toBeInTheDocument();
    // The run summary is a labelled readout, one fact per row.
    const summary = screen.getByTestId('generate-preflight-summary');
    expect(within(summary).getByText('flux-dev')).toHaveClass('data-mono');
    expect(within(summary).getByText(`${dimensions.width} x ${dimensions.height}`)).toHaveClass('data-mono');
    expect(within(summary).getByText('Model')).toHaveClass('mono-label');

    fireEvent.click(screen.getByTestId('toggle-generate-section-advanced'));

    await waitFor(() => {
      expect(screen.getByText('Advanced Settings Content')).toBeInTheDocument();
    });
    await waitFor(() => {
      expect(useAppStore.getState().layoutPreferences.collapsedGenerateSections).not.toContain(
        'advanced',
      );
    });

    unmount();
    render(<GeneratePanel />);

    await waitFor(() => {
      expect(screen.getByText('Advanced Settings Content')).toBeInTheDocument();
    });
  });

  // Every section used to print a three or four line instruction under its
  // title, in a column about 270px wide. On an instrument panel that is noise:
  // the hint moves to the header's tooltip and to assistive tech.
  it('keeps section instructions off the faceplate', () => {
    render(<GeneratePanel />);

    const section = screen.getByTestId('generate-section-prompt');
    const hint = within(section).getByText(/Set the creative direction first/);

    expect(hint).toHaveClass('sr-only');
    expect(section).toHaveAttribute('aria-describedby', hint.id);
    expect(within(section).getByRole('heading', { name: 'Prompt' }).closest('[title]')).toHaveAttribute(
      'title',
      hint.textContent,
    );
  });

  // Icon-free, one faceplate per section: the workflow switch is a segment
  // pair, collapsible sections say SHOW / HIDE, and no raised card sits inside
  // another.
  it('uses words, segments and a single depth layer', () => {
    const { container } = render(<GeneratePanel />);

    expect(container.querySelector('svg')).toBeNull();

    const image = screen.getByRole('button', { name: 'Image' });
    const video = screen.getByRole('button', { name: 'Video' });
    expect(image).toHaveClass('vs-segment', 'selected-cap');
    expect(image).toHaveAttribute('aria-pressed', 'true');
    expect(video).toHaveAttribute('aria-pressed', 'false');

    const toggle = screen.getByTestId('toggle-generate-section-advanced');
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(toggle).toHaveTextContent('Show');

    expect(container.querySelector('.raised-panel .raised-panel')).toBeNull();
    for (const heading of screen.getAllByRole('heading', { level: 2 })) {
      expect(heading).toHaveClass('type-section');
    }
  });

  it('shows a collapsed section its current values, not an instruction', () => {
    render(<GeneratePanel />);

    // Advanced starts collapsed (first test in this file).
    const section = screen.getByTestId('generate-section-advanced');
    const visibleCaptions = [...section.querySelectorAll('p')].filter(
      (p) => !p.classList.contains('sr-only'),
    );

    expect(visibleCaptions).toHaveLength(1);
    expect(visibleCaptions[0].textContent).not.toMatch(/Tune sampler behavior/);
    expect(visibleCaptions[0].textContent?.trim().length).toBeGreaterThan(0);
  });

  it('does not instruct the user above the mode switch', () => {
    render(<GeneratePanel />);

    expect(screen.queryByText(/Choose the generation lane/)).not.toBeInTheDocument();
  });

  it('persists collapsed reference inputs across remounts', () => {
    const { unmount } = render(<GeneratePanel />);

    expect(screen.getByText('Current Run Reference Panel')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('toggle-generate-section-reference-inputs'));

    expect(screen.queryByText('Current Run Reference Panel')).not.toBeInTheDocument();
    expect(useAppStore.getState().layoutPreferences.collapsedGenerateSections).toContain(
      'reference-inputs',
    );

    unmount();
    render(<GeneratePanel />);

    expect(screen.queryByText('Current Run Reference Panel')).not.toBeInTheDocument();
  });

  it('keeps the prompt, mode and LoRA mix when the panel remounts', () => {
    const { unmount } = render(<GeneratePanel />);

    fireEvent.change(screen.getByTestId('mock-prompt-input'), { target: { value: 'a lake at dawn' } });
    useAppStore.getState().updateGenerateForm({
      loraConfigs: [{ id: 'detail-lora', name: 'Detail', triggerWord: '', weight: 0.6, color: '#E6E6E6' }],
    });
    useAppStore.getState().updateAdvancedGeneration({ generationType: 'video' });

    unmount();
    render(<GeneratePanel />);

    expect(screen.getByTestId('mock-prompt-input')).toHaveValue('a lake at dawn');
    expect(useAppStore.getState().generateForm.loraConfigs).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Use SVD' })).toBeInTheDocument();
  });

  it('applies a template project once, not over edits on every remount', () => {
    useAppStore.setState({
      currentProject: {
        id: 'template-project',
        name: 'Poster',
        path: 'C:/projects/poster',
        createdAt: new Date('2026-04-23T00:00:00.000Z'),
        updatedAt: new Date('2026-04-23T00:00:00.000Z'),
        template: {
          id: 'poster',
          name: 'Poster',
          description: '',
          category: 'marketing',
          thumbnail: '',
          settings: {
            width: 1080,
            height: 1920,
            model: 'sd-1-5',
            steps: 30,
            cfgScale: 6,
            prompt: 'template prompt',
            negativePrompt: 'template negative',
          },
        },
      },
    });

    const { unmount } = render(<GeneratePanel />);
    expect(screen.getByTestId('mock-prompt-input')).toHaveValue('template prompt');
    expect(screen.getByTestId('generate-preflight-summary')).toHaveTextContent('1080 x 1920');

    fireEvent.change(screen.getByTestId('mock-prompt-input'), { target: { value: 'my own prompt' } });
    unmount();
    render(<GeneratePanel />);

    expect(screen.getByTestId('mock-prompt-input')).toHaveValue('my own prompt');
  });

  it('takes the size of a picture that is sent back to be changed', async () => {
    useAppStore.setState({
      generationDraft: {
        generationType: 'image', prompt: 'a fox', negativePrompt: '', width: 512, height: 768, steps: 20,
        cfgScale: 7, model: 'sd-1-5', scheduler: 'Euler a', seed: 7,
      },
    });
    render(<GeneratePanel />);

    fireEvent.click(await screen.findByRole('button', { name: /^Generate/ }));
    await waitFor(() => {
      expect(window.electron.generation.generateImage).toHaveBeenCalledWith(
        expect.objectContaining({ prompt: 'a fox', width: 512, height: 768, seed: 7 }),
      );
    });
  });

  it('sends the negative prompt of a clip, and its length and frame rate when it is sent back', async () => {
    useAppStore.setState({
      generationDraft: {
        generationType: 'video', prompt: 'waves', negativePrompt: 'grain', width: 576, height: 1024, steps: 20,
        cfgScale: 7, model: 'ltx-video', scheduler: 'Euler a', seed: 7, duration: 3, fps: 12,
      },
    });
    render(<GeneratePanel />);

    fireEvent.click(await screen.findByRole('button', { name: /^Generate/ }));
    await waitFor(() => {
      expect(window.electron.generation.generateVideo).toHaveBeenCalledWith(
        expect.objectContaining({ negative_prompt: 'grain', width: 576, height: 1024, duration: 3, fps: 12 }),
      );
    });
  });

  it('shows a preflight warning when Stable Video Diffusion needs a reference image', () => {
    render(<GeneratePanel />);

    fireEvent.click(screen.getByRole('button', { name: /^Video$/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Use SVD' }));

    expect(screen.getByTestId('generate-preflight-summary')).toHaveTextContent('svd');
    expect(screen.getByRole('heading', { name: 'Motion' })).toBeInTheDocument();
    expect(screen.getByTestId('generate-preflight-warning')).toHaveTextContent(
      'Stable Video Diffusion requires a start frame or reference image.',
    );
  });

  it('accepts a durable reference set for Stable Video Diffusion preflight', () => {
    seedDurableReferenceImage();
    render(<GeneratePanel />);

    fireEvent.click(screen.getByRole('button', { name: /^Video$/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Use SVD' }));

    expect(screen.getByTestId('generate-preflight-summary')).toHaveTextContent('svd');
    expect(screen.queryByTestId('generate-preflight-warning')).not.toBeInTheDocument();
    expect(screen.getByText(/Primary motion reference ready: Hero reference\./)).toBeInTheDocument();
  });

  it('uses the selected timeline image clip as the motion source for SVD', () => {
    seedTimelineTargetClip();
    render(<GeneratePanel />);

    fireEvent.click(screen.getByRole('button', { name: /^Video$/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Use SVD' }));

    expect(screen.getByTestId('generate-target-summary')).toHaveTextContent('Opening Shot');
    expect(screen.queryByTestId('generate-preflight-warning')).not.toBeInTheDocument();
    expect(screen.getByText(/Primary motion reference ready: Storyboard Frame\./)).toBeInTheDocument();
  });

  it('routes video through the HuggingFace video model when the account selects HuggingFace', async () => {
    (window.electron.accounts.list as ReturnType<typeof vi.fn>).mockResolvedValue({
      activeAccountId: 'account-primary',
      accounts: [
        {
          id: 'account-primary',
          name: 'Primary',
          createdAt: '2026-04-24T00:00:00.000Z',
          updatedAt: '2026-04-24T00:00:00.000Z',
          preferences: {
            promptEnhancementProvider: 'local',
            openRouterModel: '',
            imageGenerationProvider: 'local',
            videoGenerationProvider: 'huggingface',
            openRouterImageModel: '',
            huggingFaceModel: '',
            huggingFaceImageModel: '',
            huggingFaceVideoModel: 'Lightricks/LTX-Video',
            fallbackProvider: null,
          },
          openRouter: { apiKeyStored: false, keyLabel: null, lastValidatedAt: null },
          huggingFace: { tokenStored: true, keyLabel: null, lastValidatedAt: null },
        },
      ],
    });

    render(<GeneratePanel />);

    fireEvent.click(screen.getByRole('button', { name: /^Video$/ }));
    fireEvent.change(screen.getByTestId('mock-prompt-input'), {
      target: { value: 'an ocean wave' },
    });
    fireEvent.click(screen.getByTestId('generate-button'));

    await waitFor(() => {
      expect(window.electron.generation.generateVideo).toHaveBeenCalledWith(
        expect.objectContaining({ prompt: 'an ocean wave', model: 'Lightricks/LTX-Video' }),
      );
    });
  });

  it('treats a HuggingFace still-image route as hosted in the preflight while the backend is offline', async () => {
    useAppStore.setState((state) => ({
      systemInfo: {
        ...state.systemInfo,
        backendConnected: false,
      },
    }));
    (window.electron.accounts.list as ReturnType<typeof vi.fn>).mockResolvedValue({
      activeAccountId: 'account-primary',
      accounts: [
        {
          id: 'account-primary',
          name: 'Primary',
          createdAt: '2026-04-24T00:00:00.000Z',
          updatedAt: '2026-04-24T00:00:00.000Z',
          preferences: {
            promptEnhancementProvider: 'local',
            openRouterModel: '',
            imageGenerationProvider: 'huggingface',
            videoGenerationProvider: 'local',
            openRouterImageModel: '',
            huggingFaceModel: '',
            huggingFaceImageModel: 'black-forest-labs/FLUX.1-schnell',
            huggingFaceVideoModel: '',
            fallbackProvider: null,
          },
          openRouter: { apiKeyStored: false, keyLabel: null, lastValidatedAt: null },
          huggingFace: { tokenStored: true, keyLabel: null, lastValidatedAt: null },
        },
      ],
    });

    render(<GeneratePanel />);

    // The preflight reflects the hosted HF model, not the local checkpoint id.
    await waitFor(() => {
      expect(screen.getByTestId('generate-preflight-summary')).toHaveTextContent(
        'black-forest-labs/FLUX.1-schnell',
      );
    });
    // A hosted route must never surface the local backend-offline warning.
    expect(screen.queryByTestId('generate-preflight-warning')).not.toBeInTheDocument();
  });

  it('warns that the HuggingFace still-image route is prompt-only when canvas control layers are present', async () => {
    seedCanvasControlLayerScene();
    (window.electron.accounts.list as ReturnType<typeof vi.fn>).mockResolvedValue({
      activeAccountId: 'account-primary',
      accounts: [
        {
          id: 'account-primary',
          name: 'Primary',
          createdAt: '2026-04-24T00:00:00.000Z',
          updatedAt: '2026-04-24T00:00:00.000Z',
          preferences: {
            promptEnhancementProvider: 'local',
            openRouterModel: '',
            imageGenerationProvider: 'huggingface',
            videoGenerationProvider: 'local',
            openRouterImageModel: '',
            huggingFaceModel: '',
            huggingFaceImageModel: 'black-forest-labs/FLUX.1-schnell',
            huggingFaceVideoModel: '',
            fallbackProvider: null,
          },
          openRouter: { apiKeyStored: false, keyLabel: null, lastValidatedAt: null },
          huggingFace: { tokenStored: true, keyLabel: null, lastValidatedAt: null },
        },
      ],
    });

    render(<GeneratePanel />);

    // The footer preflight must reflect the prompt-only policy (matching the
    // click-time guard), not advertise ControlNet/inpaint support.
    await waitFor(() => {
      expect(screen.getByTestId('generate-preflight-warning')).toHaveTextContent(
        'HuggingFace still-image routing supports prompt-only generations. Switch the active account back to Local for ControlNet, inpaint, or reference-image passes.',
      );
    });

    // And the click-time guard rejects the same guided generation rather than
    // submitting an unsupported payload to the hosted provider.
    fireEvent.change(screen.getByTestId('mock-prompt-input'), {
      target: { value: 'guided portrait pass' },
    });
    fireEvent.click(screen.getByTestId('generate-button'));

    await waitFor(() => {
      expect(window.electron.generation.generateImage).not.toHaveBeenCalled();
    });
  });

  it('routes generation through the timeline runner when a timeline target is selected', async () => {
    seedTimelineTargetClip();
    vi.mocked(runTimelineClipGeneration).mockResolvedValue({
      cancelled: false,
      clipId: 'clip-variant-1',
      outputAssetId: 'job-1::/outputs/variant.png',
      bindingId: 'binding-1',
      retakeTakeId: null,
      notices: [],
    });

    render(<GeneratePanel />);

    fireEvent.change(screen.getByTestId('mock-prompt-input'), {
      target: { value: 'hero frame variant' },
    });
    expect(screen.getByTestId('generate-button')).toHaveTextContent('Generate Clip Variant');
    fireEvent.click(screen.getByTestId('generate-button'));

    await waitFor(() => {
      expect(runTimelineClipGeneration).toHaveBeenCalledWith(
        expect.objectContaining({
          operation: 'generate',
          clipId: expect.any(String),
          sequenceId: expect.any(String),
          input: expect.objectContaining({
            prompt: 'hero frame variant',
            generationType: 'image',
          }),
        }),
      );
    });
  });

  describe('a run in progress', () => {
    const processing = { job_id: 'job-1', status: 'processing', type: 'image', progress: 40 };

    it('picks up a timeline run again after the panel was left', async () => {
      useAppStore.getState().addJob({
        id: 'job-clip',
        type: 'image',
        status: 'processing',
        progress: 30,
        params: { source: 'timeline', timelineOperation: 'generate' },
        createdAt: new Date(),
      });
      render(<GeneratePanel />);
      expect(screen.getByTestId('generation-progress')).toHaveTextContent('30%');

      act(() => useAppStore.getState().updateJob('job-clip', { progress: 70 }));
      expect(screen.getByTestId('generation-progress')).toHaveTextContent('70%');

      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
      await waitFor(() => expect(window.electron.generation.cancel).toHaveBeenCalledWith('job-clip'));

      act(() => useAppStore.getState().updateJob('job-clip', { status: 'cancelled' }));
      expect(await screen.findByTestId('generate-button')).toBeInTheDocument();
    });

    it('stays on screen when the backend would not cancel it', async () => {
      window.electron.generation.getStatus = vi.fn().mockResolvedValue(processing);
      window.electron.generation.cancel = vi.fn().mockResolvedValue({ success: false, error: 'No answer.' });
      render(<GeneratePanel />);
      fireEvent.change(screen.getByTestId('mock-prompt-input'), { target: { value: 'a lighthouse' } });
      fireEvent.click(screen.getByTestId('generate-button'));
      const cancel = await screen.findByRole('button', { name: 'Cancel' });
      await waitFor(() => expect(cancel).toBeEnabled());

      fireEvent.click(cancel);

      await waitFor(() => expect(useNoticeStore.getState().notices).toHaveLength(1));
      expect(screen.getByTestId('generation-progress')).toBeInTheDocument();
      expect(screen.queryByTestId('generate-button')).not.toBeInTheDocument();
    });
  });

  describe('settings on a timeline run', () => {
    const timelineResult = {
      cancelled: false,
      clipId: 'clip-variant-1',
      outputAssetId: 'job-1::/outputs/variant.png',
      bindingId: 'binding-1',
      retakeTakeId: null,
      notices: [] as string[],
    };

    beforeEach(() => {
      vi.mocked(runTimelineClipGeneration).mockReset();
      vi.mocked(runTimelineClipGeneration).mockResolvedValue(timelineResult);
      seedTimelineTargetClip();
      useAppStore.setState((state) => ({
        layoutPreferences: { ...state.layoutPreferences, collapsedGenerateSections: [] },
      }));
    });

    function timelineInput() {
      return vi.mocked(runTimelineClipGeneration).mock.calls[0][0].input;
    }

    function submit(prompt = 'a timeline pass') {
      fireEvent.change(screen.getByTestId('mock-prompt-input'), { target: { value: prompt } });
      fireEvent.click(screen.getByTestId('generate-button'));
    }

    it('hands an image run its LoRAs and denoising strength', async () => {
      useAppStore.getState().updateGenerateForm({ denoisingStrength: 0.35 });
      render(<GeneratePanel />);
      fireEvent.click(screen.getByRole('button', { name: 'Add Test LoRA' }));
      submit();

      await waitFor(() => expect(runTimelineClipGeneration).toHaveBeenCalledTimes(1));
      expect(timelineInput()).toMatchObject({
        loras: [{ id: 'lora-test', weight: 0.7 }],
        denoisingStrength: 0.35,
      });
    });

    it('hands an image run its CLIP Skip', async () => {
      useAppStore.getState().updateAdvancedGeneration({ clipSkip: 2 });
      render(<GeneratePanel />);
      submit();

      await waitFor(() => expect(runTimelineClipGeneration).toHaveBeenCalledTimes(1));
      expect(timelineInput()?.clipSkip).toBe(2);
    });

    it('hands a video run its LoRAs and Start Frame', async () => {
      useAppStore.setState({ availableModels: [videoModel('ltx-video', 'ltx')] });
      render(<GeneratePanel />);
      fireEvent.click(screen.getByRole('button', { name: /^Video$/ }));
      fireEvent.click(screen.getByRole('button', { name: 'Add Test LoRA' }));
      fireEvent.click(screen.getByRole('button', { name: 'Set Start Frame' }));
      submit();

      await waitFor(() => expect(runTimelineClipGeneration).toHaveBeenCalledTimes(1));
      expect(timelineInput()).toMatchObject({
        loras: [{ id: 'lora-test', weight: 0.7 }],
        startFrameImage: 'data:image/png;base64,START',
      });
    });

    it('states an empty mix for a model that takes no LoRAs, so a clip record cannot revive one', async () => {
      useAppStore.setState({ availableModels: [videoModel('svd', 'svd')] });
      render(<GeneratePanel />);
      fireEvent.click(screen.getByRole('button', { name: /^Video$/ }));
      fireEvent.click(screen.getByRole('button', { name: 'Use SVD' }));
      fireEvent.click(screen.getByRole('button', { name: 'Add Test LoRA' }));
      submit();

      await waitFor(() => expect(runTimelineClipGeneration).toHaveBeenCalledTimes(1));
      expect(timelineInput()?.loras).toEqual([]);
    });

    it('carries the over-budget hosted choice into the run', async () => {
      const snapshot = await window.electron.accounts.list();
      snapshot.accounts[0].openRouter.apiKeyStored = true;
      snapshot.accounts[0].preferences.openRouterImageModel = 'google/gemini-2.5-flash-image';
      snapshot.accounts[0].preferences.fallbackProvider = 'openrouter';
      window.electron.accounts.list = vi.fn().mockResolvedValue(snapshot);
      (window.electron as unknown as { models: unknown }).models = {
        resolveRuntime: vi.fn().mockResolvedValue({ fit: 'over-budget' }),
      };
      window.electron.settings.get = vi
        .fn()
        .mockResolvedValue({ defaultOutputPath: '', autoRouteOnOverBudget: true });
      render(<GeneratePanel />);
      submit();

      await waitFor(() => expect(runTimelineClipGeneration).toHaveBeenCalledTimes(1));
      expect(timelineInput()).toMatchObject({
        model: 'google/gemini-2.5-flash-image',
        providerOverride: 'openrouter',
      });
    });

    it('shows what the run left out and leaves the prompt history entry to the runner', async () => {
      vi.mocked(runTimelineClipGeneration).mockResolvedValue({
        ...timelineResult,
        notices: ['The LoRA Test LoRA was left out of this run: it is not installed.'],
      });
      render(<GeneratePanel />);
      submit();

      expect(await screen.findByTestId('guided-notices')).toHaveTextContent('it is not installed.');
      expect(useAppStore.getState().promptHistory).toEqual([]);
    });
  });

  it('starts the denoising range at the lowest strength the backend accepts', () => {
    useAppStore.setState((state) => ({
      layoutPreferences: { ...state.layoutPreferences, collapsedGenerateSections: [] },
    }));
    render(<GeneratePanel />);
    expect(screen.getByRole('slider', { name: /Denoising strength/ })).toHaveAttribute('aria-valuemin', '0.05');
  });

  it('resolves visible canvas control layers into the image generation payload', async () => {
    // Inpaint + reference together is a backend 422 (MSG_INPAINT_PLUS_REFERENCE,
    // PR1) - the valid projection here is ControlNet + reference (img2img).
    seedCanvasControlLayerScene({ withInpaint: false });
    render(<GeneratePanel />);

    fireEvent.change(screen.getByTestId('mock-prompt-input'), {
      target: { value: 'cinematic portrait pass' },
    });
    fireEvent.click(screen.getByTestId('generate-button'));

    await waitFor(() => {
      expect(window.electron.generation.generateImage).toHaveBeenCalledWith(
        expect.objectContaining({
          prompt: 'cinematic portrait pass',
          controlnet: [
            expect.objectContaining({
              layer_name: 'Pose Guide',
              source_path: 'C:/vision-studio-inputs/pose-map.png',
              preprocessor: 'openpose',
            }),
          ],
          reference_images: [
            expect.objectContaining({
              layer_name: 'Reference Area',
              source_path: 'C:/vision-studio-inputs/reference-style.png',
            }),
          ],
        }),
      );
    });
  });

  it('resolves the inpaint layer into the image generation payload', async () => {
    seedCanvasControlLayerScene({ withReference: false });
    render(<GeneratePanel />);

    fireEvent.change(screen.getByTestId('mock-prompt-input'), {
      target: { value: 'cinematic portrait pass' },
    });
    fireEvent.click(screen.getByTestId('generate-button'));

    await waitFor(() => {
      expect(window.electron.generation.generateImage).toHaveBeenCalledWith(
        expect.objectContaining({
          image_path: 'C:/vision-studio-output/current/canvas-base.png',
          inpaint: expect.objectContaining({
            layer_name: 'Fill Mask',
          }),
        }),
      );
    });
  });

  it('threads denoising_strength into the payload when a guided pass is present', async () => {
    seedCanvasControlLayerScene({ withReference: false });
    render(<GeneratePanel />);

    fireEvent.change(screen.getByTestId('mock-prompt-input'), {
      target: { value: 'cinematic portrait pass' },
    });
    fireEvent.click(screen.getByTestId('generate-button'));

    await waitFor(() => {
      expect(window.electron.generation.generateImage).toHaveBeenCalledWith(
        expect.objectContaining({ denoising_strength: 0.75 }),
      );
    });
  });

  it('blocks generate with a Foundry hint when a ControlNet layer needs an uninstalled model', async () => {
    seedCanvasControlLayerScene();
    seedInstalledModels([
      buildRecord({ id: 'sd-1-5', artifact_type: 'checkpoint', base_architecture: 'sd15' }),
    ]);
    render(<GeneratePanel />);

    fireEvent.click(screen.getByRole('button', { name: 'Use SD 1.5' }));
    fireEvent.change(screen.getByTestId('mock-prompt-input'), {
      target: { value: 'cinematic portrait pass' },
    });
    fireEvent.click(screen.getByTestId('generate-button'));

    await waitFor(() => {
      expect(screen.getByTestId('generate-preflight-warning')).toHaveTextContent(
        /controlnet-openpose-sd15/,
      );
    });
    expect(window.electron.generation.generateImage).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Manage in Foundry' }));
    expect(useAppStore.getState().activeTab).toBe('foundry');
  });

  it('blocks flux ControlNet + inpaint compositions with the Fill reason', async () => {
    seedCanvasControlLayerScene();
    seedInstalledModels([
      buildRecord({ id: 'flux-dev', artifact_type: 'checkpoint', base_architecture: 'flux' }),
    ]);
    render(<GeneratePanel />);

    fireEvent.change(screen.getByTestId('mock-prompt-input'), {
      target: { value: 'cinematic portrait pass' },
    });
    fireEvent.click(screen.getByTestId('generate-button'));

    await waitFor(() => {
      expect(screen.getByTestId('generate-preflight-warning')).toHaveTextContent(/FLUX.1 Fill/);
    });
    expect(window.electron.generation.generateImage).not.toHaveBeenCalled();
  });

  it('renders no dead reference-routing or ControlNet toggle controls', () => {
    render(<GeneratePanel />);
    expect(screen.queryByText('Reference routing')).not.toBeInTheDocument();
    expect(screen.queryByRole('switch', { name: 'Enable ControlNet' })).not.toBeInTheDocument();
    // The threaded denoising slider stays.
    expect(screen.getByText('Denoising strength')).toBeInTheDocument();
  });

  it('summarizes control layers from the canvas, never from dead config', () => {
    render(<GeneratePanel />);
    // The card shows its summary only while collapsed.
    fireEvent.click(screen.getByTestId('toggle-generate-section-control-layers'));
    expect(screen.getByText(/No canvas layers, 0 LoRAs/)).toBeInTheDocument();
  });

  it('submits ControlNet layers when the records are installed', async () => {
    seedCanvasControlLayerScene({ withReference: false });
    seedInstalledModels([
      buildRecord({ id: 'sd-1-5', artifact_type: 'checkpoint', base_architecture: 'sd15' }),
      buildRecord({ id: 'controlnet-openpose-sd15' }),
      buildRecord({ id: 'annotator-openpose', artifact_type: 'annotator' }),
    ]);
    render(<GeneratePanel />);

    fireEvent.click(screen.getByRole('button', { name: 'Use SD 1.5' }));
    fireEvent.change(screen.getByTestId('mock-prompt-input'), {
      target: { value: 'cinematic portrait pass' },
    });
    fireEvent.click(screen.getByTestId('generate-button'));

    await waitFor(() => {
      expect(window.electron.generation.generateImage).toHaveBeenCalledWith(
        expect.objectContaining({
          controlnet: [expect.objectContaining({ preprocessor: 'openpose' })],
        }),
      );
    });
  });

  it('omits denoising_strength for plain txt2img', async () => {
    render(<GeneratePanel />);

    fireEvent.change(screen.getByTestId('mock-prompt-input'), {
      target: { value: 'plain portrait' },
    });
    fireEvent.click(screen.getByTestId('generate-button'));

    await waitFor(() => {
      expect(window.electron.generation.generateImage).toHaveBeenCalled();
    });
    const payload = vi.mocked(window.electron.generation.generateImage).mock.calls[0][0];
    expect(payload.denoising_strength).toBeUndefined();
  });

  it('frees Generate after a bridge call rejects, so the next click runs', async () => {
    render(<GeneratePanel />);
    await waitFor(() => expect(window.electron.accounts.list).toHaveBeenCalled());
    vi.mocked(window.electron.accounts.list).mockRejectedValueOnce(
      new Error('The main process refused the call.'),
    );

    fireEvent.change(screen.getByTestId('mock-prompt-input'), { target: { value: 'a lake at dawn' } });
    fireEvent.click(screen.getByTestId('generate-button'));

    expect(await screen.findByText('The main process refused the call.')).toBeInTheDocument();
    expect(window.electron.generation.generateImage).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId('generate-button'));
    await waitFor(() => expect(window.electron.generation.generateImage).toHaveBeenCalledTimes(1));
  });

  it('carries selected LoRAs in the image generation payload', async () => {
    useAppStore.setState((state) => ({
      layoutPreferences: {
        ...state.layoutPreferences,
        collapsedGenerateSections: state.layoutPreferences.collapsedGenerateSections.filter(
          (id) => id !== 'control-layers',
        ),
      },
    }));

    render(<GeneratePanel />);

    fireEvent.click(screen.getByRole('button', { name: 'Add Test LoRA' }));
    fireEvent.change(screen.getByTestId('mock-prompt-input'), {
      target: { value: 'a portrait with lora' },
    });
    fireEvent.click(screen.getByTestId('generate-button'));

    await waitFor(() => {
      expect(window.electron.generation.generateImage).toHaveBeenCalledWith(
        expect.objectContaining({ loras: [{ id: 'lora-test', weight: 0.7 }] }),
      );
    });
  });

  it('carries selected LoRAs in the video payload for a LoRA-capable model', async () => {
    useAppStore.setState({ availableModels: [videoModel('ltx-video', 'ltx')] });
    render(<GeneratePanel />);

    fireEvent.click(screen.getByRole('button', { name: /^Video$/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Add Test LoRA' }));
    fireEvent.change(screen.getByTestId('mock-prompt-input'), {
      target: { value: 'a drifting cloud' },
    });
    fireEvent.click(screen.getByTestId('generate-button'));

    await waitFor(() => {
      expect(window.electron.generation.generateVideo).toHaveBeenCalledWith(
        expect.objectContaining({ loras: [{ id: 'lora-test', weight: 0.7 }] }),
      );
    });
  });

  it('omits LoRAs from the video payload for SVD', async () => {
    seedDurableReferenceImage();
    useAppStore.setState({ availableModels: [videoModel('svd', 'svd')] });
    render(<GeneratePanel />);

    fireEvent.click(screen.getByRole('button', { name: /^Video$/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Use SVD' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add Test LoRA' }));
    fireEvent.change(screen.getByTestId('mock-prompt-input'), {
      target: { value: 'push in slowly' },
    });
    fireEvent.click(screen.getByTestId('generate-button'));

    await waitFor(() => {
      expect(window.electron.generation.generateVideo).toHaveBeenCalled();
    });
    const args = vi.mocked(window.electron.generation.generateVideo).mock.calls[0][0] as {
      loras?: unknown;
    };
    expect(args.loras).toBeUndefined();
  });

  it('blocks generation when a visible canvas control layer is invalid', async () => {
    seedCanvasControlLayerScene({ invalidControlnet: true });
    render(<GeneratePanel />);

    fireEvent.change(screen.getByTestId('mock-prompt-input'), {
      target: { value: 'broken control layer run' },
    });

    expect(screen.getByTestId('generate-preflight-warning')).toHaveTextContent(
      'Pose Guide needs a source image or reference target.',
    );

    fireEvent.click(screen.getByTestId('generate-button'));

    await waitFor(() => {
      expect(window.electron.generation.generateImage).not.toHaveBeenCalled();
      expect(screen.getByText('Pose Guide needs a source image or reference target.')).toBeInTheDocument();
    });
  });

  it('surfaces prompt enhancement errors instead of failing silently', async () => {
    window.electron.generation.enhancePrompt = vi.fn().mockResolvedValue({
      success: false,
      error: 'OpenRouter key is invalid.',
    });

    render(<GeneratePanel />);

    fireEvent.change(screen.getByTestId('mock-prompt-input'), {
      target: { value: 'hero close-up' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Enhance Prompt' }));

    await waitFor(() => {
      expect(window.electron.generation.enhancePrompt).toHaveBeenCalledWith({
        prompt: 'hero close-up',
        mode: 'clarify',
      });
      expect(screen.getByText('OpenRouter key is invalid.')).toBeInTheDocument();
    });
  });

  it('keeps a prompt that was changed while it was being enhanced', async () => {
    let answer: (reply: unknown) => void = () => undefined;
    window.electron.generation.enhancePrompt = vi.fn(() => new Promise((resolve) => { answer = resolve; })) as never;
    render(<GeneratePanel />);
    const input = screen.getByTestId('mock-prompt-input');

    fireEvent.change(input, { target: { value: 'hero close-up' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enhance Prompt' }));
    await waitFor(() => expect(window.electron.generation.enhancePrompt).toHaveBeenCalled());
    fireEvent.change(input, { target: { value: 'hero close-up at dawn' } });
    await act(async () => answer({ success: true, prompt: 'enhanced' }));

    expect(input).toHaveValue('hero close-up at dawn');
    expect(useNoticeStore.getState().notices.at(-1)?.message).toMatch(/Your text was kept/);
  });

  it('allows still-image generation through OpenRouter when the local backend is offline', async () => {
    useAppStore.setState((state) => ({
      systemInfo: {
        ...state.systemInfo,
        backendConnected: false,
      },
    }));
    window.electron.accounts.list = vi.fn().mockResolvedValue({
      activeAccountId: 'account-primary',
      accounts: [
        {
          id: 'account-primary',
          name: 'Primary',
          createdAt: '2026-04-24T00:00:00.000Z',
          updatedAt: '2026-04-24T00:00:00.000Z',
          preferences: {
            promptEnhancementProvider: 'local',
            openRouterModel: '',
            imageGenerationProvider: 'openrouter',
            videoGenerationProvider: 'local',
            openRouterImageModel: 'google/gemini-2.5-flash-image',
            huggingFaceModel: '',
            huggingFaceImageModel: '',
            huggingFaceVideoModel: '',
            fallbackProvider: null,
          },
          openRouter: {
            apiKeyStored: true,
            keyLabel: 'Primary Key',
            lastValidatedAt: '2026-04-24T00:00:00.000Z',
          },
          huggingFace: {
            tokenStored: false,
            keyLabel: null,
            lastValidatedAt: null,
          },
        },
      ],
    });

    render(<GeneratePanel />);

    fireEvent.change(screen.getByTestId('mock-prompt-input'), {
      target: { value: 'hero close-up in warm window light' },
    });
    fireEvent.click(screen.getByTestId('generate-button'));

    await waitFor(() => {
      expect(window.electron.generation.generateImage).toHaveBeenCalledWith(
        expect.objectContaining({
          prompt: 'hero close-up in warm window light',
          model: 'google/gemini-2.5-flash-image',
        }),
      );
    });
    expect(await screen.findByText('OpenRouter Still Image Route')).toBeInTheDocument();
  });

  // -- #34 PR4: IP-Adapter multi-reference pre-flight + result notices ----------

  function seedMultiReferenceScene(options?: { withControlnet?: boolean }) {
    const state = useAppStore.getState();
    const project = state.createProject('Multi Reference');
    const scene = state.addScene(project.id, { name: 'Reference Shot' });

    state.setActiveProject(project.id);
    state.setActiveScene(scene.id);

    state.upsertMediaAsset({
      id: 'multi-reference-source',
      legacyAssetId: null,
      jobId: null,
      name: 'Style Frame',
      type: 'image',
      source: 'imported',
      path: 'C:/vision-studio-inputs/style-frame.png',
      previewUrl: 'file:///C:/vision-studio-inputs/style-frame.png',
      thumbnailUrl: 'file:///C:/vision-studio-inputs/style-frame.png',
      posterUrl: null,
      width: 1024,
      height: 1024,
      metadata: {},
      createdAt: '2026-04-23T00:00:00.000Z',
    });

    const latestState = useAppStore.getState();
    const referenceMask = (offset: number) => ({
      type: 'rectangle' as const,
      points: [
        { x: offset, y: 48 },
        { x: offset + 128, y: 48 },
        { x: offset + 128, y: 224 },
        { x: offset, y: 224 },
      ],
      bounds: { x: offset, y: 48, width: 128, height: 176 },
      featherRadius: 2,
      blendEdges: true,
    });
    latestState.createCanvasControlLayer(scene.id, {
      name: 'Face Reference',
      type: 'reference-image',
      sourceMediaAssetId: 'multi-reference-source',
      mask: referenceMask(32),
    });
    latestState.createCanvasControlLayer(scene.id, {
      name: 'Style Reference',
      type: 'reference-image',
      sourceMediaAssetId: 'multi-reference-source',
      mask: referenceMask(320),
    });
    if (options?.withControlnet) {
      latestState.createCanvasControlLayer(scene.id, {
        name: 'Edge Guide',
        type: 'controlnet',
        sourceMediaAssetId: 'multi-reference-source',
        preprocessor: 'canny',
        mask: referenceMask(560),
      });
    }
  }

  it('treats two references as an IP-Adapter pass, not img2img (kind none)', async () => {
    // Regression for the guidedKind fix: on SD 3.5 with two references AND a
    // ControlNet layer, the old kind ('img2img' for any reference count) fired
    // the "ControlNet with a reference image is not supported on SD 3.5"
    // decline. With kind "none" the CN preflight passes and the honest SD 3.5
    // single-image reference decline surfaces instead.
    seedMultiReferenceScene({ withControlnet: true });
    seedInstalledModels([
      buildRecord({ id: 'sd3.5-large', artifact_type: 'checkpoint', base_architecture: 'sd35' }),
      buildRecord({ id: 'controlnet-canny-sd35' }),
    ]);
    useAppStore.setState({ selectedImageModelId: 'sd3.5-large' });
    render(<GeneratePanel />);

    await waitFor(() => {
      expect(screen.getByTestId('generate-preflight-warning')).toHaveTextContent(
        /accepts a single image/,
      );
    });
    expect(screen.getByTestId('generate-preflight-warning')).not.toHaveTextContent(
      /ControlNet with a reference image/,
    );
  });

  it('blocks generate when multi-reference records are missing, with Foundry link', async () => {
    seedMultiReferenceScene();
    seedInstalledModels([
      buildRecord({ id: 'sd-1-5', artifact_type: 'checkpoint', base_architecture: 'sd15' }),
    ]);
    render(<GeneratePanel />);

    fireEvent.click(screen.getByRole('button', { name: 'Use SD 1.5' }));
    fireEvent.change(screen.getByTestId('mock-prompt-input'), {
      target: { value: 'two styled regions' },
    });
    fireEvent.click(screen.getByTestId('generate-button'));

    await waitFor(() => {
      expect(screen.getByTestId('generate-preflight-warning')).toHaveTextContent(
        /ip-adapter-sd15/,
      );
    });
    expect(window.electron.generation.generateImage).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Manage in Foundry' }));
    expect(useAppStore.getState().activeTab).toBe('foundry');
  });

  it('surfaces guided notices from a completed job result', async () => {
    const fluxNotice =
      'Reference masks are not supported on FLUX - every reference image was applied to the whole generation.';
    window.electron.generation.getStatus = vi.fn().mockResolvedValue({
      job_id: 'job-generate-image-1',
      status: 'completed',
      type: 'image',
      created_at: '2026-04-23T00:00:00.000Z',
      completed_at: '2026-04-23T00:00:03.000Z',
      progress: 100,
      result: {
        images: ['/outputs/job-generate-image-1/frame.png'],
        guided: { notices: [fluxNotice] },
      },
    });
    render(<GeneratePanel />);

    fireEvent.change(screen.getByTestId('mock-prompt-input'), {
      target: { value: 'global reference pass' },
    });
    fireEvent.click(screen.getByTestId('generate-button'));

    await waitFor(() => {
      expect(screen.getByTestId('guided-notices')).toHaveTextContent(fluxNotice);
    });
    expect(screen.getByText('Pass Notices')).toBeInTheDocument();
  });

  describe('hosted LoRA routing (#42)', () => {
    function seedHostedStillImageAccount(provider: 'huggingface' | 'openrouter') {
      (window.electron.accounts.list as ReturnType<typeof vi.fn>).mockResolvedValue({
        activeAccountId: 'account-primary',
        accounts: [
          {
            id: 'account-primary',
            name: 'Primary',
            createdAt: '2026-04-24T00:00:00.000Z',
            updatedAt: '2026-04-24T00:00:00.000Z',
            preferences: {
              promptEnhancementProvider: 'local',
              openRouterModel: '',
              imageGenerationProvider: provider,
              videoGenerationProvider: 'local',
              openRouterImageModel: provider === 'openrouter' ? 'google/gemini-2.5-flash-image' : '',
              huggingFaceModel: '',
              huggingFaceImageModel:
                provider === 'huggingface' ? 'black-forest-labs/FLUX.1-schnell' : '',
              huggingFaceVideoModel: '',
              fallbackProvider: null,
            },
            openRouter: {
              apiKeyStored: provider === 'openrouter',
              keyLabel: null,
              lastValidatedAt: null,
            },
            huggingFace: {
              tokenStored: provider === 'huggingface',
              keyLabel: null,
              lastValidatedAt: null,
            },
          },
        ],
      });
    }

    function hubFluxLoraRecord(overrides: Partial<ModelRecord> = {}) {
      return buildRecord({
        id: 'lora-hub-flux',
        name: 'Hub Flux',
        artifact_type: 'lora',
        base_architecture: 'flux',
        source: 'huggingface',
        repo_id: 'XLabs-AI/flux-RealismLora',
        ...overrides,
      });
    }

    it('routes an eligible single flux Hub LoRA at weight 1.0 with the resolved adapter', async () => {
      seedHostedStillImageAccount('huggingface');
      seedInstalledModels([hubFluxLoraRecord()]);
      render(<GeneratePanel />);

      fireEvent.click(screen.getByRole('button', { name: 'Add Hub Flux LoRA' }));
      fireEvent.change(screen.getByTestId('mock-prompt-input'), {
        target: { value: 'a realism portrait' },
      });
      fireEvent.click(screen.getByTestId('generate-button'));

      await waitFor(() => {
        expect(window.electron.generation.generateImage).toHaveBeenCalledWith(
          expect.objectContaining({
            loras: [{ id: 'lora-hub-flux', weight: 1 }],
            __huggingFaceLoraAdapter: 'XLabs-AI/flux-RealismLora',
          }),
        );
      });
    });

    it('declines a non-1.0 weight with the specific weight condition', async () => {
      seedHostedStillImageAccount('huggingface');
      seedInstalledModels([
        buildRecord({
          id: 'lora-test',
          name: 'Test LoRA',
          artifact_type: 'lora',
          base_architecture: 'flux',
          repo_id: 'org/test-lora',
        }),
      ]);
      render(<GeneratePanel />);

      fireEvent.click(screen.getByRole('button', { name: 'Add Test LoRA' }));
      fireEvent.change(screen.getByTestId('mock-prompt-input'), {
        target: { value: 'a weighted portrait' },
      });
      fireEvent.click(screen.getByTestId('generate-button'));

      expect((await screen.findAllByText(/weight 1\.0 only/)).length).toBeGreaterThan(0);
      expect(window.electron.generation.generateImage).not.toHaveBeenCalled();
    });

    it('declines a LoRA with no HuggingFace repo, naming the Hub-hosted condition', async () => {
      seedHostedStillImageAccount('huggingface');
      seedInstalledModels([hubFluxLoraRecord({ source: 'civitai', repo_id: null })]);
      render(<GeneratePanel />);

      fireEvent.click(screen.getByRole('button', { name: 'Add Hub Flux LoRA' }));
      fireEvent.change(screen.getByTestId('mock-prompt-input'), {
        target: { value: 'a local-only portrait' },
      });
      fireEvent.click(screen.getByTestId('generate-button'));

      expect((await screen.findAllByText(/Hub-hosted LoRAs only/)).length).toBeGreaterThan(0);
      expect(window.electron.generation.generateImage).not.toHaveBeenCalled();
    });

    it('declines a non-flux family, naming the FLUX-family condition', async () => {
      seedHostedStillImageAccount('huggingface');
      seedInstalledModels([
        hubFluxLoraRecord({ base_architecture: 'sdxl', repo_id: 'org/sdxl-lora' }),
      ]);
      render(<GeneratePanel />);

      fireEvent.click(screen.getByRole('button', { name: 'Add Hub Flux LoRA' }));
      fireEvent.change(screen.getByTestId('mock-prompt-input'), {
        target: { value: 'an sdxl portrait' },
      });
      fireEvent.click(screen.getByTestId('generate-button'));

      expect((await screen.findAllByText(/FLUX-family only/)).length).toBeGreaterThan(0);
      expect(window.electron.generation.generateImage).not.toHaveBeenCalled();
    });

    it('declines a multi-LoRA mix, naming the exactly-one condition', async () => {
      seedHostedStillImageAccount('huggingface');
      seedInstalledModels([hubFluxLoraRecord()]);
      render(<GeneratePanel />);

      fireEvent.click(screen.getByRole('button', { name: 'Add Two Hub LoRAs' }));
      fireEvent.change(screen.getByTestId('mock-prompt-input'), {
        target: { value: 'a stacked portrait' },
      });
      fireEvent.click(screen.getByTestId('generate-button'));

      expect((await screen.findAllByText(/exactly one LoRA/)).length).toBeGreaterThan(0);
      expect(window.electron.generation.generateImage).not.toHaveBeenCalled();
    });

    it('keeps the OpenRouter LoRA decline permanent, naming the missing contract', async () => {
      seedHostedStillImageAccount('openrouter');
      render(<GeneratePanel />);

      fireEvent.click(screen.getByRole('button', { name: 'Add Hub Flux LoRA' }));
      fireEvent.change(screen.getByTestId('mock-prompt-input'), {
        target: { value: 'an openrouter portrait' },
      });
      fireEvent.click(screen.getByTestId('generate-button'));

      expect((await screen.findAllByText(/no LoRA contract/)).length).toBeGreaterThan(0);
      expect(window.electron.generation.generateImage).not.toHaveBeenCalled();
    });

    it('mirrors an ineligible LoRA mix in the footer preflight before any click', async () => {
      seedHostedStillImageAccount('huggingface');
      seedInstalledModels([
        buildRecord({
          id: 'lora-test',
          name: 'Test LoRA',
          artifact_type: 'lora',
          base_architecture: 'flux',
          repo_id: 'org/test-lora',
        }),
      ]);
      render(<GeneratePanel />);

      fireEvent.click(screen.getByRole('button', { name: 'Add Test LoRA' }));

      // The footer must never show the route ready when generate would decline.
      await waitFor(() => {
        expect(screen.getByTestId('generate-preflight-warning')).toHaveTextContent(
          /weight 1\.0 only/,
        );
      });
    });

    it('shows no LoRA warning for an eligible mix in the footer preflight', async () => {
      seedHostedStillImageAccount('huggingface');
      seedInstalledModels([hubFluxLoraRecord()]);
      render(<GeneratePanel />);

      fireEvent.click(screen.getByRole('button', { name: 'Add Hub Flux LoRA' }));

      // Give the account sync a tick, then confirm the route reads as ready.
      await waitFor(() => {
        expect(screen.getByTestId('generate-preflight-summary')).toHaveTextContent(
          'black-forest-labs/FLUX.1-schnell',
        );
      });
      expect(screen.queryByTestId('generate-preflight-warning')).not.toBeInTheDocument();
    });
  });

  describe('Motion controls (#J8/#J9)', () => {
    it('drives duration and fps from VideoControls into the store and the video payload', async () => {
      useAppStore.setState({ availableModels: [videoModel('ltx-video', 'ltx')] });
      render(<GeneratePanel />);
      fireEvent.click(screen.getByRole('button', { name: /^Video$/ }));

      expect(screen.getByTestId('video-controls-values')).toHaveTextContent('5s 24fps');
      fireEvent.click(screen.getByRole('button', { name: 'Set Duration 8' }));
      fireEvent.click(screen.getByRole('button', { name: 'Set FPS 30' }));
      expect(useAppStore.getState().advancedGeneration).toMatchObject({ duration: 8, fps: 30 });
      expect(screen.getByTestId('video-controls-values')).toHaveTextContent('8s 30fps');

      fireEvent.change(screen.getByTestId('mock-prompt-input'), { target: { value: 'waves' } });
      fireEvent.click(screen.getByTestId('generate-button'));
      await waitFor(() => {
        expect(window.electron.generation.generateVideo).toHaveBeenCalledWith(
          expect.objectContaining({ duration: 8, fps: 30 }),
        );
      });
    });

    it('keeps fps single-source: the Advanced section is image-only', () => {
      render(<GeneratePanel />);
      expect(screen.getByTestId('generate-section-advanced')).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: /^Video$/ }));
      expect(screen.queryByTestId('generate-section-advanced')).toBeNull();
      expect(screen.getByTestId('video-controls-values')).toBeInTheDocument();
    });

    it('offers a Start Frame and no End Frame (the backend has no end-frame input)', () => {
      render(<GeneratePanel />);
      fireEvent.click(screen.getByRole('button', { name: /^Video$/ }));
      expect(screen.getByText('Start Frame Drop Zone')).toBeInTheDocument();
      expect(screen.queryByText('End Frame Drop Zone')).toBeNull();
    });

    it('says a prompt-only video model ignores the Start Frame and references', () => {
      seedDurableReferenceImage();
      useAppStore.setState({ availableModels: [videoModel('ltx-video', 'ltx'), videoModel('svd', 'svd')] });
      render(<GeneratePanel />);
      fireEvent.click(screen.getByRole('button', { name: /^Video$/ }));

      expect(screen.getByTestId('start-frame-hint')).toHaveTextContent(/works from the prompt alone/);
      expect(screen.getByTestId('reference-inputs-hint')).toHaveTextContent(/works from the prompt alone/);

      fireEvent.click(screen.getByRole('button', { name: 'Use SVD' }));
      expect(screen.getByTestId('start-frame-hint')).toHaveTextContent(/animates this image/);
      expect(screen.getByTestId('reference-inputs-hint')).toHaveTextContent(/Primary motion reference ready/);
    });

    it('says Reference Inputs do not change a still image, and what does', () => {
      render(<GeneratePanel />);
      expect(screen.getByTestId('reference-inputs-hint')).toHaveTextContent(
        /do not change a still image.*Control tab on Canvas/,
      );
    });

    it('tells the video controls how many frames the model can make', () => {
      useAppStore.setState({ availableModels: [videoModel('ltx-video', 'ltx'), videoModel('svd', 'svd')] });
      render(<GeneratePanel />);
      fireEvent.click(screen.getByRole('button', { name: /^Video$/ }));
      expect(screen.getByTestId('video-controls-limit')).toHaveTextContent('257');
      fireEvent.click(screen.getByRole('button', { name: 'Use SVD' }));
      expect(screen.getByTestId('video-controls-limit')).toHaveTextContent('25');
    });

    it('sends the Start Frame as image_path and keeps the frame out of the job params', async () => {
      useAppStore.setState({ availableModels: [videoModel('svd', 'svd')] });
      render(<GeneratePanel />);
      fireEvent.click(screen.getByRole('button', { name: /^Video$/ }));
      fireEvent.click(screen.getByRole('button', { name: 'Use SVD' }));
      // SVD needs an image: the start frame satisfies it.
      fireEvent.click(screen.getByRole('button', { name: 'Set Start Frame' }));
      expect(
        screen.queryByText('Stable Video Diffusion requires a start frame or reference image before launch.'),
      ).toBeNull();

      fireEvent.change(screen.getByTestId('mock-prompt-input'), { target: { value: 'push in' } });
      fireEvent.click(screen.getByTestId('generate-button'));

      await waitFor(() => {
        expect(window.electron.generation.generateVideo).toHaveBeenCalledWith(
          expect.objectContaining({ image_path: 'data:image/png;base64,START', model: 'svd' }),
        );
      });
      const job = useAppStore.getState().activeJobs.concat(useAppStore.getState().completedJobs)[0];
      expect(job.params.start_frame).toBe(true);
      expect(JSON.stringify(job.params)).not.toContain('base64');
    });

    it('prefers the Start Frame over the primary reference image', async () => {
      seedDurableReferenceImage();
      useAppStore.setState({ availableModels: [videoModel('ltx-video', 'ltx')] });
      render(<GeneratePanel />);
      fireEvent.click(screen.getByRole('button', { name: /^Video$/ }));
      fireEvent.click(screen.getByRole('button', { name: 'Set Start Frame' }));
      fireEvent.change(screen.getByTestId('mock-prompt-input'), { target: { value: 'drift' } });
      fireEvent.click(screen.getByTestId('generate-button'));
      await waitFor(() => {
        expect(window.electron.generation.generateVideo).toHaveBeenCalledWith(
          expect.objectContaining({ image_path: 'data:image/png;base64,START' }),
        );
      });
    });
  });

  describe('job lifecycle independent of the panel (#J1)', () => {
    it('syncs the asset and notifies after the panel unmounts mid-run', async () => {
      let finished = false;
      window.electron.generation.getStatus = vi.fn(async () =>
        finished
          ? {
              job_id: 'job-generate-image-1',
              status: 'completed',
              type: 'image',
              created_at: '2026-04-23T00:00:00.000Z',
              completed_at: '2026-04-23T00:00:03.000Z',
              progress: 100,
              result: { images: ['/outputs/job-generate-image-1/frame.png'] },
            }
          : { job_id: 'job-generate-image-1', status: 'processing', type: 'image', created_at: 'x', progress: 30 },
      ) as unknown as typeof window.electron.generation.getStatus;
      const { unmount } = render(<GeneratePanel />);
      fireEvent.change(screen.getByTestId('mock-prompt-input'), { target: { value: 'harbor at dawn' } });
      fireEvent.click(screen.getByTestId('generate-button'));
      await waitFor(() => expect(window.electron.generation.getStatus).toHaveBeenCalled());

      unmount();
      finished = true;

      await waitFor(
        () => {
          expect(useAppStore.getState().assetLibrary.map((asset) => asset.id)).toEqual([
            'job-generate-image-1::/outputs/job-generate-image-1/frame.png',
          ]);
        },
        { timeout: 8000 },
      );
      expect(window.electron.notifications.notify).toHaveBeenCalledWith('generation_complete', expect.anything());
      expect(useAppStore.getState().generationQueue[0]).toMatchObject({ status: 'completed' });
    });

    it('picks an in-flight run back up when the panel remounts', () => {
      useAppStore.getState().addJob({
        id: 'job-running',
        type: 'image',
        status: 'processing',
        progress: 64,
        step: 16,
        params: { origin: 'generate' },
        createdAt: new Date(),
      });
      render(<GeneratePanel />);
      expect(screen.getByTestId('generation-progress')).toHaveTextContent('64%');
      expect(screen.getByTestId('generation-progress')).toHaveTextContent('Step 16/');
    });
  });
});
