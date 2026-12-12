import { NextResponse } from 'next/server';
import { handle } from '@/lib/apiHandler.js';
import { requireUser } from '@/lib/auth.js';
import { parseOrThrow, BolAction, Id } from '@/lib/models.js';
import { getProforma, patchBol, removeBol } from '@/lib/documents/queries.js';

export const PATCH = handle(async (req, ctx) => {
  const user = await requireUser('documents');
  const params = await ctx.params;
  const id = parseOrThrow(Id, params.id);
  const body = await req.json();
  await patchBol(user, id, parseOrThrow(Id, params.bolId), parseOrThrow(BolAction, body));
  return NextResponse.json({ proforma: await getProforma(id) });
});

export const DELETE = handle(async (req, ctx) => {
  const user = await requireUser('documents');
  const params = await ctx.params;
  const id = parseOrThrow(Id, params.id);
  await removeBol(user, id, parseOrThrow(Id, params.bolId));
  return NextResponse.json({ proforma: await getProforma(id) });
});
