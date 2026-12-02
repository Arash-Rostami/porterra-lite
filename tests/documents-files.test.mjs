import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const base = mkdtempSync(join(tmpdir(), 'docs-files-'));
process.env.DOCS_UPLOAD_DIR = base;
const { putFile, getFile, dropFile } = await import(pathToFileURL(root + 'src/lib/documents/files.js').href);

const { isPdf, sniffMime } = await import(pathToFileURL(root + 'src/lib/documents/upload.js').href);

describe('document file storage', () => {
  after(() => rmSync(base, { recursive: true, force: true }));

  test('writes, reads back and deletes a file', async () => {
    const buf = Buffer.from([1, 2, 3, 250]);
    await putFile('att-1-abc', buf);
    assert.ok(existsSync(join(base, 'documents', 'att-1-abc')));
    assert.deepEqual(await getFile('att-1-abc'), buf);
    await dropFile('att-1-abc');
    assert.equal(await getFile('att-1-abc'), null);
    await dropFile('att-1-abc');
  });

  test('a missing file reads as null, not an error', async () => {
    assert.equal(await getFile('nope'), null);
  });

  test('isPdf checks the magic bytes and sniffMime still detects a PNG', () => {
    assert.equal(isPdf(Buffer.from('%PDF-1.4 body')), true);
    assert.equal(isPdf(Buffer.from('<html></html>')), false);
    assert.equal(sniffMime(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d])), 'image/png');
    assert.equal(sniffMime(Buffer.from('<html>')), null);
  });

  test('ids that could escape the folder are refused', async () => {
    for (const bad of ['../x', 'a/b', '..', '.hidden', '', 'x'.repeat(65), 'a\\b']) {
      await assert.rejects(() => putFile(bad, Buffer.from('x')), /invalid file id/, bad);
    }
  });
});
