import { NextResponse } from 'next/server';
import { handle } from '@/lib/apiHandler.js';
import { requireUser, isElevated } from '@/lib/auth.js';
import { parseOrThrow, AttachmentInput } from '@/lib/models.js';
import { saveAttachment, listAttachmentMeta } from '@/lib/documents/queries.js';
import { canDecide, isMultiKind, refusal, MAX_COPY_BYTES } from '@/lib/documents/rules.js';
import { DOC_MIMES, readForm, sniffDoc } from '@/lib/documents/upload.js';
import { OTHER_DOC_KINDS } from '@/lib/documents/docs.js';

const MAX_BYTES = 2 * 1024 * 1024;
const KINDS = {
  issuer: ['logo', 'stamp'],
  proforma: ['approved', ...OTHER_DOC_KINDS],
  payment: ['receipt'],
  bol: ['bol', 'ci', 'pl', ...OTHER_DOC_KINDS],
};
const IMAGE_ONLY = ['logo', 'stamp', 'receipt'];

export const POST = handle(async (req) => {
  const user = await requireUser('documents');
  const form = await readForm(req, MAX_COPY_BYTES);
  const meta = parseOrThrow(AttachmentInput, { owner: form.get('owner'), ownerId: form.get('ownerId'), kind: form.get('kind') });
  if (!(KINDS[meta.owner] || []).includes(meta.kind)) throw refusal('نوع فایل برای این مورد مجاز نیست');
  if (meta.owner === 'issuer' && !isElevated(user)) throw refusal('دسترسی شما برای این عملیات کافی نیست');
  const file = form.get('file');
  if (!file || typeof file === 'string') throw refusal('فایلی انتخاب نشده است');
  if (!file.size) throw refusal('فایل خالی است');
  const multi = isMultiKind(meta.kind);
  const max = multi ? MAX_COPY_BYTES : MAX_BYTES;
  if (file.size > max) throw refusal(`حجم فایل بیش از ${multi ? '۶' : '۲'} مگابایت است`);
  const name = String(file.name || 'file').slice(0, 255);
  const data = Buffer.from(await file.arrayBuffer());
  const mime = sniffDoc(data, name);
  if (multi ? !DOC_MIMES.includes(mime) : !mime || !(mime.startsWith('image/') || mime === 'application/pdf')) throw refusal(multi ? 'فقط PDF، JPG، PNG، DOCX یا XLSX مجاز است' : 'فقط تصویر (PNG، JPEG، WebP، GIF) یا PDF مجاز است');
  if (IMAGE_ONLY.includes(meta.kind) && !mime.startsWith('image/')) throw refusal('این فایل باید تصویر باشد');
  const attachment = {
    id: 'att-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8),
    ...meta,
    name,
    mime,
    size: data.length,
    data,
    createdBy: user.id,
    createdAt: Date.now(),
  };
  if (!(await saveAttachment(user, attachment, canDecide(user)))) throw refusal('مورد مربوط به فایل پیدا نشد');
  return NextResponse.json({ attachment: { id: attachment.id, ownerId: meta.ownerId, kind: meta.kind, name, mime, size: attachment.size, createdAt: attachment.createdAt } });
});

export const GET = handle(async (req) => {
  await requireUser('documents');
  const params = req.nextUrl.searchParams;
  const owner = parseOrThrow(AttachmentInput.shape.owner, params.get('owner'));
  const ownerIds = (params.get('ownerIds') || '').split(',').filter(Boolean).slice(0, 100);
  return NextResponse.json({ attachments: await listAttachmentMeta(owner, ownerIds) });
});
