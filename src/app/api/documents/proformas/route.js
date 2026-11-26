import { NextResponse } from 'next/server';
import { handle, queryOf } from '@/lib/apiHandler.js';
import { requireUser } from '@/lib/auth.js';
import { parseOrThrow, ProformaListQuery, ProformaCreate } from '@/lib/models.js';
import { listProformas, createProforma, getProforma } from '@/lib/documents/queries.js';
import Utils from '@/lib/utils.js';

export const GET = handle(async (req) => {
  const user = await requireUser('documents');
  const q = parseOrThrow(ProformaListQuery, queryOf(req));
  if (q.mine) q.mine = Utils.recipientKey(user);
  return NextResponse.json(await listProformas(q));
});

export const POST = handle(async (req) => {
  const user = await requireUser('documents');
  const body = await req.json();
  const id = await createProforma(user, parseOrThrow(ProformaCreate, body.proforma));
  return NextResponse.json({ proforma: await getProforma(id) });
});
