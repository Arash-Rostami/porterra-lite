import { NextResponse } from 'next/server';
import { handle } from '@/lib/apiHandler.js';
import { requireUser } from '@/lib/auth.js';
import { tryOp } from '@/lib/serverOps.js';
import { parseOrThrow, CategoryCreate } from '@/lib/models.js';

export const POST = handle(async (req) => {
  await requireUser();
  const body = await req.json();
  const category = parseOrThrow(CategoryCreate, body.category);
  try {
    await tryOp('createCategory', { category });
  } catch (err) {
    if (err && err.code === 'ER_DUP_ENTRY') {
      const dup = new Error(category.name.trim() === 'اسناد' ? 'این نام رزرو شده است' : 'این دسته‌بندی قبلاً ثبت شده');
      dup.code = 'VALIDATION';
      throw dup;
    }
    throw err;
  }
  return NextResponse.json({ category });
});