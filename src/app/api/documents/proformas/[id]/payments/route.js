import { NextResponse } from 'next/server';
import { handle } from '@/lib/apiHandler.js';
import { requireUser } from '@/lib/auth.js';
import { parseOrThrow, PaymentCreate, Id } from '@/lib/models.js';
import { getProforma, addPayment } from '@/lib/documents/queries.js';

export const POST = handle(async (req, ctx) => {
  const user = await requireUser('documents');
  const id = parseOrThrow(Id, (await ctx.params).id);
  const body = await req.json();
  await addPayment(user, id, parseOrThrow(PaymentCreate, body.payment));
  return NextResponse.json({ proforma: await getProforma(id) });
});
