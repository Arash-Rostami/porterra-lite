import { NextResponse } from 'next/server';
import { handle } from '@/lib/apiHandler.js';
import { requireUser } from '@/lib/auth.js';
import { listMessages, listUsers, applyOp, MESSAGE_CHANNELS } from '@/lib/queries.js';
import { addProformaMessage } from '@/lib/documents/queries.js';
import { isConnError } from '@/lib/db.js';
import { parseOrThrow, MessageInput } from '@/lib/models.js';
import Utils from '@/lib/utils.js';
import { mentions } from '@/lib/mentions.js';

export const GET = handle(async (req) => {
  const params = new URL(req.url).searchParams;
  const channel = params.get('channel') === 'documents' ? 'documents' : 'crm';
  await requireUser(channel);
  const messages = await listMessages(Number(params.get('since')) || 0, channel);
  return NextResponse.json({ messages });
});

export const POST = handle(async (req) => {
  await requireUser('any');
  const { text, ref, channel = 'crm' } = parseOrThrow(MessageInput, await req.json());
  const user = await requireUser(channel);
  if (ref && channel !== 'documents') throw Object.assign(new Error('VALIDATION: پیوند به پیش‌فاکتور فقط در پیام‌رسان اسناد ممکن است'), { code: 'VALIDATION' });
  const author = user.displayName || user.username;
  const ts = Date.now();
  const id = 'msg-' + ts + '-' + Math.floor(Math.random() * 100000);
  const me = Utils.recipientKey(user);
  const recipients = (await listUsers()).filter((u) => {
    const key = Utils.recipientKey(u);
    return u.active && key && key.length <= 32 && key !== me && Utils.hasAccess(u, channel) && (mentions(text, u.displayName) || mentions(text, u.username));
  });
  const notifications = recipients.map((u, i) => ({
    id: `NOTIF-${ts}-${i}-${Math.floor(Math.random() * 100000)}`,
    forAgent: Utils.recipientKey(u), type: 'mention', custKey: channel === 'documents' ? MESSAGE_CHANNELS.documents : null, company: null,
    text: `${author} در پیام‌رسان شما را نام برد: ${text.slice(0, 120)}`, createdAt: ts, read: false,
  }));
  const activity = { id, companyKey: MESSAGE_CHANNELS[channel], type: 'message', ts, author, text };
  try {
    if (ref) {
      const refNumber = await addProformaMessage(user, ref, activity, notifications);
      return NextResponse.json({ ok: true, message: { id, ts, author, text, ref, refNumber } });
    }
    await applyOp('addMessage', { activity, notifications });
  } catch (err) {
    if (isConnError(err)) throw Object.assign(new Error('VALIDATION: پیام ارسال نشد؛ ارتباط با پایگاه داده برقرار نیست'), { code: 'VALIDATION' });
    throw err;
  }
  return NextResponse.json({ ok: true, message: { id, ts, author, text } });
});
