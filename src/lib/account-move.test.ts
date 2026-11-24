import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import {
  PART_BYTES,
  partRanges,
  planCopy,
  readSide,
  sameBucket,
} from '../../scripts/copy-r2-bucket.mjs';
import {
  FORMER_ACCOUNT_ID,
  accountsFromWhoami,
  chooseAccount,
  fillIds,
} from '../../scripts/provision.mjs';

/**
 * The tools for moving the site from Hassan's Cloudflare account into Ahmad's
 * (docs/MOVING-TO-AHMADS-ACCOUNT.md). Each is run once, against real accounts,
 * so a mistake would show up as a missing film or a Worker in the wrong
 * account, not as a failing build. These pin the logic that decides that.
 */

const NEW_ACCOUNT = 'a'.repeat(32);
const ids = {
  kvId: '1'.repeat(32),
  tagKvId: '2'.repeat(32),
  hyperdriveId: '3'.repeat(32),
  accountId: NEW_ACCOUNT,
};

describe('copying the bucket', () => {
  it('copies what is missing or a different size, and skips what is already there', () => {
    const plan = planCopy(
      [
        { key: 'media/a.jpg', size: 10 },
        { key: 'media/b.mp4', size: 500 },
        { key: 'media/c.png', size: 7 },
      ],
      [
        { key: 'media/a.jpg', size: 10 },
        { key: 'media/b.mp4', size: 120 },
        { key: 'media/new-upload.jpg', size: 3 },
      ],
    );

    expect(plan.same.map((object) => object.key)).toEqual(['media/a.jpg']);
    expect(plan.copy.map((object) => object.key)).toEqual(['media/b.mp4', 'media/c.png']);
    /* Reported and never deleted: after the cutover, new uploads look exactly like this. */
    expect(plan.extra.map((object) => object.key)).toEqual(['media/new-upload.jpg']);
  });

  it('has nothing left to copy once the target matches', () => {
    const objects = [{ key: 'media/a.jpg', size: 10 }];
    expect(planCopy(objects, objects).copy).toEqual([]);
  });

  it('splits a large film into equal parts with a shorter last one, covering every byte once', () => {
    const size = PART_BYTES * 2 + 5;
    const ranges = partRanges(size);

    expect(ranges).toEqual([
      { start: 0, end: PART_BYTES - 1 },
      { start: PART_BYTES, end: PART_BYTES * 2 - 1 },
      { start: PART_BYTES * 2, end: size - 1 },
    ]);
  });

  it('gives an exact multiple of the part size no empty trailing part', () => {
    expect(partRanges(PART_BYTES * 3)).toHaveLength(3);
  });

  it('names every missing credential, and defaults the bucket to ahmadassi', () => {
    const { side, missing } = readSide({ SOURCE_R2_ACCOUNT_ID: 'abc' }, 'SOURCE');

    expect(side.bucket).toBe('ahmadassi');
    expect(missing).toEqual(['SOURCE_R2_ACCESS_KEY_ID', 'SOURCE_R2_SECRET_ACCESS_KEY']);
  });

  it('refuses to copy a bucket onto itself', () => {
    const side = { accountId: 'x', bucket: 'ahmadassi' };
    expect(sameBucket(side, { ...side })).toBe(true);
    expect(sameBucket(side, { ...side, accountId: 'y' })).toBe(false);
  });
});

describe('provisioning into a new account', () => {
  const whoami = `
┌───────────────────────────────────┬──────────────────────────────────┐
│ Account Name                      │ Account ID                       │
├───────────────────────────────────┼──────────────────────────────────┤
│ Hassan.tfaili@gmail.com's Account │ ${FORMER_ACCOUNT_ID} │
├───────────────────────────────────┼──────────────────────────────────┤
│ Ahmad Assi                        │ ${NEW_ACCOUNT} │
└───────────────────────────────────┴──────────────────────────────────┘`;

  it('reads every account id out of wrangler whoami', () => {
    expect(accountsFromWhoami(whoami)).toEqual([FORMER_ACCOUNT_ID, NEW_ACCOUNT]);
  });

  it('will not guess between two accounts', () => {
    expect(chooseAccount([FORMER_ACCOUNT_ID, NEW_ACCOUNT], undefined).error).toMatch(/CLOUDFLARE_ACCOUNT_ID/);
    expect(chooseAccount([FORMER_ACCOUNT_ID, NEW_ACCOUNT], NEW_ACCOUNT)).toEqual({ accountId: NEW_ACCOUNT });
    expect(chooseAccount([NEW_ACCOUNT], undefined)).toEqual({ accountId: NEW_ACCOUNT });
  });

  it('refuses an account this login cannot see', () => {
    expect(chooseAccount([FORMER_ACCOUNT_ID], NEW_ACCOUNT).error).toMatch(/cannot see/);
  });

  it('replaces the live ids in the real wrangler.jsonc and pins the account', () => {
    const config = readFileSync(join(process.cwd(), 'wrangler.jsonc'), 'utf8');
    const next = fillIds(config, ids);

    expect(next).toContain(`"binding": "NEXT_INC_CACHE_KV", "id": "${ids.kvId}"`);
    expect(next).toContain(`"binding": "NEXT_TAG_CACHE_KV", "id": "${ids.tagKvId}"`);
    expect(next).toContain(`"binding": "HYPERDRIVE", "id": "${ids.hyperdriveId}"`);
    expect(next).toContain(`"account_id": "${NEW_ACCOUNT}"`);
    /* Comments and everything else in the file survive untouched. */
    expect(next.split('\n').length).toBe(config.split('\n').length + 1);
  });

  it('fills placeholders the same way on a fresh checkout', () => {
    const fresh = [
      '{',
      '  "name": "ahmadassi",',
      '  "kv_namespaces": [',
      '    { "binding": "NEXT_INC_CACHE_KV", "id": "PLACEHOLDER_KV_ID" },',
      '    { "binding": "NEXT_TAG_CACHE_KV", "id": "PLACEHOLDER_TAG_KV_ID" }',
      '  ],',
      '  "hyperdrive": [{ "binding": "HYPERDRIVE", "id": "PLACEHOLDER_HYPERDRIVE_ID" }]',
      '}',
    ].join('\n');

    const next = fillIds(fresh, { ...ids, accountId: undefined });
    expect(next).not.toContain('PLACEHOLDER');
    expect(next).not.toContain('account_id');
  });

  it('updates an account_id that is already there instead of adding a second', () => {
    const config = fillIds(readFileSync(join(process.cwd(), 'wrangler.jsonc'), 'utf8'), ids);
    const again = fillIds(config, { ...ids, accountId: 'b'.repeat(32) });

    expect(again.match(/"account_id"/g)).toHaveLength(1);
    expect(again).toContain(`"account_id": "${'b'.repeat(32)}"`);
  });
});
