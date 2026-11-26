import { NextResponse } from 'next/server';
import { handle } from '@/lib/apiHandler.js';
import { requireUser } from '@/lib/auth.js';
import { loadBootData } from '@/lib/serverOps.js';
import { listNotificationsFor, listRemindersFor } from '@/lib/queries.js';
import Utils from '@/lib/utils.js';

async function identityData(user) {
  const key = Utils.recipientKey(user);
  if (!key) return null;
  try {
    const docs = Utils.hasAccess(user, 'documents');
    const [notifications, reminders] = await Promise.all([listNotificationsFor(key, { proforma: docs, crm: Utils.hasAccess(user, 'crm') }), user.agentCode ? listRemindersFor(user.agentCode) : []]);
    return { notifications, reminders: reminders.filter((r) => docs || !r.ref) };
  } catch {
    return null;
  }
}

export const GET = handle(async (req) => {
  const user = await requireUser('any');
  if (req.nextUrl.searchParams.get('scope') === 'identity' || !Utils.hasAccess(user, 'crm')) return NextResponse.json({ data: await identityData(user), currentUser: user });
  const boot = await loadBootData(user);
  return NextResponse.json({ ...boot, currentUser: user });
});