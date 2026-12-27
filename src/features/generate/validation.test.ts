import { describe, expect, it } from 'vitest';

import { clearResolvedGenerationError, SVD_REFERENCE_ERROR, videoModelUsesInputImage } from './validation';

describe('clearResolvedGenerationError', () => {
  it('clears the SVD reference-image error once a reference image is attached', () => {
    const nextError = clearResolvedGenerationError(SVD_REFERENCE_ERROR, {
      generationType: 'video',
      videoModel: 'svd',
      referenceImage: 'data:image/png;base64,abc',
    });

    expect(nextError).toBe('');
  });

  it('keeps unrelated errors untouched', () => {
    const nextError = clearResolvedGenerationError('Backend exploded', {
      generationType: 'video',
      videoModel: 'svd',
      referenceImage: 'data:image/png;base64,abc',
    });

    expect(nextError).toBe('Backend exploded');
  });
});

describe('videoModelUsesInputImage', () => {
  const models = [
    { id: 'my-video', base_architecture: 'ltx' },
    { id: 'my-svd', base_architecture: 'svd' },
  ];

  it('goes by the family of the installed model, not by its id', () => {
    expect(videoModelUsesInputImage('my-video', models)).toBe(false);
    expect(videoModelUsesInputImage('my-svd', models)).toBe(true);
  });

  it('falls back to the id when the model is not in the library', () => {
    expect(videoModelUsesInputImage('animatediff-v15', [])).toBe(false);
    expect(videoModelUsesInputImage('svd', [])).toBe(true);
  });
});
