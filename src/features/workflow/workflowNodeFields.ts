/**
 * The value rules for the node fields the graph editor edits. Ranges follow the
 * local engine's image request (backend/main.py ImageGenerationRequest; a
 * drift test parses its bounds) and, where the backend has no bound, ComfyUI's
 * own node ranges (KSampler denoise, EmptyLatentImage batch_size). The
 * filename prefix follows the ComfyUI graph guard's path rules
 * (backend/utils/sanitization.py sanitize_path), so a value the editor keeps
 * is one Run on ComfyUI accepts.
 */

/** backend/main.py SEED_MAX: seeds are uint32; -1 asks for a random seed. */
export const SEED_MAX = 2 ** 32 - 1;

/** backend/main.py MAX_PROMPT_LENGTH. */
export const PROMPT_TEXT_MAX_LENGTH = 4000;

export interface NodeNumberField {
  label: string;
  min: number;
  max: number;
  integer: boolean;
  multipleOf?: number;
  /** The step a number input offers. */
  step: number;
}

export const NODE_NUMBER_FIELDS: Record<string, Record<string, NodeNumberField>> = {
  EmptyLatentImage: {
    width: { label: 'Width', min: 256, max: 2048, integer: true, multipleOf: 8, step: 8 },
    height: { label: 'Height', min: 256, max: 2048, integer: true, multipleOf: 8, step: 8 },
    batch_size: { label: 'Batch size', min: 1, max: 64, integer: true, step: 1 },
  },
  KSampler: {
    seed: { label: 'Seed', min: -1, max: SEED_MAX, integer: true, step: 1 },
    steps: { label: 'Steps', min: 1, max: 100, integer: true, step: 1 },
    cfg: { label: 'CFG', min: 1, max: 30, integer: false, step: 0.5 },
    denoise: { label: 'Denoise', min: 0, max: 1, integer: false, step: 0.05 },
  },
};

const FILENAME_PREFIX_PATTERN = /^[A-Za-z0-9_\-./]+$/;

export const FILENAME_PREFIX_RULE =
  'Filename prefix can use letters, numbers, hyphens, underscores, dots and slashes, and must stay inside the output folder.';

export function numberFieldFor(classType: string, input: string): NodeNumberField | null {
  return NODE_NUMBER_FIELDS[classType]?.[input] ?? null;
}

export function numberFieldMessage(field: NodeNumberField): string {
  if (field.multipleOf) {
    return `${field.label} must be a multiple of ${field.multipleOf} from ${field.min} to ${field.max}.`;
  }
  return field.integer
    ? `${field.label} must be a whole number from ${field.min} to ${field.max}.`
    : `${field.label} must be a number from ${field.min} to ${field.max}.`;
}

/**
 * The plain reason a node literal is refused, or null when it is fine (or the
 * input has no rule). Numbers must be real numbers, not numeric strings.
 */
export function validateNodeLiteral(classType: string, input: string, value: unknown): string | null {
  const field = numberFieldFor(classType, input);
  if (field) {
    const valid =
      typeof value === 'number' &&
      Number.isFinite(value) &&
      value >= field.min &&
      value <= field.max &&
      (!field.integer || Number.isInteger(value)) &&
      (!field.multipleOf || value % field.multipleOf === 0);
    return valid ? null : numberFieldMessage(field);
  }

  if (classType === 'CLIPTextEncode' && input === 'text') {
    if (typeof value !== 'string') return 'Prompt text must be text.';
    return value.length > PROMPT_TEXT_MAX_LENGTH
      ? `Prompt text must be at most ${PROMPT_TEXT_MAX_LENGTH} characters.`
      : null;
  }

  if (classType === 'SaveImage' && input === 'filename_prefix') {
    if (typeof value !== 'string' || value.trim() === '') return 'Filename prefix must not be empty.';
    const safe =
      FILENAME_PREFIX_PATTERN.test(value) &&
      !value.startsWith('/') &&
      !value.split('/').includes('..');
    return safe ? null : FILENAME_PREFIX_RULE;
  }

  return null;
}
