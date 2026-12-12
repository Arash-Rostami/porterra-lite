import { query, getPool, withTransaction } from '../src/lib/db.js';
import { getDocSettings, loadScheduleRecs, refreshDues } from '../src/lib/documents/queries.js';
import { allocateOldestFirst, migrationSchedule } from '../src/lib/documents/rules.js';

const wanted = process.env.MYSQL_DATABASE || 'porterra-lite';
const apply = process.argv.includes('--apply');

async function main() {
  const [{ db }] = await query('SELECT DATABASE() AS db');
  if (db !== wanted) throw new Error(`refusing to run: connected database differs from MYSQL_DATABASE (${wanted})`);
  const settings = await getDocSettings();
  const recs = await loadScheduleRecs();
  const withDues = new Set((await query('SELECT DISTINCT `proforma_id` FROM `proforma_dues`')).map((r) => r.proforma_id));
  const plan = [];
  const stats = { proformas: recs.length, withSchedule: 0, toWrite: 0, payments: 0, allocated: 0, unallocated: 0, straddled: 0, duesToRefresh: 0, written: 0 };
  for (const rec of recs) {
    if (rec.paymentSchedule.length) {
      stats.withSchedule++;
      if (!withDues.has(rec.id)) {
        stats.duesToRefresh++;
        plan.push({ id: rec.id, schedule: null, groups: new Map() });
      }
      continue;
    }
    const schedule = migrationSchedule(rec, settings);
    const { assigned, straddled } = allocateOldestFirst(schedule, rec.total, rec.payments);
    const groups = new Map();
    for (const [paymentId, insId] of assigned) {
      stats.payments++;
      if (!insId) {
        stats.unallocated++;
        continue;
      }
      stats.allocated++;
      groups.set(insId, [...(groups.get(insId) || []), paymentId]);
    }
    stats.straddled += straddled;
    stats.toWrite++;
    plan.push({ id: rec.id, schedule, groups });
  }
  if (apply) {
    for (const item of plan) {
      await withTransaction(async (conn) => {
        const [rows] = await conn.query('SELECT `form` FROM `proformas` WHERE `id`=? FOR UPDATE', [item.id]);
        if (!rows.length) return;
        const form = rows[0].form ? (typeof rows[0].form === 'string' ? JSON.parse(rows[0].form) : rows[0].form) : {};
        if (item.schedule && !Array.isArray(form.paymentSchedule)) {
          await conn.query('UPDATE `proformas` SET `form`=? WHERE `id`=?', [JSON.stringify({ ...form, paymentSchedule: item.schedule }), item.id]);
          for (const [insId, ids] of item.groups) await conn.query('UPDATE `payments` SET `instalment_id`=? WHERE `id` IN (?) AND `proforma_id`=?', [insId, ids, item.id]);
          stats.written++;
        }
        await refreshDues(conn, item.id);
      });
    }
  }
  console.log(`${apply ? 'APPLIED' : 'DRY-RUN'} database=${db} ${Object.entries(stats).map(([k, v]) => `${k}=${v}`).join(' ')}`);
  if (!apply) console.log('no changes written; run with --apply to write');
}

main()
  .catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  })
  .finally(() => getPool().end());
