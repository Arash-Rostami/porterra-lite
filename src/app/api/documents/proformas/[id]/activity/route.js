import { NextResponse } from 'next/server';
import { handle } from '@/lib/apiHandler.js';
import { requireUser } from '@/lib/auth.js';
import { parseOrThrow, ProformaComment, Id } from '@/lib/models.js';
import { listProformaComments, listProformaChanges, addProformaComment } from '@/lib/documents/queries.js';

export const GET = handle(async (req, ctx) => {
  await requireUser('documents');
  const id = parseOrThrow(Id, (await ctx.params).id);
  const [comments, changes] = await Promise.all([listProformaComments(id), listProformaChanges(id)]);
  return NextResponse.json({ comments, changes });
});

export const POST = handle(async (req, ctx) => {
  const user = await requireUser('documents');
  const id = parseOrThrow(Id, (await ctx.params).id);
  const body = await req.json();
  return NextResponse.json({ comment: await addProformaComment(user, id, parseOrThrow(ProformaComment, body.comment)) });
});
