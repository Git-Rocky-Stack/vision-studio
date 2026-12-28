import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  buildPersistedAppState,
  createMemoizedPartialize,
  INTERRUPTED_GENERATION_MESSAGE,
  migratePersistedAppState,
  PERSIST_VERSION,
  PERSISTED_SOURCE_KEYS,
  settleInterruptedClipGenerations,
  shouldExposeStoreGlobal,
  useAppStore,
  whenAppStoreHydrated,
} from './appStore';
import type { AppState } from './appStore.types';
import type { AssetRecord } from '@/types/assets';
import type { MediaAsset } from '@/types/media';
import type { PromptTemplate } from '@/types/promptStudio';
import { BUILT_IN_PROMPT_TEMPLATES } from '@/data/builtInTemplates';
import { isMediaPlaceholderPreview, toPreviewUrl } from '@/features/assets/assetRecords';

type PersistOptions = {
  partialize: (state: AppState) => unknown;
  merge: (persisted: unknown, current: AppState) => AppState;
  version: number;
};

function persistOptions(): PersistOptions {
  return (useAppStore as unknown as { persist: { getOptions: () => PersistOptions } }).persist.getOptions();
}

function videoAsset(): AssetRecord {
  const placeholder = toPreviewUrl('/outputs/job-v/video.mp4', { type: 'video', label: 'Video job-v' });
  return {
    id: 'job-v::/outputs/job-v/video.mp4',
    jobId: 'job-v',
    name: 'Video job-v',
    type: 'video',
    path: 'D:/Outputs/job-v/video.mp4',
    previewUrl: placeholder,
    thumbnail: placeholder,
    createdAt: '2026-01-01T00:00:00Z',
    prompt: 'a river',
    negativePrompt: '',
    favorite: false,
    params: {},
  };
}

describe('performance settings', () => {
  beforeEach(() => useAppStore.setState(useAppStore.getInitialState()));

  it('are kept over a restart', () => {
    useAppStore.getState().updateAccelerationSettings({ quantization: 'off', masterEnable: false });
    const stored = JSON.parse(JSON.stringify(persistOptions().partialize(useAppStore.getState())));
    const restarted = persistOptions().merge(stored, useAppStore.getInitialState());
    expect(restarted.accelerationSettings).toMatchObject({ quantization: 'off', masterEnable: false, sdpa: 'auto' });
  });

  it('fall back to the default for a value this version does not know', () => {
    const restarted = persistOptions().merge(
      { accelerationSettings: { quantization: 'int2', compile: 'on' } },
      useAppStore.getInitialState(),
    );
    expect(restarted.accelerationSettings).toMatchObject({ masterEnable: true, quantization: 'auto', compile: 'on' });
  });
});

describe('persisted slice memoization (#J4)', () => {
  beforeEach(() => {
    useAppStore.setState(useAppStore.getInitialState());
  });

  it('lists exactly the state fields the persisted slice is built from', () => {
    const read = new Set<string>();
    const state = useAppStore.getState();
    const tracking = new Proxy(state, {
      get(target, key, receiver) {
        if (typeof key === 'string') read.add(key);
        return Reflect.get(target, key, receiver);
      },
    });
    buildPersistedAppState(tracking);
    expect([...read].sort()).toEqual([...PERSISTED_SOURCE_KEYS].sort());
  });

  it('returns the same object until a persisted source changes', () => {
    const build = vi.fn(buildPersistedAppState);
    const partialize = createMemoizedPartialize(build);
    const first = partialize(useAppStore.getState());

    useAppStore.setState({ currentTime: 1234 });
    expect(partialize(useAppStore.getState())).toBe(first);

    useAppStore.setState({ activeTab: 'canvas' });
    expect(partialize(useAppStore.getState())).not.toBe(first);
    expect(build).toHaveBeenCalledTimes(2);
  });

  it('a 60fps playhead and job progress ticks never rebuild the slice or schedule a write', () => {
    const storage = (
      useAppStore as unknown as {
        persist: { getOptions: () => { storage: { flush: () => void; hasPending: () => boolean } } };
      }
    ).persist.getOptions().storage;
    useAppStore.getState().addJob({
      id: 'tick-job', type: 'image', status: 'processing', progress: 0, params: {}, createdAt: new Date(),
    });
    storage.flush();
    const write = vi.spyOn(globalThis.localStorage ?? { setItem: () => undefined }, 'setItem');

    for (let frame = 0; frame < 1000; frame++) {
      useAppStore.setState({ currentTime: frame * 16.7 });
      useAppStore.getState().updateJob('tick-job', { progress: frame / 10 });
    }

    // Neither field is persisted: the memoized slice is the object the storage
    // already holds, so nothing is queued, serialized or written.
    expect(storage.hasPending()).toBe(false);
    storage.flush();
    expect(write).not.toHaveBeenCalled();
    write.mockRestore();

    // A persisted change still lands.
    useAppStore.setState({ activeTab: 'assets' });
    expect(storage.hasPending()).toBe(true);
    storage.flush();
  });
});

describe('persist version + migrate (#J3/#J12/#J17)', () => {
  it('drops the dead fields, the asset placeholders and the dead composition layers', () => {
    const legacy = {
      activeTab: 'generate',
      darkMode: true,
      recentProjects: [],
      generationMode: 'image',
      migrationStatus: 'idle',
      assetLibrary: [videoAsset()],
      compositionLayers: {
        aspectFrame: { visible: true, opacity: 1 },
        reference: { visible: true, opacity: 1, blendMode: 'normal' },
        controlNet: { visible: true, opacity: 0.7 },
        regionMasks: { visible: true, opacity: 0.5 },
      },
    };
    const migrated = migratePersistedAppState(legacy, 0) as Record<string, unknown>;

    for (const dead of ['darkMode', 'recentProjects', 'generationMode', 'migrationStatus']) {
      expect(migrated).not.toHaveProperty(dead);
    }
    const [asset] = migrated.assetLibrary as AssetRecord[];
    expect(asset.previewUrl).toBe('');
    expect(asset.thumbnail).toBe('');
    expect(Object.keys(migrated.compositionLayers as object).sort()).toEqual(['aspectFrame', 'reference']);
    expect(legacy).toHaveProperty('darkMode'); // the input is not mutated
  });

  it('clears the workflow checkpoint names older builds chose for the user (v3)', () => {
    const loader = (id: string, value: string) => ({
      id,
      classType: 'CheckpointLoaderSimple',
      label: 'Model Loader',
      position: { x: 7, y: 9 },
      inputs: { ckpt_name: { kind: 'literal', value } },
    });
    const stored = {
      workflowRecords: [
        // An edited built-in: its shipped Model Loader and a picker-added one.
        {
          id: 'image-generation-baseline',
          graph: {
            nodes: { model: loader('model', 'flux-dev.safetensors'), 'node-1': loader('node-1', 'flux1-dev.safetensors') },
            edges: [],
          },
        },
        { id: 'storyboard-frame', graph: null, viewport: { x: 0, y: 0, zoom: 1 } },
        // An imported graph keeps the names it came with; only picker nodes are cleared.
        {
          id: 'workflow-imported',
          graph: {
            nodes: { '4': loader('4', 'flux1-dev.safetensors'), 'node-2': loader('node-2', 'flux1-dev.safetensors') },
            edges: [],
          },
        },
      ],
    };

    type Stored = { graph: { nodes: Record<string, { inputs: { ckpt_name: unknown }; position: unknown }> } | null };
    const migrated = migratePersistedAppState(stored, 2) as { workflowRecords: Stored[] };
    const [baseline, storyboard, imported] = migrated.workflowRecords;
    const empty = { kind: 'literal', value: '' };
    expect(baseline.graph?.nodes.model.inputs.ckpt_name).toEqual(empty);
    expect(baseline.graph?.nodes['node-1'].inputs.ckpt_name).toEqual(empty);
    expect(baseline.graph?.nodes.model.position).toEqual({ x: 7, y: 9 });
    expect(storyboard.graph).toBeNull();
    expect(imported.graph?.nodes['4'].inputs.ckpt_name).toEqual({ kind: 'literal', value: 'flux1-dev.safetensors' });
    expect(imported.graph?.nodes['node-2'].inputs.ckpt_name).toEqual(empty);
    // The input is not mutated, and a v3 payload (names the user chose) is left alone.
    expect(stored.workflowRecords[0].graph?.nodes.model?.inputs.ckpt_name.value).toBe('flux-dev.safetensors');
    const current = migratePersistedAppState(stored, 3) as { workflowRecords: Stored[] };
    expect(current.workflowRecords[0].graph?.nodes['node-1'].inputs.ckpt_name).toEqual({
      kind: 'literal',
      value: 'flux1-dev.safetensors',
    });
  });

  it('turns control layer steps that worked as fractions into the same percent (v4)', () => {
    const steps: Array<[unknown, unknown]> = [
      [0, 0.6],
      [0, 1],
      [0.07, undefined],
      [undefined, 1],
      [5, 80],
      [0, 100],
      [1, 50],
      [undefined, undefined],
    ];
    const stored = {
      projects: [
        { id: 'p1', scenes: [{ id: 's1', canvasControlLayers: steps.map(([startStep, endStep]) => ({ startStep, endStep })) }] },
        { id: 'p2', scenes: [{ id: 's2' }] },
        null,
      ],
    };
    const read = (state: unknown) =>
      (state as { projects: Array<{ scenes: Array<{ canvasControlLayers: Array<{ startStep?: number; endStep?: number }> }> }> })
        .projects[0].scenes[0].canvasControlLayers.map((layer) => [layer.startStep, layer.endStep]);

    expect(read(migratePersistedAppState(stored, 3))).toEqual([
      // Accepted before, so each keeps the run it gave.
      [0, 60],
      [0, 100],
      [7, undefined],
      [undefined, 100],
      // Refused before, so already the percent the user typed.
      [5, 80],
      [0, 100],
      [1, 50],
      [undefined, undefined],
    ]);
    // Steps saved by this version are percent already.
    expect(read(migratePersistedAppState(stored, 4))).toEqual(steps);
  });

  it('is at the current version', () => {
    expect(persistOptions().version).toBe(PERSIST_VERSION);
    expect(PERSIST_VERSION).toBe(4);
  });
});

describe('asset placeholders are a display artefact, not persisted data (#J3)', () => {
  beforeEach(() => {
    useAppStore.setState(useAppStore.getInitialState());
  });

  it('persists video assets without the placeholder SVGs and rebuilds them on load', () => {
    const media: MediaAsset = {
      id: 'media::v',
      name: 'Clip',
      type: 'video',
      source: 'generated',
      path: 'D:/v.mp4',
      previewUrl: 'D:/v.mp4',
      thumbnailUrl: toPreviewUrl('D:/v.mp4', { type: 'video', label: 'Clip' }),
      posterUrl: toPreviewUrl('D:/v.mp4', { type: 'video', label: 'Clip' }),
      metadata: {},
      createdAt: '2026-01-01T00:00:00Z',
    };
    useAppStore.setState({ assetLibrary: [videoAsset()], mediaAssets: [media] });

    const persisted = buildPersistedAppState(useAppStore.getState());
    expect(JSON.stringify(persisted)).not.toContain('data:image/svg+xml');
    expect(persisted.mediaAssets[0].previewUrl).toBe('D:/v.mp4');

    const merged = persistOptions().merge(JSON.parse(JSON.stringify(persisted)), useAppStore.getInitialState());
    expect(isMediaPlaceholderPreview(merged.assetLibrary[0].thumbnail)).toBe(true);
    expect(merged.assetLibrary[0].previewUrl).toBe(videoAsset().previewUrl);
    expect(isMediaPlaceholderPreview(merged.mediaAssets[0].thumbnailUrl)).toBe(true);
    expect(isMediaPlaceholderPreview(merged.mediaAssets[0].posterUrl)).toBe(true);
  });

  it('merges a first run (nothing stored) over the defaults', () => {
    const merged = persistOptions().merge(undefined, useAppStore.getInitialState());
    expect(merged.activeTab).toBe(useAppStore.getInitialState().activeTab);
  });
});

describe('built-in prompt templates refresh on load (#J16)', () => {
  it('replaces stored built-ins with the shipped catalog and keeps user templates and favorites', () => {
    const [first, ...rest] = BUILT_IN_PROMPT_TEMPLATES;
    const staleBuiltIn: PromptTemplate = {
      ...first,
      promptText: 'stale, (weighted:1.3) syntax',
      suggestedSettings: { ...first.suggestedSettings, model: 'sd-xl' },
      isFavorite: true,
      lastUsedAt: 123,
    };
    const retired: PromptTemplate = { ...first, id: 'retired-built-in', isBuiltIn: true };
    const mine: PromptTemplate = { ...first, id: 'user-1', name: 'Mine', isBuiltIn: false, promptText: 'my words' };

    const merged = persistOptions().merge(
      { promptTemplates: [staleBuiltIn, retired, mine] },
      useAppStore.getInitialState(),
    );

    const refreshed = merged.promptTemplates.find((t) => t.id === first.id)!;
    expect(refreshed.promptText).toBe(first.promptText);
    expect(refreshed.suggestedSettings).toEqual(first.suggestedSettings);
    expect(refreshed.isFavorite).toBe(true);
    expect(refreshed.lastUsedAt).toBe(123);
    expect(merged.promptTemplates.some((t) => t.id === 'retired-built-in')).toBe(false);
    expect(merged.promptTemplates.filter((t) => t.isBuiltIn).map((t) => t.id)).toEqual(
      BUILT_IN_PROMPT_TEMPLATES.map((t) => t.id),
    );
    expect(merged.promptTemplates.find((t) => t.id === 'user-1')).toEqual(mine);
    expect(rest.length).toBeGreaterThan(0);
  });
});

describe('store global exposure (#J13)', () => {
  it('exposes the store only in dev, an E2E harness build, or under automation', () => {
    expect(shouldExposeStoreGlobal({ DEV: false }, { webdriver: false })).toBe(false);
    expect(shouldExposeStoreGlobal({ DEV: false }, undefined)).toBe(false);
    expect(shouldExposeStoreGlobal({ DEV: true }, { webdriver: false })).toBe(true);
    expect(shouldExposeStoreGlobal({ DEV: false, VITE_E2E_STORE: '1' }, { webdriver: false })).toBe(true);
    expect(shouldExposeStoreGlobal({ DEV: false }, { webdriver: true })).toBe(true);
  });
});

describe('hydration gate', () => {
  it('settles for the synchronous test storage', async () => {
    await expect(whenAppStoreHydrated(50)).resolves.toBeUndefined();
  });
});

describe('iteration thumbnails load in the browser after a restart', () => {
  it('upgrades a legacy backend-relative thumbnail on load and keeps URLs as stored', () => {
    const node = (id: string, thumbnail: string) => [
      id,
      {
        id,
        parentId: null,
        branchId: 'b1',
        childrenIds: [],
        generationJob: { id, type: 'image', status: 'completed', progress: 100, params: {}, createdAt: 0 },
        thumbnail,
        settingsDiff: null,
        createdAt: 0,
        isPinned: false,
        note: '',
      },
    ];
    const merged = persistOptions().merge(
      {
        iterationNodes: [
          node('legacy', '/outputs/legacy/generated.png'),
          node('current', 'http://localhost:8000/outputs/current/generated.png'),
        ],
      },
      useAppStore.getInitialState(),
    );
    expect(merged.iterationNodes.get('legacy')?.thumbnail).toBe('http://localhost:8000/outputs/legacy/generated.png');
    expect(merged.iterationNodes.get('current')?.thumbnail).toBe('http://localhost:8000/outputs/current/generated.png');
  });
});

describe('generations cut off by a restart', () => {
  beforeEach(() => {
    useAppStore.setState(useAppStore.getInitialState());
  });

  function binding(id: string, status: 'queued' | 'running' | 'complete') {
    return {
      id,
      clipId: `clip-${id}`,
      prompt: 'a road',
      negativePrompt: '',
      model: 'flux-dev',
      generationType: 'image' as const,
      settings: {},
      referenceSetIds: [],
      variantIds: [],
      lastRunSummary: { status, outputMediaAssetId: 'asset-1', completedAt: null, errorMessage: null },
    };
  }

  function take(id: string, status: 'queued' | 'rendering' | 'candidate') {
    return {
      id,
      clipId: 'clip-a',
      retakeRangeId: 'range-a',
      mediaAssetId: null,
      prompt: '',
      negativePrompt: '',
      model: '',
      settings: {},
      referenceSetIds: [],
      status,
      createdAt: '',
      updatedAt: '',
    };
  }

  it('load as failed, so the clip is free for a new run', () => {
    const merged = persistOptions().merge(
      {
        clipGenerationBindings: [binding('a', 'queued'), binding('b', 'running'), binding('c', 'complete')],
      },
      useAppStore.getInitialState(),
    );

    expect(merged.clipGenerationBindings.map((entry) => entry.lastRunSummary?.status)).toEqual([
      'failed',
      'failed',
      'complete',
    ]);
    expect(merged.clipGenerationBindings[0].lastRunSummary?.errorMessage).toBe(INTERRUPTED_GENERATION_MESSAGE);
    // The previous output stays linked; only the run state changes.
    expect(merged.clipGenerationBindings[0].lastRunSummary?.outputMediaAssetId).toBe('asset-1');
  });

  it('settles retake takes that were queued or rendering', () => {
    const settled = settleInterruptedClipGenerations(
      [],
      [take('t1', 'queued'), take('t2', 'rendering'), take('t3', 'candidate')],
    );
    expect(settled.takes.map((entry) => entry.status)).toEqual(['failed', 'failed', 'candidate']);
  });
});

describe('built-in pipelines come from the shipped code on load', () => {
  const OLD_HDR_STEPS = [
    { id: 's1', type: 'color-correct', label: 'HDR Color', params: { saturation: 1.2, contrast: 1.1 }, enabled: true },
    { id: 's2', type: 'sharpen', label: 'Detail Sharpen', params: { amount: 0.3 }, enabled: true },
  ];
  const shippedHdr = () =>
    useAppStore.getInitialState().pipelines.find((pipeline) => pipeline.id === 'builtin-hdr-enhance')!;

  it('replaces a stored built-in the user never edited with the shipped one', () => {
    const stored = { ...shippedHdr(), steps: OLD_HDR_STEPS, created: '2026-01-01T00:00:00Z', modified: '2026-01-01T00:00:00Z' };
    const merged = persistOptions().merge({ pipelines: [stored] }, useAppStore.getInitialState());

    const hdr = merged.pipelines.filter((pipeline) => pipeline.name.startsWith('HDR Enhance'));
    expect(hdr).toHaveLength(1);
    expect(hdr[0].isBuiltIn).toBe(true);
    expect(hdr[0].steps[0].params).toEqual({ saturation: 20, contrast: 10 });
  });

  it('keeps a built-in the user edited as their own copy, beside the shipped one', () => {
    const edited = {
      ...shippedHdr(),
      steps: [...OLD_HDR_STEPS.slice(0, 1)],
      created: '2026-01-01T00:00:00Z',
      modified: '2026-02-01T00:00:00Z',
    };
    const merged = persistOptions().merge({ pipelines: [edited] }, useAppStore.getInitialState());

    const shipped = merged.pipelines.find((pipeline) => pipeline.id === 'builtin-hdr-enhance');
    expect(shipped?.isBuiltIn).toBe(true);
    expect(shipped?.steps).toHaveLength(2);
    const copy = merged.pipelines.find((pipeline) => pipeline.name === 'HDR Enhance (edited)');
    expect(copy).toMatchObject({ isBuiltIn: false, steps: edited.steps });
    expect(copy?.id).not.toBe('builtin-hdr-enhance');
  });

  it('keeps the user pipelines and restores every shipped built-in', () => {
    const mine = {
      id: 'user-1', name: 'Mine', description: '', isBuiltIn: false,
      steps: [{ id: 'a', type: 'blur', label: 'Blur', params: {}, enabled: true }],
      created: '2026-01-01T00:00:00Z', modified: '2026-01-01T00:00:00Z',
    };
    const merged = persistOptions().merge({ pipelines: [mine] }, useAppStore.getInitialState());

    expect(merged.pipelines.find((pipeline) => pipeline.id === 'user-1')).toEqual(mine);
    for (const builtIn of useAppStore.getInitialState().pipelines) {
      expect(merged.pipelines.some((pipeline) => pipeline.id === builtIn.id && pipeline.isBuiltIn)).toBe(true);
    }
  });
});

describe('workflows survive a restart', () => {
  beforeEach(() => {
    useAppStore.setState(useAppStore.getInitialState());
  });

  const roundTrip = () =>
    persistOptions().merge(
      JSON.parse(JSON.stringify(buildPersistedAppState(useAppStore.getState()))),
      useAppStore.getInitialState(),
    );

  it('keeps an imported workflow, its run history and the active workflow', () => {
    const imported = useAppStore.getState().createWorkflowFromGraph('Imported', {
      nodes: useAppStore.getState().workflowRecords[0].graph.nodes,
      edges: useAppStore.getState().workflowRecords[0].graph.edges,
    });
    useAppStore.getState().recordWorkflowRun(imported.id, { status: 'complete', summary: 'Made one image' });

    const merged = roundTrip();
    const restored = merged.workflowRecords.find((workflow) => workflow.id === imported.id);
    expect(restored?.name).toBe('Imported');
    expect(restored?.runHistory.map((run) => run.summary)).toEqual(['Made one image']);
    expect(merged.activeWorkflowId).toBe(imported.id);
    expect(merged.workflowRuntimeById).toEqual({});
  });

  it('keeps graph edits to a built-in, and loads an untouched built-in from the shipped code', () => {
    const [baseline, storyboard] = useAppStore.getState().workflowRecords;
    useAppStore.getState().moveWorkflowNode(baseline.id, 'sampler', { x: 999, y: 111 });
    useAppStore.getState().setWorkflowGraphViewport(storyboard.id, { x: 5, y: 6, zoom: 1.5 });

    const persisted = buildPersistedAppState(useAppStore.getState());
    const storedStoryboard = persisted.workflowRecords.find((workflow) => workflow.id === storyboard.id);
    // Untouched nodes and edges are not stored, so a fixed built-in graph reaches this install.
    expect(storedStoryboard?.graph).toBeNull();

    const merged = roundTrip();
    const restoredBaseline = merged.workflowRecords.find((workflow) => workflow.id === baseline.id);
    const restoredStoryboard = merged.workflowRecords.find((workflow) => workflow.id === storyboard.id);
    expect(restoredBaseline?.graph.nodes.sampler.position).toEqual({ x: 999, y: 111 });
    expect(restoredStoryboard?.graph.nodes).toEqual(storyboard.graph.nodes);
    expect(restoredStoryboard?.graph.viewport).toEqual({ x: 5, y: 6, zoom: 1.5 });
  });

  it('settles a run the restart cut off', () => {
    const [baseline] = useAppStore.getState().workflowRecords;
    useAppStore.getState().setWorkflowStatus(baseline.id, 'running');
    useAppStore.getState().recordWorkflowRun(baseline.id, { status: 'running', summary: 'Rendering' });

    const restored = roundTrip().workflowRecords.find((workflow) => workflow.id === baseline.id);
    expect(restored?.status).toBe('ready');
    expect(restored?.runHistory[0]).toMatchObject({ status: 'failed', summary: INTERRUPTED_GENERATION_MESSAGE });
  });

  it('falls back to the first workflow when the stored active one is gone', () => {
    const merged = persistOptions().merge(
      { workflowRecords: [], activeWorkflowId: 'workflow-gone' },
      useAppStore.getInitialState(),
    );
    expect(merged.workflowRecords.map((workflow) => workflow.id)).toEqual(
      useAppStore.getInitialState().workflowRecords.map((workflow) => workflow.id),
    );
    expect(merged.activeWorkflowId).toBe(merged.workflowRecords[0].id);
  });
});
