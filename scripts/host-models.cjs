#!/usr/bin/env node
/**
 * Put every model the app may redistribute on the Vision Studio model server
 * (Cloudflare R2), so users download from there and need no account anywhere.
 *
 * Usage:
 *   node scripts/host-models.cjs --list              model ids as JSON
 *   node scripts/host-models.cjs --dry-run           the plan, nothing uploaded
 *   node scripts/host-models.cjs [--model <id>]      upload what is missing
 *   node scripts/host-models.cjs --verify            check the public addresses
 *
 * The file list and hashes come from backend/foundry/provision-manifest.json.
 * Files stream from their source to R2 without touching the disk, and are
 * hashed on the way: wrong bytes never become an object. It only adds objects
 * under models/<id>/; one that exists is kept and never overwritten.
 *
 * Uploading needs R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY and
 * R2_BUCKET. The "Host models" workflow has them. See docs/R2-DELIVERY.md.
 */
const fs = require('node:fs');
const path = require('node:path');
const { Readable } = require('node:stream');
const { setTimeout: sleep } = require('node:timers/promises');
const { planHosting, planLicences, hostFile, checkPublic } = require('./host-models-core.cjs');

const ROOT = path.join(__dirname, '..');
const ATTEMPTS = 4;
const PART_BYTES = 64 * 1024 * 1024;

const readJson = (...parts) => JSON.parse(fs.readFileSync(path.join(ROOT, ...parts), 'utf8'));
const gigabytes = (bytes) => `${(bytes / 1e9).toFixed(2)} GB`;

function parseArgs(argv) {
  const args = { model: null, list: false, dryRun: false, verify: false };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--list') args.list = true;
    else if (argv[i] === '--dry-run') args.dryRun = true;
    else if (argv[i] === '--verify') args.verify = true;
    else if (argv[i] === '--model' && argv[i + 1]) args.model = argv[++i];
    else throw new Error(`Unknown argument: ${argv[i]}`);
  }
  return args;
}

async function retry(label, action) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await action();
    } catch (error) {
      if (attempt === ATTEMPTS || /never overwritten/.test(error.message)) throw error;
      console.warn(`  ${label}: ${error.message}; attempt ${attempt + 1} of ${ATTEMPTS}`);
      await sleep(attempt * 15_000);
    }
  }
}

async function openSource(url) {
  const response = await fetch(url);
  if (!response.ok || !response.body) throw new Error(`HTTP ${response.status} for ${url}`);
  return Readable.fromWeb(response.body);
}

function r2Store() {
  const names = ['R2_ACCOUNT_ID', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_BUCKET'];
  const missing = names.filter((name) => !(process.env[name] || '').trim());
  if (missing.length) throw new Error(`Missing environment variables: ${missing.join(', ')}`);
  const { S3Client, HeadObjectCommand, GetObjectCommand } = require('@aws-sdk/client-s3');
  const { Upload } = require('@aws-sdk/lib-storage');
  const Bucket = process.env.R2_BUCKET;
  const client = new S3Client({
    region: 'auto',
    endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId: process.env.R2_ACCESS_KEY_ID,
      secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
    },
  });
  return {
    async head(key) {
      try {
        const object = await client.send(new HeadObjectCommand({ Bucket, Key: key }));
        return { bytes: object.ContentLength, sha256: object.Metadata?.sha256 };
      } catch (error) {
        if (error.$metadata?.httpStatusCode === 404) return null;
        throw error;
      }
    },
    async read(key) {
      return (await client.send(new GetObjectCommand({ Bucket, Key: key }))).Body;
    },
    async upload(key, body, sha256, contentType = 'application/octet-stream') {
      await new Upload({
        client,
        partSize: PART_BYTES,
        params: {
          Bucket, Key: key, Body: body, ContentType: contentType, ...(sha256 && { Metadata: { sha256 } }),
        },
      }).done();
    },
  };
}

async function publicHead(url) {
  const response = await retry(url, () => fetch(url, { method: 'HEAD' }));
  return { status: response.status, bytes: Number(response.headers.get('content-length')) };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const manifest = readJson('backend', 'foundry', 'provision-manifest.json');
  const chosen = (item) => !args.model || item.id === args.model;
  const files = planHosting(manifest, readJson('scripts', 'host-model-sources.json')).filter(chosen);
  const licences = planLicences(manifest, readJson('backend', 'foundry', 'license-texts.json')).filter(chosen);
  if (!files.length) throw new Error(`No hosted model named ${args.model}`);
  if (args.list) {
    console.log(JSON.stringify(licences.map((licence) => licence.id)));
    return;
  }

  console.log(`${licences.length} models, ${files.length} files, ${gigabytes(files.reduce((sum, f) => sum + f.bytes, 0))}`);
  if (args.dryRun) {
    for (const file of files) console.log(`  ${file.key}  ${gigabytes(file.bytes)}  from ${file.source}`);
    return;
  }

  if (!args.verify) {
    const store = r2Store();
    // Licence first: a model is never on the server without its terms.
    for (const licence of licences) {
      const text = fs.readFileSync(path.join(ROOT, 'backend', 'licenses', 'models', licence.textFile));
      await store.upload(licence.licenceKey, text, null, 'text/plain; charset=utf-8');
      await store.upload(licence.noticeKey, Buffer.from(licence.notice), null, 'text/plain; charset=utf-8');
    }
    for (const file of files) {
      const started = Date.now();
      const result = await retry(file.key, () => hostFile(file, store, openSource));
      console.log(`  ${result}  ${file.key}  ${gigabytes(file.bytes)}  ${((Date.now() - started) / 1000).toFixed(0)}s`);
    }
  }

  const problems = await checkPublic(files, publicHead);
  if (problems.length) throw new Error(`Not served in full:\n  ${problems.join('\n  ')}`);
  console.log('Every file is served in full at its public address.');
}

main().catch((error) => {
  console.error(`Host models failed: ${error.message}`);
  process.exit(1);
});
