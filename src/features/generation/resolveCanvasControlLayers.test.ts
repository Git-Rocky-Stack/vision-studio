import { describe, expect, it } from 'vitest';

import type { MediaAsset, ReferenceSet } from '@/types/media';
import type { CanvasControlLayer, Scene } from '@/types/project';
import { DEFAULT_CANVAS_CONTROL_LAYER_MASK, DEFAULT_GENERATION_CONFIG, DEFAULT_SCENE_METADATA, DEFAULT_SCENE_TRANSITION } from '@/types/project';
import { resolveCanvasControlLayers } from './resolveCanvasControlLayers';

function buildMask() {
  return {
    ...DEFAULT_CANVAS_CONTROL_LAYER_MASK,
    points: [
      { x: 24, y: 32 },
      { x: 224, y: 32 },
      { x: 224, y: 196 },
      { x: 24, y: 196 },
    ],
    bounds: { x: 24, y: 32, width: 200, height: 164 },
  };
}

function buildLayer(overrides: Partial<CanvasControlLayer>): CanvasControlLayer {
  return {
    id: overrides.id ?? crypto.randomUUID(),
    sceneId: overrides.sceneId ?? 'scene-1',
    name: overrides.name ?? 'Layer',
    type: overrides.type ?? 'controlnet',
    mask: overrides.mask ?? buildMask(),
    visible: overrides.visible ?? true,
    opacity: overrides.opacity ?? 1,
    previewTint: overrides.previewTint ?? '#d1d5db',
    sourceMediaAssetId: overrides.sourceMediaAssetId,
    sourcePath: overrides.sourcePath,
    referenceSetId: overrides.referenceSetId,
    preprocessor: overrides.preprocessor,
    weight: overrides.weight,
    startStep: overrides.startStep,
    endStep: overrides.endStep,
    controlMode: overrides.controlMode,
    prompt: overrides.prompt,
    negativePrompt: overrides.negativePrompt,
    metadata: overrides.metadata ?? {},
  };
}

function buildScene(canvasControlLayers: CanvasControlLayer[]): Scene {
  return {
    id: 'scene-1',
    orderIndex: 0,
    name: 'Shot 1',
    prompt: 'hero walks into frame',
    negativePrompt: '',
    generationConfig: { ...DEFAULT_GENERATION_CONFIG },
    referenceImages: [],
    referenceSetIds: [],
    canvasControlLayers,
    activeCanvasControlLayerId: canvasControlLayers[0]?.id ?? null,
    timelineClipIds: [],
    frames: [],
    regionLocks: [],
    transitions: { ...DEFAULT_SCENE_TRANSITION },
    camera: [],
    metadata: { ...DEFAULT_SCENE_METADATA, created: '', modified: '' },
    status: 'draft',
    characterRefs: [],
  };
}

const mediaAssets: MediaAsset[] = [
  {
    id: 'asset-controlnet',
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
  },
  {
    id: 'asset-reference',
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
  },
];

const referenceSets: ReferenceSet[] = [
  {
    id: 'reference-set-1',
    name: 'Style references',
    scope: 'scene',
    projectId: 'project-1',
    sceneId: 'scene-1',
    clipId: null,
    items: [
      {
        id: 'reference-item-1',
        slot: 'style',
        mediaAssetId: 'asset-reference',
        path: 'C:/vision-studio-inputs/style-frame.png',
        label: 'Style Frame',
        orderIndex: 0,
      },
    ],
    notes: '',
    tags: [],
    createdAt: '2026-04-23T00:00:00.000Z',
    updatedAt: '2026-04-23T00:00:00.000Z',
  },
];

describe('resolveCanvasControlLayers', () => {
  it('projects mask brushSize into the payload as brush_size', () => {
    const scene = buildScene([
      buildLayer({
        id: 'controlnet-layer',
        name: 'Pose Guide',
        type: 'controlnet',
        sourceMediaAssetId: 'asset-controlnet',
        preprocessor: 'canny',
        mask: { ...buildMask(), type: 'brush', brushSize: 24 },
      }),
    ]);

    const resolved = resolveCanvasControlLayers({
      scene,
      mediaAssets,
      referenceSets,
      generationType: 'image',
      baseImagePath: 'C:/vision-studio-output/current/frame.png',
    });

    expect(resolved.errors).toEqual([]);
    expect(resolved.controlnet[0].mask.brush_size).toBe(24);
  });

  it('omits brush_size when the mask has no recorded stroke width', () => {
    const scene = buildScene([
      buildLayer({
        id: 'controlnet-layer',
        type: 'controlnet',
        sourceMediaAssetId: 'asset-controlnet',
        preprocessor: 'canny',
      }),
    ]);

    const resolved = resolveCanvasControlLayers({
      scene,
      mediaAssets,
      referenceSets,
      generationType: 'image',
      baseImagePath: 'C:/vision-studio-output/current/frame.png',
    });

    expect(resolved.controlnet[0].mask.brush_size).toBeUndefined();
  });

  it('resolves visible image control layers into generation payload fragments', () => {
    const scene = buildScene([
      buildLayer({
        id: 'controlnet-layer',
        name: 'Pose Guide',
        type: 'controlnet',
        sourceMediaAssetId: 'asset-controlnet',
        preprocessor: 'openpose',
        weight: 0.8,
        startStep: 10,
        endStep: 60,
      }),
      buildLayer({
        id: 'reference-layer',
        name: 'Style Guide',
        type: 'reference-image',
        referenceSetId: 'reference-set-1',
      }),
      buildLayer({
        id: 'inpaint-layer',
        name: 'Fill Mask',
        type: 'inpaint-mask',
        prompt: 'restore the missing shoulder detail',
      }),
    ]);

    const resolved = resolveCanvasControlLayers({
      scene,
      mediaAssets,
      referenceSets,
      generationType: 'image',
      baseImagePath: 'C:/vision-studio-output/current/frame.png',
    });

    expect(resolved.visibleLayerCount).toBe(3);
    expect(resolved.errors).toEqual([]);
    expect(resolved.controlnet).toEqual([
      expect.objectContaining({
        layer_id: 'controlnet-layer',
        source_path: 'C:/vision-studio-inputs/pose-map.png',
        preprocessor: 'openpose',
        strength: 0.8,
        start_step: 0.1,
        end_step: 0.6,
      }),
    ]);
    expect(resolved.referenceImages).toEqual([
      expect.objectContaining({
        layer_id: 'reference-layer',
        source_path: 'C:/vision-studio-inputs/style-frame.png',
        strength: 1,
      }),
    ]);
    expect(resolved.inpaint).toEqual(
      expect.objectContaining({
        layer_id: 'inpaint-layer',
        image_path: 'C:/vision-studio-output/current/frame.png',
        prompt: 'restore the missing shoulder detail',
      }),
    );
  });

  describe('start and end step', () => {
    const resolveLayer = (overrides: Partial<CanvasControlLayer>) =>
      resolveCanvasControlLayers({
        scene: buildScene([
          buildLayer({ name: 'Guide', sourcePath: 'C:/guide.png', preprocessor: 'canny', ...overrides }),
        ]),
        mediaAssets,
        referenceSets,
        generationType: 'image',
        baseImagePath: 'C:/vision-studio-output/current/frame.png',
      });

    it.each([
      [5, 80, 0.05, 0.8],
      [0, 100, 0, 1],
      [undefined, undefined, 0, 1],
      [25, undefined, 0.25, 1],
      [undefined, 40, 0, 0.4],
    ])('sends %s to %s percent as the fraction the backend takes', (startStep, endStep, start, end) => {
      const resolved = resolveLayer({ startStep, endStep });
      expect(resolved.errors).toEqual([]);
      expect(resolved.controlnet[0]).toMatchObject({ start_step: start, end_step: end });
    });

    it.each([
      [80, 20],
      [50, 50],
      [100, undefined],
      [undefined, 0],
      [-5, 50],
      [0, 101],
    ])('reports %s to %s, which the pipeline would refuse', (startStep, endStep) => {
      expect(resolveLayer({ startStep, endStep }).errors).toEqual([
        'Guide needs a Start Step lower than its End Step, both from 0 to 100.',
      ]);
    });

    it('ignores steps left on a layer switched to a type that does not use them', () => {
      expect(resolveLayer({ type: 'inpaint-mask', startStep: 80, endStep: 20 }).errors).toEqual([]);
    });
  });

  it('threads layer weight into reference strength (#34 PR4 IP-Adapter scale)', () => {
    const scene = buildScene([
      buildLayer({
        id: 'weighted-reference',
        name: 'Weighted Reference',
        type: 'reference-image',
        sourceMediaAssetId: 'asset-reference',
        weight: 1.4,
      }),
    ]);

    const resolved = resolveCanvasControlLayers({
      scene,
      mediaAssets,
      referenceSets,
      generationType: 'image',
      baseImagePath: null,
    });

    expect(resolved.referenceImages[0].strength).toBe(1.4);
  });

  it('reports invalid visible layers instead of silently ignoring them', () => {
    const scene = buildScene([
      buildLayer({
        id: 'broken-controlnet',
        name: 'Broken ControlNet',
        type: 'controlnet',
        preprocessor: undefined,
        sourcePath: undefined,
      }),
      buildLayer({
        id: 'broken-reference',
        name: 'Broken Reference',
        type: 'reference-image',
        sourcePath: 'C:/vision-studio-inputs/reference.mp4',
        mask: {
          ...DEFAULT_CANVAS_CONTROL_LAYER_MASK,
          points: [],
          bounds: { x: 0, y: 0, width: 0, height: 0 },
        },
      }),
      buildLayer({
        id: 'mask-one',
        name: 'Mask One',
        type: 'inpaint-mask',
      }),
      buildLayer({
        id: 'mask-two',
        name: 'Mask Two',
        type: 'inpaint-mask',
      }),
    ]);

    const resolved = resolveCanvasControlLayers({
      scene,
      mediaAssets,
      referenceSets,
      generationType: 'image',
      baseImagePath: null,
    });

    expect(resolved.controlnet).toEqual([]);
    expect(resolved.referenceImages).toEqual([]);
    expect(resolved.inpaint).toBeNull();
    expect(resolved.errors).toContain('Broken ControlNet needs a source image or reference target.');
    expect(resolved.errors).toContain('Broken Reference needs a drawn mask on the canvas.');
    expect(resolved.errors).toContain('Broken Reference requires an image source.');
    expect(resolved.errors).toContain('Only one visible inpaint mask is supported at a time.');
    expect(resolved.errors).toContain('Mask One needs a usable base image on the canvas.');
  });

  it('ignores canvas control layers outside image generation mode', () => {
    const scene = buildScene([
      buildLayer({
        id: 'controlnet-layer',
        name: 'Pose Guide',
        type: 'controlnet',
        sourceMediaAssetId: 'asset-controlnet',
        preprocessor: 'openpose',
      }),
    ]);

    const resolved = resolveCanvasControlLayers({
      scene,
      mediaAssets,
      referenceSets,
      generationType: 'video',
      baseImagePath: 'C:/vision-studio-output/current/frame.png',
    });

    expect(resolved).toEqual({
      visibleLayerCount: 0,
      controlnet: [],
      referenceImages: [],
      inpaint: null,
      errors: [],
    });
  });
});
