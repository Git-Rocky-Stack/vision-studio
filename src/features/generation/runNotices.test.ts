import { describe, expect, it } from 'vitest';

import { collectRunNotices } from './runNotices';

const models = [{ id: 'lora-a', name: 'Film Grain' }];

describe('collectRunNotices', () => {
  it('lists the guided notices first, then each LoRA with its reason', () => {
    const result = {
      guided: { notices: ['Depth was skipped.', 7] },
      loras: {
        applied: [],
        skipped: [
          { id: 'lora-a', reason: 'not installed' },
          { id: 'lora-b', reason: 'load failed: ValueError' },
        ],
      },
    };

    expect(collectRunNotices(result, models)).toEqual([
      'Depth was skipped.',
      'The LoRA Film Grain was left out of this run: it is not installed.',
      'The LoRA lora-b was left out of this run: it could not be loaded on this model. Check that it was made for the same model family.',
    ]);
  });

  it('says nothing when nothing was left out, or the report is missing or malformed', () => {
    expect(collectRunNotices({ loras: { applied: [{ id: 'lora-a' }], skipped: [] } }, models)).toEqual([]);
    expect(collectRunNotices(undefined, models)).toEqual([]);
    expect(collectRunNotices({ guided: 'x', loras: { skipped: [null, { reason: 'not installed' }] } }, models)).toEqual([]);
  });
});
