import { NextResponse } from 'next/server';
import { handle } from '@/lib/apiHandler.js';
import { requireUser, isElevated } from '@/lib/auth.js';
import { parseOrThrow, ProformaUpdate, ProformaDelete, Id } from '@/lib/models.js';
import { getProforma, updateProforma, deleteProforma } from '@/lib/documents/queries.js';

export const GET = handle(async (req, ctx) => {
  const user = await requireUser('documents');
  const withDeleted = isElevated(user) && req.nextUrl.searchParams.get('deleted') === '1';
  const proforma = await getProforma(parseOrThrow(Id, (await ctx.params).id), undefined, withDeleted);
  if (!proforma) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
  return NextResponse.json({ proforma });
});

export const PATCH = handle(async (req, ctx) => {
  const user = await requireUser('documents');
  const id = parseOrThrow(Id, (await ctx.params).id);
  const body = await req.json();
  await updateProforma(user, id, parseOrThrow(ProformaUpdate, body.patch));
  return NextResponse.json({ proforma: await getProforma(id) });
});

export const DELETE = handle(async (req, ctx) => {
  const user = await requireUser('documents');
  const id = parseOrThrow(Id, (await ctx.params).id);
  const body = await req.json().catch(() => ({}));
  await deleteProforma(user, id, parseOrThrow(ProformaDelete, body).reason);
  return NextResponse.json({ ok: true });
});
