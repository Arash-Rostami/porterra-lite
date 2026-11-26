import { NextResponse } from 'next/server';
import { handle } from '@/lib/apiHandler.js';
import { requireUser, isElevated } from '@/lib/auth.js';
import { parseOrThrow, AttachmentInput } from '@/lib/models.js';
import { saveAttachment, listAttachmentMeta } from '@/lib/documents/queries.js';
import { canDecide, refusal } from '@/lib/documents/rules.js';

const MAX_BYTES = 2 * 1024 * 1024;
const KINDS = { issuer: ['logo', 'stamp'], proforma: ['approved'], payment: ['receipt'], bol: ['bol'] };
const IMAGE_ONLY = ['logo', 'stamp', 'receipt'];

const startsWith = (buf, bytes, at = 0) => bytes.every((b, i) => buf[at + i] === b);

function sniffMime(buf) {
  if (startsWith(buf, [0x89, 0x50, 0x4e, 0x47])) return 'image/png';
  if (startsWith(buf, [0xff, 0xd8, 0xff])) return 'image/jpeg';
  if (startsWith(buf, [0x47, 0x49, 0x46, 0x38])) return 'image/gif';
  if (startsWith(buf, [0x52, 0x49, 0x46, 0x46]) && startsWith(buf, [0x57, 0x45, 0x42, 0x50], 8)) return 'image/webp';
  if (startsWith(buf, [0x25, 0x50, 0x44, 0x46])) return 'application/pdf';
  return null;
}

const BODY_LIMIT = MAX_BYTES + 65536;

async function readForm(req) {
  const length = Number(req.headers.get('content-length'));
  if (length > BODY_LIMIT) throw refusal('حجم فایل بیش از ۲ مگابایت است');
  if (length) return req.formData();
  const reader = req.body && req.body.getReader();
  if (!reader) throw refusal('فایلی دریافت نشد');
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > BODY_LIMIT) {
      await reader.cancel();
      throw refusal('حجم فایل بیش از ۲ مگابایت است');
    }
    chunks.push(value);
  }
  return new Response(Buffer.concat(chunks), { headers: { 'content-type': req.headers.get('content-type') || '' } }).formData();
}

export const POST = handle(async (req) => {
  const user = await requireUser('documents');
  const form = await readForm(req);
  const meta = parseOrThrow(AttachmentInput, { owner: form.get('owner'), ownerId: form.get('ownerId'), kind: form.get('kind') });
  if (!(KINDS[meta.owner] || []).includes(meta.kind)) throw refusal('نوع فایل برای این مورد مجاز نیست');
  if (meta.owner === 'issuer' && !isElevated(user)) throw refusal('دسترسی شما برای این عملیات کافی نیست');
  const file = form.get('file');
  if (!file || typeof file === 'string') throw refusal('فایلی انتخاب نشده است');
  if (!file.size) throw refusal('فایل خالی است');
  if (file.size > MAX_BYTES) throw refusal('حجم فایل بیش از ۲ مگابایت است');
  const data = Buffer.from(await file.arrayBuffer());
  const mime = sniffMime(data);
  if (!mime) throw refusal('فقط تصویر (PNG، JPEG، WebP، GIF) یا PDF مجاز است');
  if (IMAGE_ONLY.includes(meta.kind) && !mime.startsWith('image/')) throw refusal('این فایل باید تصویر باشد');
  const attachment = {
    id: 'att-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8),
    ...meta,
    name: String(file.name || 'file').slice(0, 255),
    mime,
    size: data.length,
    data,
    createdBy: user.id,
    createdAt: Date.now(),
  };
  if (!(await saveAttachment(attachment, canDecide(user)))) throw refusal('مورد مربوط به فایل پیدا نشد');
  return NextResponse.json({ attachment: { id: attachment.id, ownerId: meta.ownerId, kind: meta.kind, name: attachment.name, mime, size: attachment.size, createdAt: attachment.createdAt } });
});

export const GET = handle(async (req) => {
  await requireUser('documents');
  const params = req.nextUrl.searchParams;
  const owner = parseOrThrow(AttachmentInput.shape.owner, params.get('owner'));
  const ownerIds = (params.get('ownerIds') || '').split(',').filter(Boolean).slice(0, 100);
  return NextResponse.json({ attachments: await listAttachmentMeta(owner, ownerIds) });
});
