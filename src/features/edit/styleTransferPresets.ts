/**
 * Style Transfer presets: each one is prompt text appended to the guided
 * img2img pass (runGuidedEditTool 'style-transfer'). The AI Tools panel
 * (AIToolsPanel.tsx) and the pipeline Style Transfer step both offer this one
 * list.
 */

export interface StyleTransferPreset {
  id: string;
  name: string;
  modifier: string;
}

export const STYLE_TRANSFER_PRESETS: readonly StyleTransferPreset[] = [
  { id: 'van-gogh', name: 'Van Gogh', modifier: 'in the style of Vincent van Gogh, swirling impasto brushstrokes, post-impressionist oil painting' },
  { id: 'monet', name: 'Monet', modifier: 'in the style of Claude Monet, impressionist oil painting, soft dappled light, plein air' },
  { id: 'ukiyo-e', name: 'Ukiyo-e', modifier: 'ukiyo-e woodblock print, flat colors, bold outlines, Edo period Japanese art' },
  { id: 'comic', name: 'Comic', modifier: 'comic book art, bold ink lines, halftone dots, dynamic composition' },
  { id: 'watercolor', name: 'Watercolor', modifier: 'watercolor painting, soft washes, flowing pigment, paper texture' },
  { id: 'pencil', name: 'Pencil Sketch', modifier: 'pencil sketch, graphite drawing, cross-hatching, detailed shading' },
];

export const DEFAULT_STYLE_TRANSFER_PRESET_ID = 'van-gogh';

/** The preset a stored value names, by id or display name (any case), or undefined. */
export function findStyleTransferPreset(value: unknown): StyleTransferPreset | undefined {
  if (typeof value !== 'string') return undefined;
  const key = value.trim().toLowerCase();
  return STYLE_TRANSFER_PRESETS.find(
    (preset) => preset.id === key || preset.name.toLowerCase() === key,
  );
}
