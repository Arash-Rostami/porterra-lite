import { NextResponse } from 'next/server';
import { handle } from '@/lib/apiHandler.js';
import { requireUser, isElevated } from '@/lib/auth.js';
import { tryOp, checkReminderScope } from '@/lib/serverOps.js';
import { getReminderById, createReminder } from '@/lib/queries.js';
import { isConnError, query } from '@/lib/db.js';
import { parseOrThrow, Reminder } from '@/lib/models.js';
import Utils from '@/lib/utils.js';

export const POST = handle(async (req) => {
  const user = await requireUser('any');
  const body = await req.json();
  const reminder = parseOrThrow(Reminder, body);
  if (reminder.ref) {
    if (!Utils.hasAccess(user, 'documents')) throw Object.assign(new Error('VALIDATION: دسترسی به اسناد ندارید'), { code: 'VALIDATION' });
    if (!reminder.forAgent) throw Object.assign(new Error('VALIDATION: کارشناس مربوط به یادآوری مشخص نیست'), { code: 'VALIDATION' });
    try {
      if (!(await query('SELECT 1 FROM `proformas` WHERE `id`=? LIMIT 1', [reminder.ref])).length) throw Object.assign(new Error('VALIDATION: پیش‌فاکتور پیدا نشد'), { code: 'VALIDATION' });
    } catch (err) {
      if (!isConnError(err)) throw err;
      throw Object.assign(new Error('VALIDATION: ثبت یادآوری پیش‌فاکتور بدون اتصال به پایگاه داده ممکن نیست'), { code: 'VALIDATION' });
    }
    if (!isElevated(user) && reminder.forAgent !== user.agentCode) throw Object.assign(new Error('VALIDATION: یادآوری پیش‌فاکتور فقط برای خودتان قابل ثبت است'), { code: 'VALIDATION' });
  }
  await checkReminderScope(user, reminder, true);
  try {
    if (await getReminderById(reminder.id)) throw Object.assign(new Error('VALIDATION: شناسه تکراری است'), { code: 'VALIDATION' });
  } catch (err) {
    if (!isConnError(err)) throw err;
  }
  if (!reminder.ref) return NextResponse.json(await tryOp('addReminder', { reminder }));
  try {
    await createReminder(reminder);
  } catch (err) {
    if (isConnError(err)) throw Object.assign(new Error('VALIDATION: ثبت یادآوری پیش‌فاکتور بدون اتصال به پایگاه داده ممکن نیست'), { code: 'VALIDATION' });
    throw err;
  }
  return NextResponse.json({ ok: true });
});
