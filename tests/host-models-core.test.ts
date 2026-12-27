import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { Readable } from 'node:stream';
import { describe, expect, it, vi } from 'vitest';
import core from '../scripts/host-models-core.cjs';

const { planHosting, planLicences, hostFile, checkPublic } = core;
const sha = (data: string) => createHash('sha256').update(data).digest('hex');
const manifest = JSON.parse(readFileSync('backend/foundry/provision-manifest.json', 'utf8'));
const sources = JSON.parse(readFileSync('scripts/host-model-sources.json', 'utf8'));

describe('planHosting', () => {
  const plan = planHosting(manifest, sources);

  it('covers every hosted file, each with an https source that needs no sign-in', () => {
    const files = manifest.auto_set.flatMap((e: { mirror?: { files: unknown[] } }) => e.mirror?.files ?? []);
    expect(plan).toHaveLength(files.length);
    for (const file of plan) {
      expect(file.source).toMatch(/^https:\/\/(huggingface\.co|github\.com)\//);
      expect(file.source).not.toMatch(/black-forest-labs|stabilityai\/stable-diffusion-3\.5-(large|medium)\//);
      expect(file.sha256).toMatch(/^[0-9a-f]{64}$/);
    }
  });

  it('writes only under models/, at the address the app reads', () => {
    for (const file of plan) expect(file.key).toMatch(/^models\/[a-z0-9.-]+\/[^\\:]+$/);
    expect(plan.map((f) => f.url)).toContain(
      'https://models.vision-studio-x.com/models/flux-schnell/flux-schnell/vae/diffusion_pytorch_model.safetensors',
    );
  });

  it('refuses an address outside models/', () => {
    const bad = { auto_set: [{ id: 'x', source: { kind: 'url', url: 'https://github.com/a' },
      mirror: { base_url: 'https://models.vision-studio-x.com/win', files: [{ name: 'a', sha256: sha('a'), bytes: 1 }] } }] };
    expect(() => planHosting(bad, {})).toThrow(/models\//);
  });
});

describe('planLicences', () => {
  const texts = JSON.parse(readFileSync('backend/foundry/license-texts.json', 'utf8'));
  const licences = planLicences(manifest, texts);
  const hosted = manifest.auto_set.filter((e: { mirror?: unknown }) => e.mirror);

  it('puts a licence text and a notice beside every hosted model', () => {
    expect(licences.map((l) => l.id)).toEqual(hosted.map((e: { id: string }) => e.id));
    for (const licence of licences) {
      expect(existsSync(`backend/licenses/models/${licence.textFile}`), licence.textFile).toBe(true);
      expect(licence.licenceKey).toBe(`models/${licence.id}/LICENSE.txt`);
      expect(licence.noticeKey).toBe(`models/${licence.id}/NOTICE.txt`);
    }
  });

  it('says where a model came from, and carries the wording Stability AI requires', () => {
    const notice = (id: string) => licences.find((l) => l.id === id)?.notice ?? '';
    expect(notice('sdxl-base')).toContain('https://huggingface.co/stabilityai/stable-diffusion-xl-base-1.0');
    expect(notice('edit-u2net')).toContain('https://github.com/danielgatis/rembg');
    expect(notice('sd3.5-large')).toContain('This Stability AI Model is licensed under the Stability AI Community License');
    expect(notice('sd3.5-large')).toContain('Powered by Stability AI');
  });

  it('refuses to host a model whose licence text is missing', () => {
    expect(() => planLicences(manifest, { licenses: {}, model_texts: {} })).toThrow(/licence text/);
  });
});

describe('hostFile', () => {
  const file = { id: 'm', key: 'models/m/a.bin', url: 'https://x/models/m/a.bin', source: 'https://huggingface.co/a', sha256: sha('data'), bytes: 4 };
  const store = (existing: { bytes: number; sha256?: string } | null, stored = 'data') => ({
    head: vi.fn(async () => existing),
    read: vi.fn(async () => Readable.from([Buffer.from(stored)])),
    upload: vi.fn(async (_key: string, body: Readable) => { for await (const chunk of body) void chunk; }),
  });
  const fetchData = (data: string) => vi.fn(async () => Readable.from([Buffer.from(data)]));

  it('uploads a missing file with its hash', async () => {
    const target = store(null);
    expect(await hostFile(file, target, fetchData('data'))).toBe('uploaded');
    expect(target.upload).toHaveBeenCalledWith('models/m/a.bin', expect.anything(), file.sha256);
  });

  it('fails the upload when the bytes are not the pinned ones', async () => {
    await expect(hostFile(file, store(null), fetchData('evil'))).rejects.toThrow(/sha256/);
    await expect(hostFile(file, store(null), fetchData('dat'))).rejects.toThrow(/bytes/);
  });

  it('leaves a file that is already there alone', async () => {
    const target = store({ bytes: 4, sha256: file.sha256 });
    const source = fetchData('data');
    expect(await hostFile(file, target, source)).toBe('present');
    expect(target.upload).not.toHaveBeenCalled();
    expect(source).not.toHaveBeenCalled();
  });

  it('checks the content of an older upload that has no recorded hash', async () => {
    expect(await hostFile(file, store({ bytes: 4 }), fetchData('data'))).toBe('present');
    await expect(hostFile(file, store({ bytes: 4 }, 'evil'), fetchData('data'))).rejects.toThrow(/never overwritten/);
  });

  it('never overwrites a different file', async () => {
    const target = store({ bytes: 9, sha256: sha('other') });
    await expect(hostFile(file, target, fetchData('data'))).rejects.toThrow(/never overwritten/);
    expect(target.upload).not.toHaveBeenCalled();
  });
});

describe('checkPublic', () => {
  it('names every file the public address does not serve in full', async () => {
    const files = ['a', 'b', 'c'].map((n) => ({ url: `https://x/${n}`, bytes: 4 }));
    const head = async (url: string) => (url.endsWith('a') ? { status: 200, bytes: 4 } : url.endsWith('b') ? { status: 404, bytes: 9 } : { status: 200, bytes: 3 });
    expect(await checkPublic(files, head)).toEqual(['https://x/b (HTTP 404)', 'https://x/c (3 of 4 bytes)']);
  });
});
