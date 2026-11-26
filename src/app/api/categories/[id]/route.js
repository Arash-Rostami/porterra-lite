import { NextResponse } from 'next/server';
import { handle } from '@/lib/apiHandler.js';
import { requireElevated } from '@/lib/auth.js';
import { tryOp } from '@/lib/serverOps.js';
import { parseOrThrow, CategoryUpdate, Id } from '@/lib/models.js';
import { DOCS_CATEGORY_ID } from '@/lib/queries.js';

function assertNotReserved(id) {
  if (id === DOCS_CATEGORY_ID) {
    const err = new Error('این دسته‌بندی رزرو شده است');
    err.code = 'VALIDATION';
    throw err;
  }
}

function dupToValidation(err) {
  if (err && err.code === 'ER_DUP_ENTRY') {
    const dup = new Error('این دسته‌بندی قبلاً ثبت شده');
    dup.code = 'VALIDATION';
    throw dup;
  }
  throw err;
}

export const PATCH = handle(async (req, ctx) => {
  await requireElevated();
  const { id: rawId } = await ctx.params;
  const id = parseOrThrow(Id, rawId);
  assertNotReserved(id);
  const body = await req.json();
  const patch = parseOrThrow(CategoryUpdate, body.patch);
  try {
    await tryOp('updateCategory', { id, patch });
  } catch (err) {
    dupToValidation(err);
  }
  return NextResponse.json({ ok: true });
});

export const DELETE = handle(async (req, ctx) => {
  await requireElevated();
  const { id: rawId } = await ctx.params;
  const id = parseOrThrow(Id, rawId);
  assertNotReserved(id);
  try {
    await tryOp('deleteCategory', { id });
  } catch (err) {
    if (err && (err.code === 'ER_ROW_IS_REFERENCED_2' || err.code === 'ER_ROW_IS_REFERENCED')) {
      const ref = new Error('این دسته‌بندی توسط محصول یا سرنخ در استفاده است و قابل حذف نیست');
      ref.code = 'VALIDATION';
      throw ref;
    }
    throw err;
  }
  return NextResponse.json({ ok: true });
});