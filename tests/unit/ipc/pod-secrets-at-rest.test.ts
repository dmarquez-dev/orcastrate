/**
 * No secret's plaintext reaches the disk.
 *
 * The store is FILE-backed here, in a temporary directory this test creates
 * and removes, and the scan reads the database file's raw bytes after the
 * store is closed, together with any `-wal` or `-journal` file beside it. It
 * looks for each plaintext in UTF-8 and in UTF-16LE, the two encodings SQLite
 * can store text in.
 *
 * The control reads a plain override value from the same Pod in the same
 * files: a scan that found nothing because it read nothing would fail it.
 */

import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import type { Pod } from '../../../src/shared/contracts/events';
import { makeHarness, makeTestCipher } from './helpers';

/** Made-up values. None is a credential. */
const CREATE_SECRET = 'made-up-at-rest-secret-on-create-4d1e';
const UPDATE_SECRET = 'made-up-at-rest-secret-on-update-8b7c';
const CONTROL_VALUE = 'made-up-plain-override-value-2a9f';

function filesBeside(dbPath: string): string[] {
  return [dbPath, `${dbPath}-wal`, `${dbPath}-journal`].filter((path) => existsSync(path));
}

function occurs(files: string[], needle: Buffer): boolean {
  return files.some((path) => readFileSync(path).includes(needle));
}

describe('secrets at rest', () => {
  it('the database file holds neither secret in UTF-8 or UTF-16LE, while a plain override value is found', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'orcastrate-at-rest-'));
    const dbPath = join(dir, 'at-rest.db');
    try {
      const h = makeHarness({ cipher: makeTestCipher(), dbPath });
      try {
        const created = await h.invoke<Pod>('pod:create', {
          title: 'At Rest Pod',
          cwd: process.cwd(),
          permissionMode: 'default',
          envOverrides: { AT_REST_CONTROL: CONTROL_VALUE },
          secrets: { ANTHROPIC_AUTH_TOKEN: CREATE_SECRET },
        });
        if (!created.ok) throw new Error(`pod:create failed: ${created.error.message}`);
        expect(created.value.secretNames).toEqual(['ANTHROPIC_AUTH_TOKEN']);

        const updated = await h.invoke<Pod>('pod:update', {
          podId: created.value.id,
          secrets: { ANTHROPIC_API_KEY: UPDATE_SECRET },
        });
        if (!updated.ok) throw new Error(`pod:update failed: ${updated.error.message}`);
        expect(updated.value.secretNames).toEqual(['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN']);
      } finally {
        await h.dispose();
      }

      const files = filesBeside(dbPath);
      expect(files).toContain(dbPath);

      for (const secret of [CREATE_SECRET, UPDATE_SECRET]) {
        expect(occurs(files, Buffer.from(secret, 'utf8'))).toBe(false);
        expect(occurs(files, Buffer.from(secret, 'utf16le'))).toBe(false);
      }
      // Control: the same scan over the same files finds a value that IS
      // stored as plain text.
      expect(occurs(files, Buffer.from(CONTROL_VALUE, 'utf8'))).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
