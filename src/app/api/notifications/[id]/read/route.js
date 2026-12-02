import { NextResponse } from 'next/server';
import { handle } from '@/lib/apiHandler.js';
import { requireUser } from '@/lib/auth.js';
import { tryOp } from '@/lib/serverOps.js';
import { parseOrThrow, Id } from '@/lib/models.js';
import Utils from '@/lib/utils.js';

export const POST = handle(async (req, ctx) => {
  const user = await requireUser('any');
  const forAgent = Utils.recipientKey(user);
  const { id: rawId } = await ctx.params;
  if (rawId === 'all') {
    const q = new URL(req.url).searchParams.get('scope');
    const scope = q === 'documents' || q === 'crm' ? q : undefined;
    return NextResponse.json(await tryOp('markAllNotificationsRead', { forAgent, scope }));
  }
  const id = parseOrThrow(Id, rawId);
  return NextResponse.json(await tryOp('markNotificationRead', { id, forAgent }));
});
