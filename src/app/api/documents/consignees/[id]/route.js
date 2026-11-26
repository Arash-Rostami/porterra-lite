import { NextResponse } from 'next/server';
import { handle } from '@/lib/apiHandler.js';
import { requireUser, requireElevated } from '@/lib/auth.js';
import { parseOrThrow, ConsigneeUpdate, Id } from '@/lib/models.js';
import { refusal } from '@/lib/documents/rules.js';
import { updateConsignee, deleteConsignee, getConsigneeById } from '@/lib/documents/queries.js';

export const PATCH = handle(async (req, ctx) => {
  await requireUser('documents');
  const id = parseOrThrow(Id, (await ctx.params).id);
  const body = await req.json();
  await updateConsignee(id, parseOrThrow(ConsigneeUpdate, body.patch));
  const consignee = await getConsigneeById(id);
  if (!consignee) throw refusal('گیرنده پیدا نشد');
  return NextResponse.json({ consignee });
});

export const DELETE = handle(async (req, ctx) => {
  await requireElevated();
  await deleteConsignee(parseOrThrow(Id, (await ctx.params).id));
  return NextResponse.json({ ok: true });
});
