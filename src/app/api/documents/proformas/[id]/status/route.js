import { NextResponse } from 'next/server';
import { handle } from '@/lib/apiHandler.js';
import { requireUser } from '@/lib/auth.js';
import { parseOrThrow, ProformaDecision, Id } from '@/lib/models.js';
import { getProforma, decideProforma } from '@/lib/documents/queries.js';

export const POST = handle(async (req, ctx) => {
  const user = await requireUser('documents');
  const id = parseOrThrow(Id, (await ctx.params).id);
  const body = await req.json();
  const { action, reason, expectedUpdatedAt } = parseOrThrow(ProformaDecision, body);
  await decideProforma(user, id, action, reason, expectedUpdatedAt);
  return NextResponse.json({ proforma: await getProforma(id) });
});
