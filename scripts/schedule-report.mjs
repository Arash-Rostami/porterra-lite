import { query, getPool } from '../src/lib/db.js';
import { getDocSettings, loadScheduleRecs } from '../src/lib/documents/queries.js';
import { allocateOldestFirst, migrationSchedule, overdueByRule, overdueOf, remainingBalance, scheduleOf, todayIso } from '../src/lib/documents/rules.js';

const wanted = process.env.MYSQL_DATABASE || 'porterra-lite';

async function main() {
  const [{ db }] = await query('SELECT DATABASE() AS db');
  if (db !== wanted) throw new Error(`refusing to run: connected database differs from MYSQL_DATABASE (${wanted})`);
  const today = todayIso();
  const settings = { ...(await getDocSettings()), scheduleRule: true };
  const recs = (await loadScheduleRecs()).filter((r) => r.status === 'approved' && !r.cancelled);
  const count = { approved: recs.length, legacyOverdue: 0, newOverdue: 0, become: 0, stop: 0, changed: 0, noSchedule: 0, minorGap: 0, straddled: 0, creditCases: 0 };
  console.log('change,id,number,currency,legacy_amount,legacy_days,legacy_kind,new_amount,new_days,new_kind,straddled_payments');
  for (const rec of recs) {
    const stored = rec.paymentSchedule.length > 0;
    const legacy = overdueOf(rec, settings, today);
    const schedule = stored ? rec.paymentSchedule : migrationSchedule(rec, settings);
    let payments = rec.payments;
    let straddle = 0;
    if (!stored) {
      const { assigned, straddled } = allocateOldestFirst(schedule, rec.total, rec.payments);
      straddle = straddled;
      count.straddled += straddled;
      payments = rec.payments.map((p) => ({ ...p, instalmentId: assigned.get(p.id) }));
    }
    const next = { ...rec, paymentSchedule: schedule, payments };
    const rows = scheduleOf(next, settings, today);
    const now = overdueByRule(next, settings, today, rows);
    count.minorGap += rows.filter((r) => r.state === 'minor_gap').length;
    if (payments.some((p) => !p.instalmentId)) count.creditCases++;
    const was = legacy.amount > 0.01;
    const is = now.amount > 0.01;
    if (was) count.legacyOverdue++;
    if (is) count.newOverdue++;
    const kind = !was && is ? 'BECOME_OVERDUE' : was && !is ? 'STOP_OVERDUE' : was && is && (Math.abs(legacy.amount - now.amount) > 0.01 || legacy.days !== now.days) ? 'CHANGED' : '';
    if (kind) count[kind === 'BECOME_OVERDUE' ? 'become' : kind === 'STOP_OVERDUE' ? 'stop' : 'changed']++;
    const noSchedule = !stored && remainingBalance(rec.total, rec.paid) > 0.01;
    if (noSchedule) count.noSchedule++;
    for (const label of [kind, noSchedule ? 'NO_SCHEDULE' : '']) {
      if (label) console.log([label, rec.id, rec.number, rec.currency, legacy.amount, legacy.days, legacy.kind, now.amount, now.days, now.kind, straddle].join(','));
    }
  }
  console.log(`SUMMARY ${Object.entries(count).map(([k, v]) => `${k}=${v}`).join(' ')}`);
}

main()
  .catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  })
  .finally(() => getPool().end());
