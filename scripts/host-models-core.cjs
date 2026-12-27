/**
 * Planning and transfer core for scripts/host-models.cjs: which files the Vision
 * Studio model server must hold, and how one file gets there. No R2 client and no
 * process access here, so tests/host-models-core.test.ts drives all of it.
 */
const { createHash } = require('node:crypto');
const { Readable } = require('node:stream');

const encodePath = (name) => name.split('/').map(encodeURIComponent).join('/');

/** The original address of every file an entry installs, in install order. */
function upstreamUrls(entry) {
  if (entry.source.kind === 'url') return [entry.source.url];
  return entry.source.snapshots.flatMap((snapshot) =>
    snapshot.files.map(
      (file) => `https://huggingface.co/${snapshot.repo_id}/resolve/${snapshot.revision}/${encodePath(file.path)}`,
    ),
  );
}

/** The object key an address on the model server maps to; only models/<id>/ is allowed. */
function keyPrefix(entry) {
  const prefix = new URL(entry.mirror.base_url).pathname.slice(1);
  if (prefix !== `models/${entry.id}`) {
    throw new Error(`${entry.id}: hosted files belong under models/${entry.id}/, not ${prefix}/`);
  }
  return prefix;
}

/**
 * Every hosted file with its source and destination. `sources` replaces the
 * original address where that one needs a sign-in; the sha256 is the same.
 */
function planHosting(manifest, sources) {
  return manifest.auto_set.filter((entry) => entry.mirror).flatMap((entry) => {
    const prefix = keyPrefix(entry);
    const upstream = upstreamUrls(entry);
    if (upstream.length !== entry.mirror.files.length) {
      throw new Error(`${entry.id}: ${entry.mirror.files.length} hosted files but ${upstream.length} sources`);
    }
    return entry.mirror.files.map((file, index) => ({
      id: entry.id,
      key: `${prefix}/${file.name}`,
      url: `${entry.mirror.base_url}/${encodePath(file.name)}`,
      source: sources[entry.id]?.[file.name] ?? upstream[index],
      sha256: file.sha256,
      bytes: file.bytes,
    }));
  });
}

/** The licence text and notice that go beside each hosted model. */
function planLicences(manifest, texts) {
  return manifest.auto_set.filter((entry) => entry.mirror).map((entry) => {
    const licence = texts.licenses[entry.license];
    const textFile = texts.model_texts[entry.id] ?? licence?.text;
    if (!textFile) throw new Error(`${entry.id}: no licence text for ${entry.license}`);
    const origin = entry.source.repo_id
      ? `https://huggingface.co/${entry.source.repo_id}`
      : entry.source.url;
    const lines = [
      entry.name,
      '',
      `Original publisher: ${origin}`,
      `Licence: ${licence.name} (full text in LICENSE.txt)`,
      'These are unmodified copies of the published files.',
      licence.notice,
      entry.attribution,
    ];
    const prefix = keyPrefix(entry);
    return {
      id: entry.id,
      textFile,
      licenceKey: `${prefix}/LICENSE.txt`,
      noticeKey: `${prefix}/NOTICE.txt`,
      notice: `${lines.filter((line) => line !== undefined && line !== null).join('\n')}\n`,
    };
  });
}

/** Passes chunks through and fails at the end unless they are the pinned bytes. */
async function* verified(body, file) {
  const hash = createHash('sha256');
  let bytes = 0;
  for await (const chunk of body) {
    hash.update(chunk);
    bytes += chunk.length;
    yield chunk;
  }
  if (bytes !== file.bytes) throw new Error(`${file.key}: got ${bytes} of ${file.bytes} bytes`);
  const digest = hash.digest('hex');
  if (digest !== file.sha256) throw new Error(`${file.key}: sha256 is ${digest}, expected ${file.sha256}`);
}

/**
 * Puts one file on the server. The hash is checked while streaming, before the
 * upload can complete, so wrong bytes never become an object. An object that is
 * already there is kept if it is the right one and never overwritten if not.
 */
async function hostFile(file, store, open) {
  const existing = await store.head(file.key);
  if (existing) {
    let same = existing.bytes === file.bytes && existing.sha256 === file.sha256;
    if (existing.bytes === file.bytes && !existing.sha256) {
      try {
        for await (const chunk of verified(await store.read(file.key), file)) void chunk;
        same = true;
      } catch (error) {
        if (!/sha256/.test(error.message)) throw error;
      }
    }
    if (!same) throw new Error(`${file.key} exists with different content; hosted files are never overwritten`);
    return 'present';
  }
  const body = Readable.from(verified(await open(file.source), file), { objectMode: false });
  await store.upload(file.key, body, file.sha256);
  return 'uploaded';
}

/** The files the public address does not serve in full. */
async function checkPublic(files, head) {
  const problems = [];
  for (const file of files) {
    const { status, bytes } = await head(file.url);
    if (status !== 200) problems.push(`${file.url} (HTTP ${status})`);
    else if (bytes !== file.bytes) problems.push(`${file.url} (${bytes} of ${file.bytes} bytes)`);
  }
  return problems;
}

module.exports = { planHosting, planLicences, hostFile, checkPublic };
