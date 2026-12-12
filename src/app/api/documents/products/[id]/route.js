import { NextResponse } from 'next/server';
import { handle } from '@/lib/apiHandler.js';
import { requireUser, requireElevated } from '@/lib/auth.js';
import { parseOrThrow, DocProductUpdate, Id } from '@/lib/models.js';
import { refusal } from '@/lib/documents/rules.js';
import { updateDocProduct, deleteDocProduct, getDocProductById } from '@/lib/documents/queries.js';

export const PATCH = handle(async (req, ctx) => {
  const user = await requireUser('documents');
  const id = parseOrThrow(Id, (await ctx.params).id);
  const body = await req.json();
  await updateDocProduct(user, id, parseOrThrow(DocProductUpdate, body.patch));
  const product = await getDocProductById(id);
  if (!product) throw refusal('محصول پیدا نشد');
  return NextResponse.json({ product });
});

export const DELETE = handle(async (req, ctx) => {
  const user = await requireElevated();
  await deleteDocProduct(user, parseOrThrow(Id, (await ctx.params).id));
  return NextResponse.json({ ok: true });
});
