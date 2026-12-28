import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/** Uploading installers and the update feed, by script or by its npm alias. */
const PUBLISH = /^\s*run: (?:node scripts\/publish-r2\.cjs|npm run release:publish:r2)\b/m;
const WORKFLOWS = resolve(__dirname, '..', '.github/workflows');

/**
 * Every release workflow checks the hosted models before it publishes.
 *
 * The app downloads its setup models from our server first
 * (docs/R2-DELIVERY.md). Each platform publishes from its own workflow run, so
 * a check in one of them does not stop the other: the Windows release could
 * fail on a missing model file while macOS and Linux users were already being
 * offered the same version.
 */
describe('hosted models are checked before a release is published', () => {
  const publishing = readdirSync(WORKFLOWS)
    .filter((file) => /\.ya?ml$/.test(file))
    .map((file) => ({ file, text: readFileSync(resolve(WORKFLOWS, file), 'utf8') }))
    .filter(({ text }) => PUBLISH.test(text));

  it('finds the workflows that publish installers', () => {
    expect(publishing.map(({ file }) => file).sort()).toEqual([
      'release-mac-linux.yml',
      'release.yml',
    ]);
  });

  it.each(publishing)('$file verifies them first', ({ text }) => {
    const verify = text.search(/^\s*run: node scripts\/host-models\.cjs --verify\s*$/m);
    const publish = text.search(PUBLISH);
    expect(verify, 'no host-models.cjs --verify step').toBeGreaterThan(-1);
    expect(verify, 'the check runs after the release is published').toBeLessThan(publish);
  });
});
