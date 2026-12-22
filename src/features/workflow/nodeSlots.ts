/**
 * Named-output <-> integer-slot reconciliation for first-class Comfy nodes.
 * In-app graphs label links by named output (e.g. 'CONDITIONING'); ComfyUI link
 * tuples require the integer output-slot index. This map bridges the two so
 * exports are genuinely ComfyUI-loadable and imports stay internally consistent.
 * Slots follow ComfyUI's canonical output ordering for each node.
 */
export const NODE_OUTPUT_SLOTS: Record<string, string[]> = {
  CheckpointLoaderSimple: ['MODEL', 'CLIP', 'VAE'],
  CLIPTextEncode: ['CONDITIONING'],
  EmptyLatentImage: ['LATENT'],
  KSampler: ['LATENT'],
  VAEDecode: ['IMAGE'],
  VAELoader: ['VAE'],
  LoraLoader: ['MODEL', 'CLIP'],
  // SaveImage / PreviewImage are terminal (no outputs).
};

/**
 * The link-typed inputs of each first-class node and the output type each one
 * takes, in ComfyUI's own INPUT_TYPES order. Literal inputs (seed, text,
 * ckpt_name...) are not listed: they never take a link. VAELoader is listed
 * for completeness (it has no link inputs).
 */
export const NODE_INPUT_SLOTS: Record<string, Record<string, string>> = {
  CheckpointLoaderSimple: {},
  CLIPTextEncode: { clip: 'CLIP' },
  EmptyLatentImage: {},
  KSampler: { model: 'MODEL', positive: 'CONDITIONING', negative: 'CONDITIONING', latent_image: 'LATENT' },
  VAEDecode: { samples: 'LATENT', vae: 'VAE' },
  VAELoader: {},
  LoraLoader: { model: 'MODEL', clip: 'CLIP' },
  PreviewImage: { images: 'IMAGE' },
  SaveImage: { images: 'IMAGE' },
};

/** The type a link input takes, or null for a literal input or an unknown node type. */
export function inputSlotType(classType: string, input: string): string | null {
  const inputs = NODE_INPUT_SLOTS[classType];
  if (!inputs || !Object.prototype.hasOwnProperty.call(inputs, input)) return null;
  return inputs[input] ?? null;
}

export function namedOutputToSlot(classType: string, output: string): number | null {
  const slots = NODE_OUTPUT_SLOTS[classType];
  if (!slots) return null;
  const index = slots.indexOf(output);
  return index === -1 ? null : index;
}

export function slotToNamedOutput(classType: string, slot: number): string | null {
  const slots = NODE_OUTPUT_SLOTS[classType];
  if (!slots) return null;
  return slots[slot] ?? null;
}
