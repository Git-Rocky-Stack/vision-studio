import { readFileSync } from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';

import { IPC_CONTRACT } from '../shared/ipcContract';
import { LOCAL_MAX_PROMPT_CHARS, VIDEO_MAX_EDGE, VIDEO_MAX_PIXELS } from '../shared/localEngineLimits';
import {
  DENOISING_STRENGTH_MAX,
  DENOISING_STRENGTH_MIN,
  VIDEO_DURATION_MAX_SECONDS,
  VIDEO_DURATION_MIN_SECONDS,
  VIDEO_FRAME_LIMITS,
} from '../src/features/generation/requestLimits';

/**
 * The IPC contract must not admit what the backend refuses. A request the
 * contract accepts but the backend rejects comes back as a bare 422, and some
 * handlers report that as something else (a search 422 reads as "offline").
 * Each bound here is read from the backend source, so raising or lowering it
 * there fails this test until the contract follows.
 */

const repoRoot = path.resolve(__dirname, '..');
const mainPy = readFileSync(path.join(repoRoot, 'backend/main.py'), 'utf8');
const foundrySchemasPy = readFileSync(path.join(repoRoot, 'backend/foundry/schemas.py'), 'utf8');

function backendNumber(source: string, pattern: RegExp, label: string): number {
  const match = pattern.exec(source);
  if (!match) throw new Error(`backend bound not found: ${label}`);
  return Number(match[1]);
}

const accepts = (channel: keyof typeof IPC_CONTRACT, args: unknown[]) =>
  IPC_CONTRACT[channel].request.safeParse(args).success;

describe('IPC limits match the backend', () => {
  it('the generation controls offer only what the request models accept', () => {
    const range = (field: string) => {
      const match = new RegExp(`\\b${field}: (?:int|float) = Field\\(\\s*default=[\\d.]+, ge=([\\d.]+), le=([\\d.]+)`).exec(mainPy);
      if (!match) throw new Error(`backend bound not found: ${field}`);
      return [Number(match[1]), Number(match[2])];
    };
    expect([DENOISING_STRENGTH_MIN, DENOISING_STRENGTH_MAX]).toEqual(range('denoising_strength'));
    expect([VIDEO_DURATION_MIN_SECONDS, VIDEO_DURATION_MAX_SECONDS]).toEqual(range('duration'));
  });

  it('the local engine is asked for no more than its request models take', () => {
    expect(LOCAL_MAX_PROMPT_CHARS).toBe(backendNumber(mainPy, /^MAX_PROMPT_LENGTH = (\d+)$/m, 'MAX_PROMPT_LENGTH'));
    expect(VIDEO_MAX_EDGE).toBe(backendNumber(mainPy, /^MAX_VIDEO_EDGE = (\d+)$/m, 'MAX_VIDEO_EDGE'));
    const pixels = /^MAX_VIDEO_PIXELS = (\d+) \* (\d+)$/m.exec(mainPy)!;
    expect(VIDEO_MAX_PIXELS).toBe(Number(pixels[1]) * Number(pixels[2]));
    const maxPoints = Number(
      /^MAX_MASK_POINTS = ([\d_]+)$/m.exec(mainPy)![1].replaceAll('_', ''),
    );
    const masked = (points: number) => [{
      prompt: 'x', width: 512, height: 512, steps: 1, cfg_scale: 1,
      inpaint: {
        layer_id: 'a', layer_name: 'a', image_path: 'C:/a.png',
        mask: {
          type: 'brush',
          points: Array.from({ length: points }, () => ({ x: 0, y: 0 })),
          bounds: { x: 0, y: 0, width: 1, height: 1 },
        },
      },
    }];
    expect(accepts('generation:generate-image', masked(maxPoints))).toBe(true);
    expect(accepts('generation:generate-image', masked(maxPoints + 1))).toBe(false);
  });

  it('CLIP Skip is accepted over the same range on both sides', () => {
    expect(mainPy).toMatch(/clip_skip: int = Field\(\s*default=1, ge=1, le=2/);
    const request = { prompt: 'x', width: 512, height: 512, steps: 1, cfg_scale: 1 };
    expect(accepts('generation:generate-image', [{ ...request, clip_skip: 2 }])).toBe(true);
    expect(accepts('generation:generate-image', [{ ...request, clip_skip: 3 }])).toBe(false);
    expect(accepts('generation:generate-image', [{ ...request, clip_skip: 0 }])).toBe(false);
  });

  describe('the Start Frame', () => {
    const request = (image_path: string) => [{ prompt: 'waves', width: 1024, height: 576, duration: 4, fps: 24, image_path }];
    const dataUrl = (mime: string, bytes: Buffer) => `data:${mime};base64,${bytes.toString('base64')}`;
    const maxBytes = () =>
      backendNumber(mainPy, /^MAX_START_FRAME_BYTES = (\d+) \* 1024 \* 1024$/m, 'MAX_START_FRAME_BYTES') * 1024 * 1024;

    it('is accepted as the drop zone sends it: an ordinary image, inline', () => {
      const png = readFileSync(path.join(repoRoot, 'public/s2.png'));
      expect(png.length).toBeGreaterThan(4096);
      expect(accepts('generation:generate-video', request(dataUrl('image/png', png)))).toBe(true);
      expect(accepts('generation:generate-video', request(dataUrl('image/jpeg', png)))).toBe(true);
      expect(accepts('generation:generate-video', request(dataUrl('image/webp', png)))).toBe(true);
    });

    it('is capped at the size the backend decodes', () => {
      expect(accepts('generation:generate-video', request(dataUrl('image/jpeg', Buffer.alloc(maxBytes()))))).toBe(true);
      expect(accepts('generation:generate-video', request(dataUrl('image/jpeg', Buffer.alloc(maxBytes() + 3))))).toBe(false);
    });

    it('is refused in a form the backend does not decode', () => {
      expect(accepts('generation:generate-video', request('data:image/svg+xml;base64,AAAA'))).toBe(false);
      expect(accepts('generation:generate-video', request('data:image/png,AAAA'))).toBe(false);
      expect(accepts('generation:generate-video', request('data:text/html;base64,AAAA'))).toBe(false);
    });

    it('may still be a file path, with the path limit unchanged', () => {
      expect(accepts('generation:generate-video', request('C:/outputs/frame.png'))).toBe(true);
      expect(accepts('generation:generate-video', request('a'.repeat(4097)))).toBe(false);
    });
  });

  it('the frame limits the panel warns about are the generator limits', () => {
    const source = readFileSync(
      path.resolve(__dirname, '../backend/utils/direct_video_generator.py'),
      'utf-8',
    );
    const match = /VIDEO_FRAME_LIMITS = (\{[^}]*\})/.exec(source);
    expect(JSON.parse(match![1])).toEqual(VIDEO_FRAME_LIMITS);
  });

  it('models:search caps the query and page as GET /api/models/search does', () => {
    const maxQuery = backendNumber(mainPy, /\bq: str = Query\("", max_length=(\d+)\)/, 'search q max_length');
    const maxPage = backendNumber(mainPy, /\bpage: int = Query\(1, ge=1, le=(\d+)\)/, 'search page le');

    expect(accepts('models:search', ['a'.repeat(maxQuery), 'hf', maxPage, false])).toBe(true);
    expect(accepts('models:search', ['a'.repeat(maxQuery + 1), 'hf', 1, false])).toBe(false);
    expect(accepts('models:search', ['cat', 'hf', maxPage + 1, false])).toBe(false);
  });

  it('provision:start caps model ids as ProvisionStartRequest does', () => {
    const maxIds = backendNumber(
      foundrySchemasPy,
      /model_ids: Optional\[List\[str\]\] = Field\(default=None, max_length=(\d+)\)/,
      'ProvisionStartRequest.model_ids max_length',
    );
    const ids = (n: number) => Array.from({ length: n }, (_, i) => `model-${i}`);

    expect(accepts('provision:start', [{ modelIds: ids(maxIds) }])).toBe(true);
    expect(accepts('provision:start', [{ modelIds: ids(maxIds + 1) }])).toBe(false);
  });

  it('generation:export-timeline-sequence caps layers as TimelineExportRequest does', () => {
    const maxFrames = backendNumber(mainPy, /frames: List\[TimelineExportFrameRequest\] = Field\(min_length=1, max_length=(\d+)\)/, 'frames max_length');
    const maxLayers = backendNumber(mainPy, /^MAX_TIMELINE_LAYERS_PER_FRAME = (\d+)$/m, 'MAX_TIMELINE_LAYERS_PER_FRAME');
    const maxAudio = backendNumber(mainPy, /^MAX_TIMELINE_AUDIO_LAYERS = (\d+)$/m, 'MAX_TIMELINE_AUDIO_LAYERS');

    const layer = { source_path: 'C:/clip.png', media_type: 'image', source_time_ms: 0, opacity: 1 };
    const audio = {
      source_path: 'C:/track.wav',
      source_time_ms: 0,
      timeline_offset_ms: 0,
      duration_ms: 1000,
      clip_offset_ms: 0,
      clip_duration_ms: 1000,
      gain: 1,
      fade_in_ms: 0,
      fade_out_ms: 0,
    };
    const request = (frames: number, layers: number, audioLayers: number) => ({
      sequence_name: 'sequence',
      width: 512,
      height: 512,
      fps: 24,
      output_path: 'C:/out.mp4',
      frames: Array.from({ length: frames }, () => ({ time_ms: 0, layers: Array.from({ length: layers }, () => layer) })),
      audio_layers: Array.from({ length: audioLayers }, () => audio),
    });

    expect(accepts('generation:export-timeline-sequence', [request(1, maxLayers, maxAudio)])).toBe(true);
    expect(accepts('generation:export-timeline-sequence', [request(maxFrames, 1, 0)])).toBe(true);
    expect(accepts('generation:export-timeline-sequence', [request(1, maxLayers + 1, 0)])).toBe(false);
    expect(accepts('generation:export-timeline-sequence', [request(1, 1, maxAudio + 1)])).toBe(false);
    expect(accepts('generation:export-timeline-sequence', [request(maxFrames + 1, 1, 0)])).toBe(false);
    expect(accepts('generation:export-timeline-sequence', [request(0, 1, 0)])).toBe(false);
  });

  it('generation:export-timeline-sequence bounds the wipe and zoom fields as TimelineExportLayerRequest does', () => {
    const bound = (field: string) => {
      const match = new RegExp(`\\b${field}: float = Field\\(default=[\\d.]+, ge=([\\d.]+), le=([\\d.]+)\\)`).exec(mainPy);
      if (!match) throw new Error(`backend bound not found: ${field}`);
      return { min: Number(match[1]), max: Number(match[2]) };
    };
    const withLayer = (extra: Record<string, number>) => [{
      sequence_name: 'sequence',
      width: 512,
      height: 512,
      fps: 24,
      output_path: 'C:/out.mp4',
      frames: [{
        time_ms: 0,
        layers: [{ source_path: 'C:/clip.png', media_type: 'image', source_time_ms: 0, opacity: 1, ...extra }],
      }],
      audio_layers: [],
    }];

    for (const field of ['inset_left', 'inset_right', 'scale']) {
      const { min, max } = bound(field);
      expect(accepts('generation:export-timeline-sequence', withLayer({ [field]: min }))).toBe(true);
      expect(accepts('generation:export-timeline-sequence', withLayer({ [field]: max }))).toBe(true);
      expect(accepts('generation:export-timeline-sequence', withLayer({ [field]: min - 0.5 })), `${field} below ${min}`).toBe(false);
      expect(accepts('generation:export-timeline-sequence', withLayer({ [field]: max + 0.5 })), `${field} above ${max}`).toBe(false);
    }
  });
});
