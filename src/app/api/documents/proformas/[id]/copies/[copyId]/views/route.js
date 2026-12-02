import { NextResponse } from 'next/server';
import { handle } from '@/lib/apiHandler.js';
import { requireUser } from '@/lib/auth.js';
import { parseOrThrow, Id } from '@/lib/models.js';
import { listCopyViews } from '@/lib/documents/queries.js';
import { canDecide, refusal } from '@/lib/documents/rules.js';

export const GET = handle(async (req, ctx) => {
  const user = await requireUser('documents');
  if (!canDecide(user)) throw refusal('فقط مدیر می‌تواند ببیند چه کسی سند را باز کرده است');
  const params = await ctx.params;
  return NextResponse.json({ views: await listCopyViews(parseOrThrow(Id, params.id), parseOrThrow(Id, params.copyId)) });
});
