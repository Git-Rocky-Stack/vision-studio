import type { BoundingBox, MaskType, Point } from './project';

export interface PromptHistoryEntry {
  id: string;
  prompt: string;
  negativePrompt: string;
  timestamp: Date;
  model: string;
  result?: string; // thumbnail path
}

export interface StylePreset {
  id: string;
  name: string;
  modifier: string;
  color: string; // hex color for the chip
  category: 'cinematic' | 'anime' | 'realistic' | 'artistic' | 'creative' | 'photography' | 'illustration' | 'abstract';
  isCustom: boolean;
}

export interface GenerationQueueItem {
  id: string;
  prompt: string;
  thumbnail?: string;
  /** Library path of the finished image, so loading the tile onto the canvas keeps it editable. */
  assetPath?: string;
  params: Record<string, unknown>;
  status: 'pending' | 'processing' | 'completed' | 'failed';
  createdAt: Date;
}

/** Generation settings recorded on a batch result (features/jobs/jobWatcher.ts). */
export interface BatchResultParams {
  width?: number;
  height?: number;
  steps?: number;
  cfgScale?: number;
  model?: string;
  negativePrompt?: string;
  scheduler?: string;
  /** Display form, e.g. "1024 x 1024". */
  resolution?: string;
  // Older results may carry further backend params.
  [key: string]: unknown;
}

export interface BatchResult {
  id: string;
  batchId: string;
  promptIndex: number;
  prompt: string;
  imagePath: string;
  assetPath?: string;
  seed: number;
  generationTime: number;
  params: BatchResultParams;
  createdAt: Date;
  isFavorite: boolean;
}

export interface GenerationDraft {
  generationType: 'image' | 'video';
  prompt: string;
  negativePrompt: string;
  width: number;
  height: number;
  steps: number;
  cfgScale: number;
  model: string;
  scheduler: string;
  seed: number;
  /** Set when the draft comes from a finished render; absent keeps the current choice. */
  clipSkip?: number;
  /** A clip's length in seconds and frame rate, when the draft comes from one. */
  duration?: number;
  fps?: number;
}

/**
 * The Generate panel's editable request. It lives in the store, not the
 * panel, so a tab or sub-mode switch (which unmounts the panel) keeps the
 * prompt, presets, LoRA mix and video model. The selected image model and the
 * still/video switch already live in the store and are read from there.
 */
export interface GenerateFormState {
  prompt: string;
  negativePrompt: string;
  activeStylePresets: string[];
  videoModel: string;
  denoisingStrength: number;
  loraConfigs: LoRAConfig[];
}

/** Quick Generate's form, kept in the store for the same reason. */
export interface QuickFormState {
  prompt: string;
  negativePrompt: string;
  model: string;
  /** Name of the chosen aspect ratio. */
  ratio: string;
}

export interface LoRAConfig {
  id: string;
  name: string;
  triggerWord: string;
  weight: number;
  color: string;
}

export interface ControlNetConfig {
  enabled: boolean;
  preprocessor: 'canny' | 'depth' | 'openpose' | 'scribble' | 'segmentation' | 'normal';
  referenceImage?: string;
  strength: number;
  startStep: number;
  endStep: number;
}

export interface GenerationMaskPayload {
  type: MaskType;
  points: Point[];
  bounds: BoundingBox;
  /** Brush/erase stroke diameter in intrinsic image pixels (#34). */
  brush_size?: number;
}

export interface GenerationControlNetLayerPayload {
  layer_id: string;
  layer_name: string;
  source_path: string;
  preprocessor: ControlNetConfig['preprocessor'] | string;
  strength: number;
  start_step: number;
  end_step: number;
  mask: GenerationMaskPayload;
  prompt?: string;
  negative_prompt?: string;
}

export interface GenerationReferenceImageLayerPayload {
  layer_id: string;
  layer_name: string;
  source_path: string;
  mask: GenerationMaskPayload;
  /** #34 PR4: IP-Adapter scale for this reference (threaded from layer.weight). */
  strength?: number;
}

export interface GenerationInpaintPayload {
  layer_id: string;
  layer_name: string;
  image_path: string;
  mask: GenerationMaskPayload;
  prompt?: string;
  negative_prompt?: string;
}

/** #34 PR2: AI Expand - the backend grows the canvas and builds the border mask. */
export interface GenerationOutpaintPayload {
  image_path: string;
  directions: Array<'up' | 'down' | 'left' | 'right'>;
  pixels: number;
  prompt?: string;
  negative_prompt?: string;
}

/** #34 PR2: background replacement - inverted U2-Net subject mask inpaint. */
export interface GenerationBackgroundReplacePayload {
  image_path: string;
}

export type GenerationMode = 'image' | 'video';

export interface VideoFrameInput {
  id: string;
  imageData: string;   // data URL or file path
  label: string;       // 'Start Frame' | 'End Frame'
}

/**
 * M9: per-request acceleration toggles, snake_case for the Python backend.
 * Each optimization is a tri-state string ('auto' | 'on' | 'off'); 'auto' lets
 * the backend decide from the hardware fit, 'on'/'off' force the toggle.
 */
export interface AccelerationRequestPayload {
  master_enable: boolean;
  sdpa: string;
  channels_last: string;
  compile: string;
  quantization: string;
  attention_slicing: string;
  tensorrt: string;
}

/** #136: one LoRA adapter to stack, by installed model id + weight (0-2). */
export interface LoraSelectionPayload {
  id: string;
  weight: number;
}

export interface ImageGenerationRequestPayload {
  prompt: string;
  negative_prompt?: string;
  width: number;
  height: number;
  steps: number;
  cfg_scale: number;
  seed?: number;
  model?: string;
  scheduler?: string;
  /** CLIP layer the prompt is read from, counted from the last (SD 1.5 only). */
  clip_skip?: number;
  controlnet?: GenerationControlNetLayerPayload[];
  reference_images?: GenerationReferenceImageLayerPayload[];
  image_path?: string;
  mask?: GenerationMaskPayload;
  inpaint?: GenerationInpaintPayload;
  /** #34 PR2: AI Expand pre-step (canvas growth + backend border mask). */
  outpaint?: GenerationOutpaintPayload;
  /** #34 PR2: background replacement (backend computes the inverted u2net mask). */
  background_replace?: GenerationBackgroundReplacePayload;
  /** #34: img2img/inpaint denoising strength (only sent with a guided pass). */
  denoising_strength?: number;
  /** M6: per-request hosted provider override for over-budget fallback routing. */
  __providerOverride?: 'openrouter' | 'huggingface';
  /** M9: optional per-request acceleration toggles (local generation only). */
  acceleration_settings?: AccelerationRequestPayload;
  /**
   * #136: LoRA adapters to stack. Local runs stack any mix; the HuggingFace
   * route accepts exactly one flux Hub-hosted LoRA at weight 1.0 (#42), and
   * OpenRouter has no LoRA contract (permanent decline).
   */
  loras?: LoraSelectionPayload[];
  /**
   * #42: renderer-resolved Hub repo id for HuggingFace adapter-by-model-id
   * dispatch. Required alongside `loras` on the HuggingFace route; the main
   * process revalidates shape and refuses LoRA-bearing jobs without it.
   */
  __huggingFaceLoraAdapter?: string;
}

// Every preset colour is a Carbon Pro token: a feature token, an LED or
// capability hue, or a neutral. Raw values are hex, not var(), because
// StylePresetsBar derives its selected tint with hexToRgba.
export const BUILT_IN_STYLE_PRESETS: StylePreset[] = [
  // Cinematic
  { id: 'cinematic', name: 'Cinematic', modifier: 'cinematic lighting, film grain, dramatic atmosphere, movie still', color: 'var(--color-feature-01)', category: 'cinematic', isCustom: false },
  { id: 'noir', name: 'Film Noir', modifier: 'film noir, high contrast black and white, dramatic shadows, venetian blinds light', color: '#888888', category: 'cinematic', isCustom: false },
  { id: 'golden-hour', name: 'Golden Hour', modifier: 'golden hour lighting, warm tones, long shadows, sunset glow', color: '#f59e0b', category: 'cinematic', isCustom: false },
  { id: 'teal-orange', name: 'Teal & Orange', modifier: 'teal and orange color grading, blockbuster movie look, complementary colors', color: '#f59e0b', category: 'cinematic', isCustom: false },
  // Anime
  { id: 'anime', name: 'Anime', modifier: 'anime style, cel shading, vibrant colors, Studio Ghibli inspired', color: 'var(--color-feature-05)', category: 'anime', isCustom: false },
  { id: 'manga', name: 'Manga', modifier: 'manga style, black and white ink, screentone, dramatic action lines', color: '#888888', category: 'anime', isCustom: false },
  { id: 'ghibli', name: 'Ghibli', modifier: 'Studio Ghibli style, lush watercolor backgrounds, whimsical, soft lighting', color: '#22c55e', category: 'anime', isCustom: false },
  // Realistic / Photography
  { id: 'photorealistic', name: 'Photorealistic', modifier: 'photorealistic, 8k UHD, DSLR, sharp focus, professional photography', color: 'var(--color-feature-06)', category: 'photography', isCustom: false },
  { id: 'portrait', name: 'Portrait', modifier: 'professional portrait photography, bokeh background, soft lighting, 85mm lens', color: '#e879f9', category: 'photography', isCustom: false },
  { id: 'macro', name: 'Macro', modifier: 'macro photography, extreme close-up, shallow depth of field, razor sharp detail', color: '#38bdf8', category: 'photography', isCustom: false },
  { id: 'fashion', name: 'Fashion', modifier: 'fashion photography, editorial, studio lighting, high-end retouching, vogue style', color: '#e879f9', category: 'photography', isCustom: false },
  { id: 'product', name: 'Product Shot', modifier: 'product photography, clean white background, studio lighting, commercial look', color: '#e6e6e6', category: 'photography', isCustom: false },
  // Artistic
  { id: 'oil-painting', name: 'Oil Painting', modifier: 'oil painting, textured brushstrokes, classical art, rich colors', color: 'var(--color-feature-04)', category: 'artistic', isCustom: false },
  { id: 'watercolor', name: 'Watercolor', modifier: 'watercolor painting, soft washes, flowing pigment, paper texture', color: '#60a5fa', category: 'artistic', isCustom: false },
  { id: 'pastel', name: 'Pastel', modifier: 'pastel drawing, soft muted colors, chalky texture, gentle blending', color: '#eab308', category: 'artistic', isCustom: false },
  { id: 'pencil-sketch', name: 'Pencil Sketch', modifier: 'pencil sketch, graphite drawing, cross-hatching, detailed shading', color: '#b3b3b3', category: 'illustration', isCustom: false },
  { id: 'ink-wash', name: 'Ink Wash', modifier: 'ink wash painting, sumi-e style, black ink gradients, minimalist composition', color: '#888888', category: 'artistic', isCustom: false },
  // Illustration
  { id: 'line-art', name: 'Line Art', modifier: 'line art, ink drawing, clean lines, detailed illustration', color: '#888888', category: 'illustration', isCustom: false },
  { id: 'comic-book', name: 'Comic Book', modifier: 'comic book art, bold lines, halftone dots, dynamic composition', color: '#ef4444', category: 'illustration', isCustom: false },
  { id: 'storybook', name: 'Storybook', modifier: 'childrens book illustration, whimsical, soft colors, hand-drawn feel', color: '#eab308', category: 'illustration', isCustom: false },
  { id: 'concept-art', name: 'Concept Art', modifier: 'concept art, digital painting, matte painting, environment design', color: '#60a5fa', category: 'illustration', isCustom: false },
  // Creative
  { id: '3d-render', name: '3D Render', modifier: '3D render, octane render, CGI, volumetric lighting, ray tracing', color: '#38bdf8', category: 'creative', isCustom: false },
  { id: 'pixel-art', name: 'Pixel Art', modifier: 'pixel art, 16-bit, retro game style, limited palette', color: 'var(--color-feature-03)', category: 'creative', isCustom: false },
  { id: 'neon', name: 'Neon', modifier: 'neon lights, cyberpunk, glowing, dark background, vivid colors', color: '#e879f9', category: 'creative', isCustom: false },
  { id: 'isometric', name: 'Isometric', modifier: 'isometric view, 3D perspective, clean vector, miniature world', color: '#22c55e', category: 'creative', isCustom: false },
  // Abstract
  { id: 'abstract', name: 'Abstract', modifier: 'abstract art, geometric shapes, bold colors, non-representational', color: '#e879f9', category: 'abstract', isCustom: false },
  { id: 'psychedelic', name: 'Psychedelic', modifier: 'psychedelic art, trippy colors, morphing patterns, surreal distortion', color: '#e879f9', category: 'abstract', isCustom: false },
];
