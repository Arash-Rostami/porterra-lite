import { NextResponse } from 'next/server';
import { handle } from '@/lib/apiHandler.js';
import { requireUser } from '@/lib/auth.js';
import { parseOrThrow, BolCreate, Id } from '@/lib/models.js';
import { getProforma, addBol } from '@/lib/documents/queries.js';

export const POST = handle(async (req, ctx) => {
  const user = await requireUser('documents');
  const id = parseOrThrow(Id, (await ctx.params).id);
  const body = await req.json();
  await addBol(user, id, parseOrThrow(BolCreate, body.bol));
  return NextResponse.json({ proforma: await getProforma(id) });
});
