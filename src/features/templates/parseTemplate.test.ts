import { describe, expect, it } from 'vitest';

import { parseTemplate, TemplateFileError } from './parseTemplate';

const template = {
  id: 'from-file',
  name: 'Poster',
  description: 'A tall poster.',
  category: 'art',
  thumbnail: '',
  settings: { width: 1080, height: 1920, model: 'flux-dev', steps: 25, cfgScale: 7.5, prompt: 'a poster', negativePrompt: '' },
};

describe('parseTemplate', () => {
  it('reads a template as it was exported', () => {
    expect(parseTemplate(template)).toEqual({ ...template, isCustom: true });
  });

  it.each([
    ['null', null],
    ['a list', [template]],
    ['no settings', { ...template, settings: undefined }],
    ['no name', { ...template, name: '  ' }],
    ['no size', { ...template, settings: { ...template.settings, width: 'wide' } }],
    ['another kind of file', { prompts: ['a', 'b'] }],
  ])('refuses %s', (_name, value) => {
    expect(() => parseTemplate(value)).toThrow(TemplateFileError);
  });

  it('fills in what an older or hand-written file leaves out, and keeps values in range', () => {
    const parsed = parseTemplate({
      name: 'Bare',
      category: 'unknown',
      settings: { width: 99999, height: 10, steps: 9000 },
    });
    expect(parsed).toMatchObject({
      name: 'Bare',
      description: '',
      category: 'art',
      settings: { width: 2048, height: 256, steps: 100, cfgScale: 7.5, prompt: '', negativePrompt: '' },
    });
    expect(parsed.id).toBeTruthy();
  });
});
