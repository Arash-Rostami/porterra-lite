import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';

const SAFE_ID = /^[A-Za-z0-9._-]{1,64}$/;

const dir = () => path.resolve(process.env.DOCS_UPLOAD_DIR || 'uploads', 'documents');

function target(id) {
  if (!SAFE_ID.test(id) || id.startsWith('.')) throw new Error('invalid file id');
  return path.join(dir(), id);
}

export async function putFile(id, buf) {
  const file = target(id);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, buf);
}

export async function getFile(id) {
  if (!SAFE_ID.test(id) || id.startsWith('.')) return null;
  try {
    return await readFile(target(id));
  } catch (err) {
    if (err && err.code === 'ENOENT') return null;
    throw err;
  }
}

export async function dropFile(id) {
  try {
    await unlink(target(id));
  } catch (err) {
    if (!err || err.code !== 'ENOENT') console.error('documents: could not delete file', id, err && err.message);
  }
}
