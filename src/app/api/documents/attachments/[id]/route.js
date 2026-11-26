import { NextResponse } from 'next/server';
import { handle } from '@/lib/apiHandler.js';
import { requireUser, requireElevated } from '@/lib/auth.js';
import { parseOrThrow, Id } from '@/lib/models.js';
import { getAttachment, getAttachmentOwner, removeAttachment } from '@/lib/documents/queries.js';
import { canDecide, refusal } from '@/lib/documents/rules.js';

const CACHE = 'private, no-cache';

export const GET = handle(async (req, ctx) => {
  await requireUser('documents');
  const id = parseOrThrow(Id, (await ctx.params).id);
  const etag = `"${id}"`;
  if (req.headers.get('if-none-match') === etag) {
    if (!(await getAttachmentOwner(id))) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
    return new Response(null, { status: 304, headers: { ETag: etag, 'Cache-Control': CACHE } });
  }
  const row = await getAttachment(id);
  if (!row) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
  return new Response(row.data, {
    headers: {
      'Content-Type': row.mime,
      'Content-Length': String(row.size),
      'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(row.name).replace(/['()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase())}`,
      'Cache-Control': CACHE,
      ETag: etag,
      'X-Content-Type-Options': 'nosniff',
    },
  });
});

export const DELETE = handle(async (req, ctx) => {
  const user = await requireUser('documents');
  const id = parseOrThrow(Id, (await ctx.params).id);
  const owner = await getAttachmentOwner(id);
  if (owner?.owner === 'issuer') await requireElevated();
  else if (owner?.owner === 'payment' && !canDecide(user)) throw refusal('حذف فیش پرداخت فقط توسط مدیر ممکن است');
  else if (owner && !canDecide(user) && owner.createdBy !== user.id) throw refusal('حذف این فایل فقط توسط مدیر یا بارگذاری‌کننده ممکن است');
  await removeAttachment(id);
  return NextResponse.json({ ok: true });
});
