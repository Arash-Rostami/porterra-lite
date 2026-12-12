import { NextResponse } from 'next/server';
import { handle, queryOf } from '@/lib/apiHandler.js';
import { requireUser } from '@/lib/auth.js';
import { parseOrThrow, DocProductCreate, DocProductListQuery } from '@/lib/models.js';
import { refusal } from '@/lib/documents/rules.js';
import { listDocProducts, createDocProduct, getDocProductById } from '@/lib/documents/queries.js';

export const GET = handle(async (req) => {
  await requireUser('documents');
  return NextResponse.json(await listDocProducts(parseOrThrow(DocProductListQuery, queryOf(req))));
});

export const POST = handle(async (req) => {
  const user = await requireUser('documents');
  const body = await req.json();
  const product = parseOrThrow(DocProductCreate, body.product);
  await createDocProduct(user, { ...product, createdAt: Date.now() });
  const saved = await getDocProductById(product.id);
  if (!saved) throw refusal('این محصول قبلاً ثبت شده');
  return NextResponse.json({ product: saved });
});
