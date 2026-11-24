#!/usr/bin/env node
/**
 * Copy every object from one R2 bucket into another, across Cloudflare
 * accounts.
 *
 * Written for moving the site from Hassan's Cloudflare account into Ahmad's
 * (docs/MOVING-TO-AHMADS-ACCOUNT.md). R2 has no copy between accounts, so the
 * bytes have to come down from one and go up to the other. Nothing is deleted
 * from either side, ever.
 *
 * It is safe to run as many times as you like. An object already in the target
 * with the same size is skipped, so the second run only carries what was
 * uploaded since the first. That is the point: run it once days ahead, then
 * again just before the cutover to pick up anything Ahmad added meanwhile.
 *
 * Without --copy it only reports what it would do.
 *
 *   SOURCE_R2_ACCOUNT_ID=... SOURCE_R2_ACCESS_KEY_ID=... SOURCE_R2_SECRET_ACCESS_KEY=... \
 *   TARGET_R2_ACCOUNT_ID=... TARGET_R2_ACCESS_KEY_ID=... TARGET_R2_SECRET_ACCESS_KEY=... \
 *   node scripts/copy-r2-bucket.mjs [--copy]
 *
 * SOURCE_R2_BUCKET and TARGET_R2_BUCKET default to "ahmadassi".
 */

import { pathToFileURL } from 'node:url';

/** R2 wants every part but the last to be the same size. 16MB keeps a 4GB film to 256 parts. */
export const PART_BYTES = 16 * 1024 * 1024;

/** Objects at or under this go up in one request; larger ones in parts, each retried on its own. */
export const SINGLE_PUT_LIMIT = 32 * 1024 * 1024;

/**
 * Decide what to copy. Pure, so the tests can check it without a bucket.
 *
 * Same key and same size counts as already copied. An ETag comparison would be
 * stricter, but R2 gives a multipart upload a different ETag from a single PUT
 * of the same bytes, so it would recopy every large film on every run.
 *
 * `extra` is what the target has and the source does not. It is reported, not
 * touched: after the cutover that is exactly what new uploads look like.
 *
 * @typedef {{ key: string, size: number }} StoredObject
 * @param {StoredObject[]} source
 * @param {StoredObject[]} target
 * @returns {{ copy: StoredObject[], same: StoredObject[], extra: StoredObject[] }}
 */
export function planCopy(source, target) {
  /** @type {Map<string, number>} */
  const existing = new Map(target.map((object) => [object.key, object.size]));
  const sourceKeys = new Set(source.map((object) => object.key));
  const copy = [];
  const same = [];
  for (const object of source) {
    if (existing.get(object.key) === object.size) same.push(object);
    else copy.push(object);
  }
  const extra = target.filter((object) => !sourceKeys.has(object.key));
  return { copy, same, extra };
}

/** Byte ranges for a multipart copy, inclusive at both ends as HTTP Range wants them. */
export function partRanges(size, partBytes = PART_BYTES) {
  const ranges = [];
  for (let start = 0; start < size; start += partBytes) {
    ranges.push({ start, end: Math.min(start + partBytes, size) - 1 });
  }
  return ranges;
}

export function readSide(env, prefix) {
  const read = (name) => env[`${prefix}_R2_${name}`]?.trim() ?? '';
  const side = {
    accountId: read('ACCOUNT_ID'),
    accessKeyId: read('ACCESS_KEY_ID'),
    secretAccessKey: read('SECRET_ACCESS_KEY'),
    bucket: read('BUCKET') || 'ahmadassi',
  };
  const missing = ['ACCOUNT_ID', 'ACCESS_KEY_ID', 'SECRET_ACCESS_KEY']
    .filter((name) => !read(name))
    .map((name) => `${prefix}_R2_${name}`);
  return { side, missing };
}

/** The one mistake that would make this script pointless: copying a bucket onto itself. */
export function sameBucket(source, target) {
  return source.accountId === target.accountId && source.bucket === target.bucket;
}

function formatBytes(bytes) {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

const total = (objects) => objects.reduce((sum, object) => sum + object.size, 0);

async function main() {
  const {
    S3Client, ListObjectsV2Command, HeadObjectCommand, GetObjectCommand, PutObjectCommand,
    CreateMultipartUploadCommand, UploadPartCommand, CompleteMultipartUploadCommand, AbortMultipartUploadCommand,
  } = await import('@aws-sdk/client-s3');

  const args = process.argv.slice(2);
  if (args.some((arg) => arg !== '--copy')) throw new Error('The only option is --copy.');
  const doCopy = args.includes('--copy');

  const sourceRead = readSide(process.env, 'SOURCE');
  const targetRead = readSide(process.env, 'TARGET');
  const missing = [...sourceRead.missing, ...targetRead.missing];
  if (missing.length) throw new Error(`Set ${missing.join(', ')}. See docs/MOVING-TO-AHMADS-ACCOUNT.md.`);
  const source = sourceRead.side;
  const target = targetRead.side;
  if (sameBucket(source, target)) throw new Error('Source and target are the same bucket in the same account.');

  const clientFor = (side) => new S3Client({
    region: 'auto',
    endpoint: `https://${side.accountId}.r2.cloudflarestorage.com`,
    credentials: { accessKeyId: side.accessKeyId, secretAccessKey: side.secretAccessKey },
    requestChecksumCalculation: 'WHEN_REQUIRED',
  });
  const from = clientFor(source);
  const to = clientFor(target);

  async function list(client, bucket) {
    const objects = [];
    let ContinuationToken;
    do {
      const page = await client.send(new ListObjectsV2Command({ Bucket: bucket, ContinuationToken }));
      for (const item of page.Contents ?? []) objects.push({ key: item.Key, size: item.Size ?? 0 });
      ContinuationToken = page.IsTruncated ? page.NextContinuationToken : undefined;
    } while (ContinuationToken);
    return objects;
  }

  async function withRetries(label, work) {
    for (let attempt = 1; ; attempt += 1) {
      try {
        return await work();
      } catch (error) {
        if (attempt >= 4) throw error;
        console.log(`  ${label}: ${error.message}, retrying (${attempt}/3)`);
        await new Promise((done) => setTimeout(done, 1000 * attempt * attempt));
      }
    }
  }

  async function readRange(key, range) {
    const response = await from.send(new GetObjectCommand({
      Bucket: source.bucket, Key: key, Range: range ? `bytes=${range.start}-${range.end}` : undefined,
    }));
    return Buffer.from(await response.Body.transformToByteArray());
  }

  async function copyObject(object) {
    /* The headers the site set at upload time. Content-Type decides whether a
       browser plays a film or downloads it, so it must survive the move. */
    const head = await from.send(new HeadObjectCommand({ Bucket: source.bucket, Key: object.key }));
    const headers = {
      ContentType: head.ContentType,
      CacheControl: head.CacheControl,
      ContentDisposition: head.ContentDisposition,
      ContentEncoding: head.ContentEncoding,
      ContentLanguage: head.ContentLanguage,
      Metadata: head.Metadata,
    };

    if (object.size <= SINGLE_PUT_LIMIT) {
      await withRetries(object.key, async () => {
        const body = await readRange(object.key);
        await to.send(new PutObjectCommand({ Bucket: target.bucket, Key: object.key, Body: body, ...headers }));
      });
      return;
    }

    const { UploadId } = await to.send(new CreateMultipartUploadCommand({ Bucket: target.bucket, Key: object.key, ...headers }));
    try {
      const parts = [];
      const ranges = partRanges(object.size);
      for (const [index, range] of ranges.entries()) {
        const PartNumber = index + 1;
        const { ETag } = await withRetries(`${object.key} part ${PartNumber}`, async () => {
          const body = await readRange(object.key, range);
          return to.send(new UploadPartCommand({ Bucket: target.bucket, Key: object.key, UploadId, PartNumber, Body: body }));
        });
        parts.push({ PartNumber, ETag });
        process.stdout.write(`\r  ${object.key}: part ${PartNumber} of ${ranges.length}`);
      }
      process.stdout.write('\n');
      await to.send(new CompleteMultipartUploadCommand({
        Bucket: target.bucket, Key: object.key, UploadId, MultipartUpload: { Parts: parts },
      }));
    } catch (error) {
      await to.send(new AbortMultipartUploadCommand({ Bucket: target.bucket, Key: object.key, UploadId })).catch(() => {});
      throw error;
    }
  }

  console.log(`From ${source.bucket} in account ${source.accountId}`);
  console.log(`To   ${target.bucket} in account ${target.accountId}\n`);

  const plan = planCopy(await list(from, source.bucket), await list(to, target.bucket));
  console.log(`Already in the target: ${plan.same.length} objects, ${formatBytes(total(plan.same))}`);
  console.log(`To copy:               ${plan.copy.length} objects, ${formatBytes(total(plan.copy))}`);
  if (plan.extra.length) {
    console.log(`Only in the target:    ${plan.extra.length} objects (left alone)`);
  }

  if (!doCopy) {
    for (const object of plan.copy.slice(0, 20)) console.log(`  ${object.key}  ${formatBytes(object.size)}`);
    if (plan.copy.length > 20) console.log(`  ...and ${plan.copy.length - 20} more`);
    console.log('\nNothing copied. Run again with --copy to copy.');
    return;
  }

  for (const [index, object] of plan.copy.entries()) {
    console.log(`[${index + 1}/${plan.copy.length}] ${object.key}  ${formatBytes(object.size)}`);
    await copyObject(object);
  }

  /* Checked against a fresh listing, not against what the loop believes it
     did, so a part that silently went missing would show up here. */
  const after = planCopy(await list(from, source.bucket), await list(to, target.bucket));
  if (after.copy.length) {
    console.error(`\n${after.copy.length} objects still differ. Run again; it only retries those.`);
    process.exit(1);
  }
  console.log(`\nDone. All ${after.same.length} objects are in the target with matching sizes.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(`\n${error.message}`);
    process.exit(1);
  });
}
