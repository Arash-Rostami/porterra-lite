import { NextResponse } from 'next/server';
import { handle } from '@/lib/apiHandler.js';
import { requireUser } from '@/lib/auth.js';
import { listNotificationsFor, listRemindersFor } from '@/lib/queries.js';
import { ensureDigest } from '@/lib/documents/queries.js';
import Utils from '@/lib/utils.js';

export const GET = handle(async (req) => {
  const user = await requireUser('any');
  const key = Utils.recipientKey(user);
  const docs = { proforma: Utils.hasAccess(user, 'documents'), crm: Utils.hasAccess(user, 'crm') };
  if (docs.proforma) await ensureDigest(user).catch(() => {});
  if (req.nextUrl.searchParams.has('reminders')) {
    const [notifications, reminders] = await Promise.all([listNotificationsFor(key, docs), user.agentCode ? listRemindersFor(user.agentCode) : []]);
    return NextResponse.json({ notifications, reminders: reminders.filter((r) => docs.proforma || !r.ref) });
  }
  return NextResponse.json({ notifications: await listNotificationsFor(key, docs) });
});
