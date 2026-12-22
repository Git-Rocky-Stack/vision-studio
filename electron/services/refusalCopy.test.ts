import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import { REFUSAL_COPY } from './refusalCopy';

/** The codes the backend may send, read from its registry (backend/utils/refusals.py). */
function backendRefusalCodes(): string[] {
  const source = readFileSync(resolve(__dirname, '../../backend/utils/refusals.py'), 'utf8');
  const block = /REFUSAL_CODES[^=]*=\s*frozenset\(\{([\s\S]*?)\}\)/.exec(source);
  if (!block) {
    throw new Error('REFUSAL_CODES frozenset not found in backend/utils/refusals.py');
  }
  return [...block[1].matchAll(/"([^"]+)"/g)].map((match) => match[1]).sort();
}

describe('refusal copy', () => {
  it('has copy for exactly the codes the backend registry lists', () => {
    expect([...REFUSAL_COPY.keys()].sort()).toEqual(backendRefusalCodes());
  });

  it('words every refusal as one or more full sentences', () => {
    for (const [code, copy] of REFUSAL_COPY) {
      expect(copy, code).toMatch(/^[A-Z][^]*\.$/);
      expect(copy, code).not.toMatch(/\s{2}|[<>]|->/);
    }
  });
});
