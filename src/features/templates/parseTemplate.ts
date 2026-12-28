import type { ProjectTemplate } from '@/types/template';

/** The file is not a Vision Studio template. */
export class TemplateFileError extends Error {}

const CATEGORIES: readonly ProjectTemplate['category'][] = ['social', 'youtube', 'marketing', 'art'];

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const text = (value: unknown) => (typeof value === 'string' ? value : '');

function numberIn(value: unknown, min: number, max: number): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  return Math.min(max, Math.max(min, value));
}

/**
 * A template from a file or from storage. The panel reads every setting, so
 * one with parts missing broke the whole Templates tab: a file that is not a
 * template is refused, and settings it leaves out get their usual value.
 */
export function parseTemplate(value: unknown): ProjectTemplate {
  const settings = isRecord(value) && isRecord(value.settings) ? value.settings : null;
  const width = numberIn(settings?.width, 256, 2048);
  const height = numberIn(settings?.height, 256, 2048);
  const name = isRecord(value) ? text(value.name).trim() : '';
  if (!isRecord(value) || !settings || !name || width === null || height === null) {
    throw new TemplateFileError('It is not a Vision Studio template.');
  }
  return {
    id: text(value.id) || crypto.randomUUID(),
    name,
    description: text(value.description),
    category: CATEGORIES.find((category) => category === value.category) ?? 'art',
    thumbnail: text(value.thumbnail),
    settings: {
      width: Math.round(width),
      height: Math.round(height),
      model: text(settings.model) || 'flux-dev',
      steps: Math.round(numberIn(settings.steps, 1, 100) ?? 25),
      cfgScale: numberIn(settings.cfgScale, 1, 30) ?? 7.5,
      prompt: text(settings.prompt),
      negativePrompt: text(settings.negativePrompt),
    },
    isCustom: true,
  };
}

/** Stored templates that can be shown; one an older build let in broken is dropped. */
export function readStoredTemplates(stored: unknown[]): ProjectTemplate[] {
  return stored.flatMap((value) => {
    try {
      return [parseTemplate(value)];
    } catch {
      return [];
    }
  });
}
