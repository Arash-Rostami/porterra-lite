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

const { isPdf, sniffMime, sniffDoc } = await import(pathToFileURL(root + 'src/lib/documents/upload.js').href);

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

  test('sniffDoc accepts OOXML only by zip magic plus extension and keeps the image/pdf sniffing', () => {
    const zip = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]);
    const docx = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    const xlsx = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    assert.equal(sniffDoc(zip, 'a.docx'), docx);
    assert.equal(sniffDoc(zip, 'B.XLSX'), xlsx);
    assert.equal(sniffDoc(zip, 'a.zip'), null);
    assert.equal(sniffDoc(zip, 'noext'), null);
    assert.equal(sniffDoc(Buffer.from('<html>'), 'a.docx'), null);
    assert.equal(sniffDoc(Buffer.from('%PDF-1.4 x'), 'a.pdf'), 'application/pdf');
    assert.equal(sniffDoc(Buffer.from([0xff, 0xd8, 0xff, 0xe0]), 'a.jpg'), 'image/jpeg');
    assert.equal(sniffDoc(Buffer.from([0x89, 0x50, 0x4e, 0x47]), 'a.docx'), 'image/png');
    assert.equal(sniffDoc(Buffer.alloc(0), 'a.docx'), null);
    assert.equal(sniffDoc(Buffer.from([0x50, 0x4b, 0x03, 0x04]), 'docx'), null);
  });

  test('ids that could escape the folder are refused', async () => {
    for (const bad of ['../x', 'a/b', '..', '.hidden', '', 'x'.repeat(65), 'a\\b']) {
      await assert.rejects(() => putFile(bad, Buffer.from('x')), /invalid file id/, bad);
    }
  });
});
