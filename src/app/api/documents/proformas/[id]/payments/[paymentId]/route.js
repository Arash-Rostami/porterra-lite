import { NextResponse } from 'next/server';
import { handle } from '@/lib/apiHandler.js';
import { requireUser } from '@/lib/auth.js';
import { parseOrThrow, Id, PaymentAllocate } from '@/lib/models.js';
import { getProforma, removePayment, allocatePayment } from '@/lib/documents/queries.js';

export const PATCH = handle(async (req, ctx) => {
  const user = await requireUser('documents');
  const params = await ctx.params;
  const id = parseOrThrow(Id, params.id);
  const body = await req.json();
  await allocatePayment(user, id, parseOrThrow(Id, params.paymentId), parseOrThrow(PaymentAllocate, body).instalmentId);
  return NextResponse.json({ proforma: await getProforma(id) });
});

export const DELETE = handle(async (req, ctx) => {
  const user = await requireUser('documents');
  const params = await ctx.params;
  const id = parseOrThrow(Id, params.id);
  await removePayment(user, id, parseOrThrow(Id, params.paymentId), req.nextUrl.searchParams.get('cancel') === '1');
  return NextResponse.json({ proforma: await getProforma(id) });
});
