import { NextResponse } from 'next/server';
import { handle } from '@/lib/apiHandler.js';
import { requireElevated } from '@/lib/auth.js';
import { parseOrThrow, IssuerUpdate, Id } from '@/lib/models.js';
import { updateIssuer, deleteIssuer, getIssuerById } from '@/lib/documents/queries.js';
import { refusal } from '@/lib/documents/rules.js';

export const PATCH = handle(async (req, ctx) => {
  await requireElevated();
  const id = parseOrThrow(Id, (await ctx.params).id);
  const body = await req.json();
  const patch = parseOrThrow(IssuerUpdate, body.patch);
  try {
    await updateIssuer(id, patch);
  } catch (err) {
    if (err && err.code === 'ER_DUP_ENTRY') throw refusal('این صادرکننده قبلاً ثبت شده');
    throw err;
  }
  const issuer = await getIssuerById(id);
  if (!issuer) throw refusal('صادرکننده پیدا نشد');
  return NextResponse.json({ issuer });
});

export const DELETE = handle(async (req, ctx) => {
  await requireElevated();
  const id = parseOrThrow(Id, (await ctx.params).id);
  try {
    await deleteIssuer(id);
  } catch (err) {
    if (err && err.code === 'ER_ROW_IS_REFERENCED_2') throw refusal('این صادرکننده در پیش‌فاکتورها استفاده شده؛ به‌جای حذف، غیرفعالش کنید');
    throw err;
  }
  return NextResponse.json({ ok: true });
});
