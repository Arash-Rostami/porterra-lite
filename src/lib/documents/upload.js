import { refusal } from './rules.js';

const startsWith = (buf, bytes, at = 0) => bytes.every((b, i) => buf[at + i] === b);

export function sniffMime(buf) {
  if (startsWith(buf, [0x89, 0x50, 0x4e, 0x47])) return 'image/png';
  if (startsWith(buf, [0xff, 0xd8, 0xff])) return 'image/jpeg';
  if (startsWith(buf, [0x47, 0x49, 0x46, 0x38])) return 'image/gif';
  if (startsWith(buf, [0x52, 0x49, 0x46, 0x46]) && startsWith(buf, [0x57, 0x45, 0x42, 0x50], 8)) return 'image/webp';
  if (startsWith(buf, [0x25, 0x50, 0x44, 0x46])) return 'application/pdf';
  return null;
}

const OOXML = {
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
};

export const DOC_MIMES = ['application/pdf', 'image/jpeg', 'image/png', ...Object.values(OOXML)];

export function sniffDoc(buf, name) {
  const known = sniffMime(buf);
  if (known) return known;
  const parts = String(name || '').split('.');
  const ext = parts.length > 1 ? parts.pop().toLowerCase() : '';
  return startsWith(buf, [0x50, 0x4b, 0x03, 0x04]) && Object.hasOwn(OOXML, ext) ? OOXML[ext] : null;
}

export const isPdf = (buf) => sniffMime(buf) === 'application/pdf' && buf.length > 4 && buf[4] === 0x2d;

export async function readForm(req, maxBytes) {
  const limit = maxBytes + 65536;
  const tooBig = () => refusal(`حجم فایل بیش از ${(maxBytes / 1048576).toLocaleString('en-US')} مگابایت است`);
  const length = Number(req.headers.get('content-length'));
  if (length > limit) throw tooBig();
  if (length) return req.formData();
  const reader = req.body && req.body.getReader();
  if (!reader) throw refusal('فایلی دریافت نشد');
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) {
      await reader.cancel();
      throw tooBig();
    }
    chunks.push(value);
  }
  return new Response(Buffer.concat(chunks), { headers: { 'content-type': req.headers.get('content-type') || '' } }).formData();
}
