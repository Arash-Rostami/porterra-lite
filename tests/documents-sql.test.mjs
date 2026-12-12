import { test, after } from 'node:test';
import assert from 'node:assert/strict';

const enabled = process.env.DOCS_DB_TEST === '1';
const skip = enabled ? false : 'set DOCS_DB_TEST=1 to run against the local MySQL';
const url = (p) => new URL(p, import.meta.url).href;
const refused = { code: 'VALIDATION' };

class Rollback extends Error {}

after(async () => {
  if (enabled) await (await import(url('../src/lib/db.js'))).getPool().end();
});

const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 0.02, `${msg}: ${a} vs ${b}`);
const KIND = { '': '', 'پیش‌پرداخت': 'adv', 'مانده': 'bal', 'پیش‌پرداخت + مانده': 'both' };

test('SQL fact view matches rules.overdueOf and the urgent measure', { skip }, async () => {
  const R = await import(url('../src/lib/documents/rules.js'));
  const { withTransaction, query } = await import(url('../src/lib/db.js'));
  const { getSummary, getDocSettings } = await import(url('../src/lib/documents/queries.js'));

  const today = R.todayIso();
  const d = (n) => R.addDays(today, n);
  const now = Date.now();

  const row = (key, o) => ({
    id: `zt${key}`,
    number: `zt-${key}`,
    issuer_id: 'ztissuer',
    issuer_name: 'zt issuer',
    buyer: `zt buyer ${key}`,
    date: d(0),
    currency: 'USD',
    total: 1000,
    paid: 0,
    advance_pct: null,
    balance_due: null,
    arrival: null,
    status: 'approved',
    cancelled: 0,
    form: null,
    created_at: now,
    updated_at: now,
    ...o,
  });
  const bol = (arrival, o = {}) => ({ arrival, status: null, saved: 1, draft_sent_at: null, draft_approved_at: null, ...o });

  const cases = [
    { key: 'c1', row: row('c1', { date: d(-100), form: JSON.stringify({ termsPayment: '20-80' }) }), bols: [], expect: { kind: 'both', amount: 1000, days: 93 } },
    { key: 'c2', row: row('c2', { currency: 'EUR', total: 500, paid: 500, date: d(-100) }), bols: [], expect: { kind: '', amount: 0, days: 0 } },
    { key: 'c3', row: row('c3', { paid: 300, advance_pct: 30, date: d(-20) }), bols: [bol(d(-5))], expect: { kind: 'bal', amount: 700, days: 5 } },
    { key: 'c4', row: row('c4', { currency: 'AED', total: 3672.5, paid: 100, date: d(-10), balance_due: d(30) }), bols: [], expect: { kind: '', amount: 0, days: 0 } },
    { key: 'c5', row: row('c5', { status: 'pending', total: 900, date: d(-100) }), bols: [], expect: { kind: '', amount: 0, days: 0 } },
    { key: 'c6', row: row('c6', { cancelled: 1, total: 900, date: d(-100) }), bols: [], expect: { kind: '', amount: 0, days: 0 } },
    { key: 'c7', row: row('c7', { paid: 100, date: d(-70), arrival: d(-50) }), bols: [bol(d(-30)), bol(d(-10))], expect: { kind: 'bal', amount: 900, days: 10 } },
    { key: 'c8', row: row('c8', { date: d(-100) }), bols: [bol(null)], expect: { kind: 'bal', amount: 1000, days: 40 } },
    { key: 'c9', row: row('c9', { currency: 'GBP', total: 800, date: d(-3), form: JSON.stringify({ termsPayment: '50-50' }) }), bols: [], expect: { kind: '', amount: 0, days: 0 } },
    { key: 'u1', row: row('u1', { status: 'rejected', total: 500 }), bols: [], urgent: 1 },
    { key: 'u2', row: row('u2', { date: d(-100) }), bols: [], urgent: 1 },
    { key: 'u3', row: row('u3', { total: 100, paid: 100 }), bols: [bol(d(2), { status: 'در حال حمل' })], urgent: 1 },
    { key: 'u4', row: row('u4', { total: 100, paid: 100 }), bols: [bol(d(30), { draft_sent_at: 1 })], urgent: 1 },
    { key: 'u5', row: row('u5', { status: 'pending', total: 900 }), bols: [], urgent: 0 },
    { key: 'u6', row: row('u6', { cancelled: 1, date: d(-100) }), bols: [bol(d(1), { draft_sent_at: 1 })], urgent: 0 },
  ];
  const ids = new Set(cases.map((c) => c.row.id));

  const recOf = (c) => {
    const r = c.row;
    const terms = r.form ? JSON.parse(r.form).termsPayment : undefined;
    return {
      status: r.status,
      cancelled: Boolean(r.cancelled),
      total: r.total,
      paid: r.paid,
      date: r.date,
      advancePct: r.advance_pct,
      terms,
      balanceDue: r.balance_due || undefined,
      arrival: r.arrival || undefined,
      bols: c.bols.map((b) => ({ arrival: b.arrival })),
    };
  };
  const flagSum = (u) => Number(u.rejected) + Number(u.overdue) + Number(u.arrDue) + u.soon + u.draft;
  const mine = (res) => res.rows.filter((r) => ids.has(r.id));
  const rowsQ = (extra = {}) => ({ view: 'rows', page: 1, size: 100, q: 'zt', ...extra });

  try {
    await withTransaction(async (conn) => {
      await conn.query('SET FOREIGN_KEY_CHECKS=0');
      const settings = await getDocSettings(conn);
      const rateOf = (cur) => (Number(settings.fx[cur]) > 0 ? Number(settings.fx[cur]) : 1);
      const before = (await getSummary({ view: 'dashboard', page: 1 }, conn)).totals;

      for (const c of cases) {
        await conn.query('INSERT INTO `proformas` SET ?', [c.row]);
        let i = 0;
        for (const b of c.bols) {
          await conn.query('INSERT INTO `bols` SET ?', [{ id: `zt${c.key}b${i++}`, proforma_id: c.row.id, number: `ztb-${c.key}-${i}`, shipped: null, ...b }]);
        }
        if (c.row.paid > 0) {
          await conn.query('INSERT INTO `payments` SET ?', [{ id: `zt${c.key}p`, proforma_id: c.row.id, date: d(-1), amount: c.row.paid, original: c.row.paid, currency: c.row.currency, created_at: now }]);
        }
      }

      const listed = await getSummary(rowsQ(), conn);
      const found = mine(listed);
      assert.equal(found.length, cases.length);
      const byId = new Map(found.map((r) => [r.id, r]));

      let expectedUsd = 0;
      for (const c of cases) {
        const sql = byId.get(c.row.id);
        const want = R.overdueOf(recOf(c), settings, today);
        near(sql.odAmount, want.amount, `${c.key} amount`);
        assert.equal(sql.odDays, want.days, `${c.key} days`);
        assert.equal(sql.odKind, KIND[want.kind], `${c.key} kind`);
        if (c.expect) {
          assert.equal(sql.odKind, c.expect.kind, `${c.key} expected kind`);
          near(sql.odAmount, c.expect.amount, `${c.key} expected amount`);
          assert.equal(sql.odDays, c.expect.days, `${c.key} expected days`);
        }
        if (c.urgent !== undefined) assert.equal(flagSum(sql.urgent), c.urgent, `${c.key} urgent flags`);
        expectedUsd += want.amount / rateOf(c.row.currency);
      }

      const after = (await getSummary({ view: 'dashboard', page: 1 }, conn)).totals;
      assert.equal(after.n - before.n, cases.length);
      assert.equal(after.approved - before.approved, 10);
      assert.equal(after.pending - before.pending, 2);
      assert.equal(after.rejected - before.rejected, 1);
      assert.equal(after.cancelled - before.cancelled, 2);
      near(after.usdOverdue - before.usdOverdue, expectedUsd, 'usdOverdue delta');
      const flagged = found.filter((r) => flagSum(r.urgent) > 0).map((r) => r.id);
      assert.equal(after.urgent - before.urgent, flagged.length);
      for (const k of ['u1', 'u2', 'u3', 'u4']) assert.ok(flagged.includes(`zt${k}`), `${k} counts as urgent`);
      for (const k of ['u5', 'u6']) assert.ok(!flagged.includes(`zt${k}`), `${k} does not count as urgent`);

      const urgent1 = mine(await getSummary(rowsQ({ urgent: '1' }), conn)).map((r) => r.id).sort();
      assert.deepEqual(urgent1, [...flagged].sort());

      const urgent2 = mine(await getSummary(rowsQ({ urgent: '2' }), conn)).map((r) => r.id).sort();
      const pending = found.filter((r) => r.status === 'pending' && !r.cancelled).map((r) => r.id);
      assert.deepEqual(urgent2, [...new Set([...flagged, ...pending])].sort());
      assert.ok(urgent2.includes('ztu5'));
      assert.ok(!urgent2.includes('ztu6'));
      assert.ok(!urgent1.includes('ztu5'));

      throw new Rollback();
    });
  } catch (e) {
    if (!(e instanceof Rollback)) {
      throw e;
    }
  }

  for (const t of ['proformas', 'bols', 'payments']) {
    const [{ n }] = await query(`SELECT COUNT(*) AS n FROM \`${t}\` WHERE id LIKE 'zt%'`);
    assert.equal(Number(n), 0, `${t} left rows behind`);
  }
});

test('list filters: currency, incoterm, destination, multi-status, q, customer state CSV, consignee created range', { skip }, async () => {
  const R = await import(url('../src/lib/documents/rules.js'));
  const { withTransaction, query } = await import(url('../src/lib/db.js'));
  const { listProformas, listConsignees, getSummary } = await import(url('../src/lib/documents/queries.js'));

  const now = Date.now();
  const row = (key, o) => ({
    id: `zf${key}`,
    number: `zf-${key}`,
    issuer_id: 'zfissuer',
    issuer_name: 'zf issuer',
    buyer: `zfq buyer ${key}`,
    date: R.todayIso(),
    currency: 'USD',
    total: 1000,
    paid: 0,
    status: 'approved',
    cancelled: 0,
    created_at: now,
    updated_at: now,
    ...o,
  });
  const fixtures = [
    row('a', { incoterm: 'FOB', transport: 'دریایی', destination: 'Bandar Abbas', supplier: 'ZFACME', goods: 'PVC' }),
    row('b', { currency: 'EUR', status: 'pending', incoterm: 'CIF', transport: 'هوایی', destination: 'Tehran' }),
    row('c', { currency: 'AED', cancelled: 1, incoterm: 'FOB', destination: 'Bandar Lengeh', contract: 'zfcontract' }),
    row('d', { status: 'rejected' }),
    row('e', { total: 500, paid: 500 }),
  ];
  const day = Date.parse('2001-01-10T00:00:00+03:30');
  const consignees = [
    { id: 'zfc1', name: 'zfc one', address: 'zfaddr street', postal: '1234567890', created_at: day },
    { id: 'zfc2', name: 'zfc two', created_at: day + 86400000 - 1 },
    { id: 'zfc3', name: 'zfc three', created_at: day + 86400000 },
    { id: 'zfc4', name: 'zfc four', created_at: day - 1 },
  ];

  const rollback = new Error('rollback');
  try {
    await withTransaction(async (conn) => {
      await conn.query('SET FOREIGN_KEY_CHECKS=0');
      for (const f of fixtures) await conn.query('INSERT INTO `proformas` SET ?', [f]);
      for (const c of consignees) await conn.query('INSERT INTO `consignees` SET ?', [c]);

      const keys = async (q) => (await listProformas({ page: 1, size: 100, q: 'zfq', ...q }, conn)).proformas.map((p) => p.id.slice(2)).sort().join('');
      assert.equal(await keys({}), 'abcde');
      assert.equal(await keys({ currency: 'EUR,AED' }), 'bc');
      assert.equal(await keys({ currency: 'USD' }), 'ade');
      assert.equal(await keys({ incoterm: 'FOB' }), 'ac');
      assert.equal(await keys({ incoterm: 'FOB,CIF' }), 'abc');
      assert.equal(await keys({ transport: 'دریایی,هوایی' }), 'ab');
      assert.equal(await keys({ destination: 'bandar' }), 'ac');
      assert.equal(await keys({ status: 'pending,rejected' }), 'bd');
      assert.equal(await keys({ status: 'cancelled' }), 'c');
      assert.equal(await keys({ status: 'approved' }), 'ae');
      assert.equal(await keys({ status: 'approved,cancelled' }), 'ace');
      assert.equal(await keys({ status: 'approved,cancelled', currency: 'USD' }), 'ae');
      for (const sort of ['date', 'number', 'buyer', 'total', 'status', 'created']) {
        assert.equal(await keys({ sort, dir: 'asc' }), 'abcde', `sort ${sort}`);
      }

      const qOnly = async (q) => (await listProformas({ page: 1, size: 100, q }, conn)).proformas.map((p) => p.id).filter((id) => id.startsWith('zf')).sort().join();
      assert.equal(await qOnly('zfacme'), 'zfa');
      assert.equal(await qOnly('zfcontract'), 'zfc');
      assert.equal(await qOnly('Lengeh'), 'zfc');

      const customers = async (q) => (await getSummary({ view: 'customers', page: 1, size: 100, q: 'zfq', ...q }, conn)).customers.map((c) => c.buyer.slice(-1)).sort().join('');
      assert.equal(await customers({ state: 'clear' }), 'e');
      assert.equal(await customers({ state: 'debt' }), 'a');
      assert.equal(await customers({ state: 'debt,clear' }), 'ae');
      assert.equal(await customers({ status: 'pending,rejected' }), 'bd');
      assert.equal(await customers({ incoterm: 'FOB' }), 'ac');
      assert.equal(await customers({ destination: 'Tehran' }), 'b');
      assert.equal(await customers({ supplier: 'zfacme' }), 'a');
      assert.equal(await customers({ currency: 'EUR,AED' }), 'bc');
      for (const sort of ['buyer', 'usdApproved', 'usdPaid', 'usdRem', 'usdOverdue', 'lastPay']) {
        assert.equal((await getSummary({ view: 'customers', page: 1, size: 100, q: 'zfq', sort, dir: 'asc' }, conn)).customers.length, 5, `sort ${sort}`);
      }

      const created = async (q) => (await listConsignees({ page: 1, size: 100, q: 'zfc', ...q }, conn)).consignees.map((c) => c.id.slice(3)).sort().join('');
      assert.equal(await created({}), '1234');
      assert.equal(await created({ from: '2001-01-10', to: '2001-01-10' }), '12');
      assert.equal(await created({ from: '2001-01-10' }), '123');
      assert.equal(await created({ to: '2001-01-10' }), '124');
      assert.equal(await created({ sort: 'created', dir: 'desc' }), '1234');
      const byText = async (q) => (await listConsignees({ page: 1, size: 100, q }, conn)).consignees.map((c) => c.id).filter((id) => id.startsWith('zf')).join();
      assert.equal(await byText('zfaddr'), 'zfc1');
      assert.equal(await byText('1234567890'), 'zfc1');

      throw rollback;
    });
  } catch (e) {
    if (e !== rollback) {
      throw e;
    }
  }

  for (const t of ['proformas', 'consignees']) {
    const [{ n }] = await query(`SELECT COUNT(*) AS n FROM \`${t}\` WHERE id LIKE 'zf%'`);
    assert.equal(Number(n), 0, `${t} left rows behind`);
  }
});

test('months view: per-day rows count cancelled proformas but exclude them from amounts', { skip }, async () => {
  const R = await import(url('../src/lib/documents/rules.js'));
  const { withTransaction, query } = await import(url('../src/lib/db.js'));
  const { getSummary } = await import(url('../src/lib/documents/queries.js'));

  const now = Date.now();
  const row = (key, o) => ({
    id: `zm${key}`,
    number: `zm-${key}`,
    issuer_id: 'zmissuer',
    issuer_name: 'zm issuer',
    buyer: 'zmbuyer',
    date: R.todayIso(),
    currency: 'USD',
    total: 1000,
    paid: 0,
    status: 'approved',
    cancelled: 0,
    created_at: now,
    updated_at: now,
    ...o,
  });

  const rollback = new Error('rollback');
  try {
    await withTransaction(async (conn) => {
      await conn.query('SET FOREIGN_KEY_CHECKS=0');
      for (const f of [row('a', {}), row('b', { cancelled: 1, total: 500 })]) await conn.query('INSERT INTO `proformas` SET ?', [f]);

      const { days } = await getSummary({ view: 'months', q: 'zmbuyer' }, conn);
      assert.equal(days.length, 1);
      const [day] = days;
      assert.equal(Number(day.n), 2);
      near(Number(day.usdTotal), 1000, 'usdTotal excludes cancelled');
      assert.ok('usdPaid' in day && 'usdRem' in day);

      throw rollback;
    });
  } catch (e) {
    if (e !== rollback) {
      throw e;
    }
  }

  const [{ n }] = await query("SELECT COUNT(*) AS n FROM `proformas` WHERE id LIKE 'zm%'");
  assert.equal(Number(n), 0, 'proformas left rows behind');
});

test('list search: AND of tokens, BL/CI/PL numbers, item name/HS, literal wildcards', { skip }, async () => {
  const R = await import(url('../src/lib/documents/rules.js'));
  const { withTransaction, query } = await import(url('../src/lib/db.js'));
  const { listProformas, getSummary } = await import(url('../src/lib/documents/queries.js'));

  const now = Date.now();
  const row = (key, o) => ({
    id: `zs${key}`,
    number: `zs-${key}`,
    issuer_id: 'zsissuer',
    issuer_name: 'zs issuer',
    buyer: `zsbuyer ${key}`,
    date: R.todayIso(),
    currency: 'USD',
    total: 1000,
    paid: 0,
    status: 'approved',
    cancelled: 0,
    created_at: now,
    updated_at: now,
    ...o,
  });
  const fixtures = [
    row('a', { supplier: 'zssunpro', contract: 'zs1405' }),
    row('b', { supplier: 'zssunpro', contract: 'zs1406' }),
    row('c', { goods: 'zs50%x' }),
    row('d', { goods: 'zs50_x' }),
    row('e', { goods: 'zsplain' }),
  ];

  const rollback = new Error('rollback');
  try {
    await withTransaction(async (conn) => {
      await conn.query('SET FOREIGN_KEY_CHECKS=0');
      for (const f of fixtures) await conn.query('INSERT INTO `proformas` SET ?', [f]);
      await conn.query('INSERT INTO `bols` SET ?', [{ id: 'zsbolb', proforma_id: 'zsb', number: 'ZSBL-777', ci_no: 'ZSCI-888', pl_no: 'ZSPL-999', saved: 1 }]);
      await conn.query('INSERT INTO `proforma_items` SET ?', [{ id: 'zsitemc', proforma_id: 'zsc', position: 0, name: 'zsPolyethylene', hs: '39012000', quantity: 1, price: 1 }]);

      const ids = async (q, extra = {}) => (await listProformas({ page: 1, size: 100, q, ...extra }, conn)).proformas.map((p) => p.id).filter((id) => id.startsWith('zs')).sort().join();
      const rows = async (q) => (await getSummary({ view: 'rows', page: 1, size: 100, q }, conn)).rows.map((r) => r.id).filter((id) => id.startsWith('zs')).sort().join();

      assert.equal(await ids('zssunpro zs1405'), 'zsa');
      assert.equal(await ids('zs1405   zssunpro'), 'zsa');
      assert.equal(await ids('zssunpro zs1405 nomatch'), '');
      assert.equal(await ids('zssunpro'), 'zsa,zsb');

      for (const n of ['ZSBL-777', 'zsci-888', 'ZSPL-999']) {
        assert.equal(await ids(n), 'zsb', `list ${n}`);
        assert.equal(await rows(n), 'zsb', `rows ${n}`);
      }
      assert.equal(await ids('zssunpro ZSBL-777'), 'zsb');

      for (const n of ['zspolyethylene', '39012000']) {
        assert.equal(await ids(n), 'zsc', `list ${n}`);
        assert.equal(await rows(n), 'zsc', `rows ${n}`);
      }

      assert.equal(await ids('%'), 'zsc');
      assert.equal(await ids('_'), 'zsd');
      assert.equal(await rows('%'), 'zsc');
      assert.equal(await rows('_'), 'zsd');

      throw rollback;
    });
  } catch (e) {
    if (e !== rollback) {
      throw e;
    }
  }

  for (const t of ['proformas', 'bols', 'proforma_items']) {
    const [{ n }] = await query(`SELECT COUNT(*) AS n FROM \`${t}\` WHERE id LIKE 'zs%'`);
    assert.equal(Number(n), 0, `${t} left rows behind`);
  }
});

test('document numbers are unique across BOLs, both document kinds and other proformas', { skip }, async () => {
  const R = await import(url('../src/lib/documents/rules.js'));
  const { withTransaction, query } = await import(url('../src/lib/db.js'));
  const { assertNumberFree } = await import(url('../src/lib/documents/queries.js'));

  const now = Date.now();
  const row = (key) => ({ id: `zn${key}`, number: `ZN-PI-${key}`, issuer_id: 'zni', issuer_name: 'zn', buyer: 'zn buyer', date: R.todayIso(), currency: 'USD', total: 1, paid: 0, status: 'approved', cancelled: 0, created_at: now, updated_at: now });

  const rollback = new Error('rollback');
  try {
    await withTransaction(async (conn) => {
      await conn.query('SET FOREIGN_KEY_CHECKS=0');
      for (const k of ['a', 'b']) await conn.query('INSERT INTO `proformas` SET ?', [row(k)]);
      await conn.query('INSERT INTO `bols` SET ?', [{ id: 'znbola', proforma_id: 'zna', number: 'ZN-BL-A', ci_no: 'ZN-CI-1', pl_no: 'ZN-PL-1' }]);
      await conn.query('INSERT INTO `bols` SET ?', [{ id: 'znbolb', proforma_id: 'znb', number: 'ZN-BL-B' }]);

      const bolB = { id: 'znbolb', ciNo: null, plNo: null };
      for (const no of ['ZN-CI-1', 'zn-ci-1', 'ZN-PL-1', 'ZN-PI-a']) {
        await assert.rejects(assertNumberFree(conn, no, 'znb', bolB, 'ci'), refused, no);
      }
      await assert.doesNotReject(assertNumberFree(conn, 'ZN-PI-b', 'znb', bolB, 'ci'));
      await assert.doesNotReject(assertNumberFree(conn, 'ZN-FREE', 'znb', bolB, 'pl'));
      const bolA = { id: 'znbola', ciNo: 'ZN-CI-1', plNo: 'ZN-PL-1' };
      await assert.doesNotReject(assertNumberFree(conn, 'ZN-CI-1', 'zna', bolA, 'ci'));
      await assert.doesNotReject(assertNumberFree(conn, 'ZN-PL-1', 'zna', bolA, 'pl'));
      await assert.rejects(assertNumberFree(conn, 'ZN-PL-1', 'zna', bolA, 'ci'), refused);

      throw rollback;
    });
  } catch (e) {
    if (e !== rollback) {
      throw e;
    }
  }

  for (const t of ['proformas', 'bols']) {
    const [{ n }] = await query(`SELECT COUNT(*) AS n FROM \`${t}\` WHERE id LIKE 'zn%'`);
    assert.equal(Number(n), 0, `${t} left rows behind`);
  }
});

test('payment schedule: dues table, fact view and list agree with scheduleOf in both modes', { skip }, async () => {
  const R = await import(url('../src/lib/documents/rules.js'));
  const { withTransaction, query } = await import(url('../src/lib/db.js'));
  const { getSummary, getDocSettings, listProformas, getProforma, refreshDues } = await import(url('../src/lib/documents/queries.js'));

  const today = R.todayIso();
  const d = (n) => R.addDays(today, n);
  const now = Date.now();
  const adv = { id: 'ins-1', type: 'advance', basis: 'pi_date', days: 7, percent: 30 };
  const bal = { id: 'ins-2', type: 'balance', basis: 'bl_date', days: 10, percent: 70 };
  const row = (key, o) => ({
    id: `zd${key}`, number: `zd-${key}`, issuer_id: 'zdissuer', issuer_name: 'zd issuer', buyer: `zd buyer ${key}`, date: d(-20), currency: 'USD', total: 10000, paid: 0,
    status: 'approved', cancelled: 0, created_at: now, updated_at: now, ...o,
  });
  const form = (...schedule) => JSON.stringify({ paymentSchedule: schedule });
  const bol = (id, shipped, quantity = null) => ({ id, saved: 1, shipped, quantity, arrival: null });
  const fixed = (o = {}) => ({ id: 'a', type: 'balance', basis: 'fixed_date', date: d(-5), percent: 100, ...o });

  const cases = [
    { key: 's1', row: row('s1', { form: form(adv, bal) }), bols: [], pays: [], want: { amount: 3000, days: 13, kind: 'adv' } },
    { key: 's2', row: row('s2', { form: form(adv, bal), paid: 3000 }), bols: [bol('zds2b', d(-30))], pays: [[3000, 'ins-1']], want: { amount: 7000, days: 20, kind: 'bal' } },
    { key: 's3', row: row('s3', { form: form(fixed()), paid: 9997.5 }), bols: [], pays: [[9997.5, 'a']], want: { amount: 0, days: 0, kind: '' } },
    { key: 's4', row: row('s4', {}), bols: [], pays: [], want: { amount: 0, days: 0, kind: '' }, missing: true },
    { key: 's5', row: row('s5', { currency: 'AED', total: 3700, form: form(fixed()) }), bols: [], pays: [], want: { amount: 3700, days: 5, kind: 'bal' } },
    { key: 's6', row: row('s6', { form: form(fixed({ waived: { by: 'x', at: 1 } })), paid: 9500 }), bols: [], pays: [[9500, 'a']], want: { amount: 0, days: 0, kind: '' } },
    { key: 's7', row: row('s7', { status: 'pending', form: form(fixed()) }), bols: [], pays: [], want: { amount: 0, days: 0, kind: '' } },
    { key: 's8', row: row('s8', { form: form({ ...bal, percent: 100 }) }), bols: [bol('zds8a', d(-30), 10), bol('zds8b', d(-5), 30)], pays: [], want: { amount: 2500, days: 20, kind: 'bal' } },
    { key: 's9', row: row('s9', { form: form(fixed()), paid: 10000 }), bols: [], pays: [[10000, null]], want: { amount: 0, days: 0, kind: '' } },
    { key: 's10', row: row('s10', { form: form(adv, bal), paid: 4000 }), bols: [bol('zds10b', d(-30))], pays: [[1000, 'ins-1'], [3000, 'ins-1']], want: { amount: 6000, days: 20, kind: 'bal' } },
  ];
  const ids = new Set(cases.map((c) => c.row.id));
  const KIND_OF = { 'پیش‌پرداخت': 'adv', 'مانده': 'bal', 'پیش‌پرداخت + مانده': 'both', '': '' };

  try {
    await withTransaction(async (conn) => {
      await conn.query('SET FOREIGN_KEY_CHECKS=0');
      const stored = await query("SELECT `body` FROM `presets` WHERE `kind`='setting' AND `owner`='' AND `name`='app' LIMIT 1");
      const base = stored.length ? JSON.parse(stored[0].body) : {};
      const setRule = (on) => conn.query("INSERT INTO `presets` (`id`,`kind`,`owner`,`name`,`body`) VALUES ('setting-app','setting','','app',?) ON DUPLICATE KEY UPDATE `body`=VALUES(`body`)", [JSON.stringify({ ...base, scheduleRule: on })]);

      for (const c of cases) {
        await conn.query('INSERT INTO `proformas` SET ?', [c.row]);
        for (const b of c.bols) await conn.query('INSERT INTO `bols` SET ?', [{ id: b.id, proforma_id: c.row.id, number: `ztb-${b.id}`, shipped: b.shipped, quantity: b.quantity, saved: 1 }]);
        let i = 0;
        for (const [amount, ins] of c.pays) await conn.query('INSERT INTO `payments` SET ?', [{ id: `zd${c.key}p${i++}`, proforma_id: c.row.id, date: d(-1), amount, original: amount, currency: c.row.currency, created_at: now, instalment_id: ins }]);
        await refreshDues(conn, c.row.id);
      }

      const dues = await conn.query('SELECT `proforma_id`,`ins_id`,`bol_id`,`due`,`gap`,`waived` FROM `proforma_dues` WHERE `proforma_id` LIKE ?', ['zd%']);
      assert.equal(dues[0].length, 13);
      assert.equal(dues[0].filter((r) => r.proforma_id === 'zds8').length, 2);
      assert.equal((await conn.query('SELECT 1 FROM `proforma_dues` WHERE `proforma_id`=? AND `due` IS NULL', ['zds1']))[0].length, 1);

      const rowsQ = (extra = {}) => ({ view: 'rows', page: 1, size: 100, q: 'zd buyer', ...extra });
      const find = (res) => new Map(res.rows.filter((r) => ids.has(r.id)).map((r) => [r.id, r]));

      await setRule(false);
      const off = await getDocSettings(conn);
      assert.equal(off.scheduleRule, false);
      const offRows = find(await getSummary(rowsQ(), conn));
      const recOf = (c) => ({ status: c.row.status, cancelled: Boolean(c.row.cancelled), total: c.row.total, paid: c.row.paid, date: c.row.date, bols: c.bols.map((b) => ({ arrival: b.arrival })) });
      for (const c of cases) {
        const sql = offRows.get(c.row.id);
        const want = R.overdueOf(recOf(c), off, today);
        near(sql.odAmount, want.amount, `off ${c.key} amount`);
        assert.equal(sql.odDays, want.days, `off ${c.key} days`);
        assert.equal(sql.odKind, KIND_OF[want.kind], `off ${c.key} kind`);
        assert.ok(!('scheduleMissing' in sql));
      }

      await setRule(true);
      const on = await getDocSettings(conn);
      assert.equal(on.scheduleRule, true);
      const onRows = find(await getSummary(rowsQ(), conn));
      const listed = new Map((await listProformas({ page: 1, size: 100, q: 'zd buyer' }, conn)).proformas.filter((p) => ids.has(p.id)).map((p) => [p.id, p]));
      let usd = 0;
      for (const c of cases) {
        const full = await getProforma(c.row.id, conn);
        const want = R.overdueByRule(full, on, today);
        const sql = onRows.get(c.row.id);
        near(sql.odAmount, want.amount, `on ${c.key} amount`);
        assert.equal(sql.odDays, want.days, `on ${c.key} days`);
        assert.equal(sql.odKind, KIND_OF[want.kind], `on ${c.key} kind`);
        near(sql.odAmount, c.want.amount, `on ${c.key} expected amount`);
        assert.equal(sql.odDays, c.want.days, `on ${c.key} expected days`);
        assert.equal(sql.odKind, c.want.kind, `on ${c.key} expected kind`);
        assert.equal(sql.odDue, want.amount > 0.01 ? want.due : null, `on ${c.key} due`);
        const item = listed.get(c.row.id);
        near(item.overdue.amount, want.amount, `list ${c.key} amount`);
        assert.equal(item.overdue.days, want.days, `list ${c.key} days`);
        assert.equal(item.overdue.kind, want.kind, `list ${c.key} kind`);
        assert.equal(item.overdue.noDate, want.noDate, `list ${c.key} noDate`);
        assert.equal(item.scheduleMissing, Boolean(c.missing), `list ${c.key} missing`);
        assert.equal(sql.scheduleMissing, Boolean(c.missing), `rows ${c.key} missing`);
        assert.equal(full.scheduleMissing, Boolean(c.missing));
        assert.equal(full.overdue.noDate, Boolean(c.missing));
        usd += want.amount / (Number(on.fx[c.row.currency]) > 0 ? Number(on.fx[c.row.currency]) : 1);
      }
      assert.equal(onRows.get('zds1').odKind, 'adv');
      assert.equal(onRows.get('zds4').odAmount, 0);
      assert.equal(onRows.get('zds4').scheduleMissing, true);
      const s8 = await getProforma('zds8', conn);
      assert.deepEqual(s8.schedule.map((r) => [r.bolId, r.amount, r.state]), [['zds8a', 2500, 'overdue'], ['zds8b', 7500, 'open']]);
      assert.ok(!('paymentSchedule' in s8.form));
      assert.equal(s8.paymentSchedule.length, 1);
      assert.equal((await getProforma('zds9', conn)).credit, 10000);
      assert.equal((await getProforma('zds2', conn)).payments[0].receiptStatus, 'missing');
      const total = (await getSummary({ view: 'dashboard', page: 1, q: 'zd buyer' }, conn)).totals;
      near(total.usdOverdue, usd, 'usdOverdue');
      const odOnly = [...find(await getSummary(rowsQ({ overdue: '1' }), conn)).keys()].sort();
      assert.deepEqual(odOnly, ['zds1', 'zds10', 'zds2', 'zds5', 'zds8']);

      throw new Rollback();
    });
  } catch (e) {
    if (!(e instanceof Rollback)) throw e;
  }

  for (const t of ['proformas', 'bols', 'payments', 'proforma_dues']) {
    const [{ n }] = await query(`SELECT COUNT(*) AS n FROM \`${t}\` WHERE ${t === 'proforma_dues' ? 'proforma_id' : 'id'} LIKE 'zd%'`);
    assert.equal(Number(n), 0, `${t} left rows behind`);
  }
  assert.equal((await getDocSettings()).scheduleRule, false);
});

test('payment schedule writers keep dues in step, enforce permissions and the digest is one per day', { skip }, async () => {
  const R = await import(url('../src/lib/documents/rules.js'));
  const db = await import(url('../src/lib/db.js'));
  const Q = await import(url('../src/lib/documents/queries.js'));
  const { createNotification } = await import(url('../src/lib/queries.js'));

  const today = R.todayIso();
  const d = (n) => R.addDays(today, n);
  const now = Date.now();
  const admin = { id: 'zwadmin', role: 'admin', username: 'zwadmin', displayName: 'zw admin', access: 'both' };
  const agent = { id: 'zwagent', role: 'agent', username: 'zwagent', agentCode: 'ZWAG', displayName: 'zw agent', access: 'documents' };
  const other = { id: 'zwother', role: 'agent', username: 'zwother', agentCode: 'ZWOT', displayName: 'zw other', access: 'documents' };
  const adv = { id: 'ins-1', type: 'advance', basis: 'pi_date', days: 7, percent: 30 };
  const bal = { id: 'ins-2', type: 'balance', basis: 'bl_date', days: 10, percent: 70 };
  const row = (key, o) => ({
    id: `zw${key}`, number: `zw-${key}`, issuer_id: 'zwissuer', issuer_name: 'zw issuer', buyer: `zw buyer ${key}`, date: d(-20), currency: 'USD', total: 10000, paid: 0,
    status: 'approved', cancelled: 0, expert: 'ZWAG', created_at: now, updated_at: now,
    form: JSON.stringify({ notes: '1. Payment Terms: old.\n2. keep', termsPayment: '30-70' }), ...o,
  });
  const dues = async (conn, id) => (await conn.query("SELECT `ins_id`,`bol_id`,DATE_FORMAT(`due`,'%Y-%m-%d') AS due,`gap`,`waived` FROM `proforma_dues` WHERE `proforma_id`=? ORDER BY `ins_id`,`bol_id`", [id]))[0].map((r) => ({ ...r, gap: Number(r.gap) }));

  const pool = db.getPool();
  const conn = await pool.getConnection();
  const realGetConnection = pool.getConnection;
  const realQuery = pool.query;
  const noop = async () => {};
  const held = new Proxy(conn, { get: (t, k) => (['beginTransaction', 'commit', 'rollback', 'release'].includes(k) ? noop : typeof t[k] === 'function' ? t[k].bind(t) : t[k]) });
  await conn.beginTransaction();
  pool.getConnection = async () => held;
  pool.query = (...a) => conn.query(...a);
  try {
    await conn.query('SET FOREIGN_KEY_CHECKS=0');
    const stored = await db.query("SELECT `body` FROM `presets` WHERE `kind`='setting' AND `owner`='' AND `name`='app' LIMIT 1");
    await conn.query("INSERT INTO `presets` (`id`,`kind`,`owner`,`name`,`body`) VALUES ('setting-app','setting','','app',?) ON DUPLICATE KEY UPDATE `body`=VALUES(`body`)", [JSON.stringify({ ...(stored.length ? JSON.parse(stored[0].body) : {}), scheduleRule: true })]);
    Q.resetDocSettingsCache();
    await conn.query('INSERT INTO `proformas` SET ?', [row('a', {})]);
    await conn.query('INSERT INTO `proformas` SET ?', [row('p', { status: 'pending', expert: null })]);

    await assert.rejects(Q.updateProforma(other, 'zwa', { paymentSchedule: [adv, bal] }), refused);
    await assert.rejects(Q.updateProforma(admin, 'zwa', { paymentSchedule: [{ ...adv, basis: 'arrival' }, bal] }), refused);
    await assert.rejects(Q.updateProforma(admin, 'zwa', { paymentSchedule: [adv, { ...bal, percent: 60 }] }), refused);
    await Q.updateProforma(agent, 'zwa', { paymentSchedule: [adv, bal] });
    let rec = await Q.getProforma('zwa', conn);
    assert.deepEqual(rec.paymentSchedule.map((i) => i.id), ['ins-1', 'ins-2']);
    assert.deepEqual((await dues(conn, 'zwa')).map((r) => [r.ins_id, r.due, r.gap]), [['ins-1', d(-13), 3000], ['ins-2', null, 7000]]);
    assert.equal(rec.form.notes, `1. Payment Terms: ${R.scheduleClause([adv, bal], 'USD')}.\n2. keep`);
    await Q.updateProforma(admin, 'zwa', { form: { notes: '1. Payment Terms: stale.\n2. keep', termsPayment: '30-70' } });
    assert.equal((await Q.getProforma('zwa', conn)).form.notes, `1. Payment Terms: ${R.scheduleClause([adv, bal], 'USD')}.\n2. keep`);
    assert.equal(rec.overdue.amount, 3000);
    await Q.updateProforma(agent, 'zwa', { paymentSchedule: [adv, bal] });
    const log = await Q.listProformaChanges('zwa', conn);
    assert.equal(log.filter((c) => c.field === 'paymentSchedule').length, 1);

    await assert.rejects(Q.updateProforma(agent, 'zwa', { paymentSchedule: [{ ...adv, waived: { by: 'x', at: 1 } }, bal] }), refused);
    await Q.updateProforma(admin, 'zwa', { paymentSchedule: [{ ...adv, waived: { by: 'forged', at: 1 } }, bal] });
    rec = await Q.getProforma('zwa', conn);
    assert.equal(rec.paymentSchedule[0].waived.by, 'zw admin');
    assert.equal((await dues(conn, 'zwa'))[0].waived, 0);
    assert.equal(rec.overdue.amount, 3000);
    assert.equal(rec.form.notes, `1. Payment Terms: ${R.scheduleClause([adv, bal], 'USD')}.\n2. keep`);
    await Q.updateProforma(admin, 'zwa', { paymentSchedule: [adv, bal] });

    await assert.rejects(Q.addPayment(agent, 'zwa', { id: 'zwpay0', date: today, amount: 10, instalmentId: 'nope' }), refused);
    await Q.addPayment(agent, 'zwa', { id: 'zwpay1', date: today, amount: 3000, instalmentId: 'ins-1' });
    await Q.addPayment(agent, 'zwa', { id: 'zwpay2', date: today, amount: 1000, instalmentId: null });
    assert.deepEqual((await dues(conn, 'zwa')).map((r) => r.gap), [0, 7000]);
    rec = await Q.getProforma('zwa', conn);
    assert.equal(rec.credit, 1000);
    assert.equal(rec.overdue.amount, 0);
    await assert.rejects(Q.allocatePayment(other, 'zwa', 'zwpay2', 'ins-2'), refused);
    await assert.rejects(Q.allocatePayment(agent, 'zwa', 'zwpay2', 'nope'), refused);
    await Q.allocatePayment(agent, 'zwa', 'zwpay2', 'ins-2');
    assert.deepEqual((await dues(conn, 'zwa')).map((r) => r.gap), [0, 6000]);
    assert.equal((await Q.getProforma('zwa', conn)).credit, 0);
    await Q.allocatePayment(admin, 'zwa', 'zwpay2', null);
    assert.equal((await dues(conn, 'zwa'))[1].gap, 7000);
    await Q.allocatePayment(admin, 'zwa', 'zwpay2', 'ins-2');
    assert.ok((await Q.listProformaChanges('zwa', conn)).some((c) => c.field === 'payment.instalment'));

    await Q.addBol(admin, 'zwa', { id: 'zwb1', number: 'ZW-1', shipped: d(-30), quantity: 10 });
    assert.equal((await dues(conn, 'zwa'))[1].due, null);
    await Q.patchBol(admin, 'zwa', 'zwb1', { action: 'save' });
    assert.deepEqual((await dues(conn, 'zwa')).map((r) => [r.ins_id, r.bol_id, r.due]), [['ins-1', '', d(-13)], ['ins-2', 'zwb1', d(-20)]]);
    assert.equal((await Q.getProforma('zwa', conn)).overdue.amount, 6000);
    await Q.patchBol(admin, 'zwa', 'zwb1', { action: 'reopen' });
    assert.equal((await dues(conn, 'zwa'))[1].due, null);
    await Q.patchBol(admin, 'zwa', 'zwb1', { patch: { shipped: d(-2), quantity: 5 } });
    await Q.patchBol(admin, 'zwa', 'zwb1', { action: 'save' });
    assert.equal((await dues(conn, 'zwa'))[1].due, d(8));
    await Q.removeBol(admin, 'zwa', 'zwb1');
    assert.deepEqual((await dues(conn, 'zwa')).map((r) => r.bol_id), ['', '']);
    await Q.removePayment(admin, 'zwa', 'zwpay2');
    assert.equal((await dues(conn, 'zwa'))[1].gap, 7000);

    await Q.updateProforma(admin, 'zwp', { paymentSchedule: [adv, bal], total: undefined });
    assert.equal((await dues(conn, 'zwp')).length, 2);
    await Q.decideProforma(admin, 'zwp', 'approve', '', undefined);
    assert.equal((await dues(conn, 'zwp')).length, 2);

    await Q.updateProforma(agent, 'zwa', { paymentSchedule: [{ id: 'ins-1', type: 'other', basis: 'fixed_date', date: d(2), percent: 50 }, { id: 'ins-2', type: 'balance', basis: 'fixed_date', date: d(-3), percent: 50 }] });
    await Q.ensureDigest(agent);
    const [notes] = await conn.query('SELECT `id`,`for_agent`,`type`,`text`,`cust_key`,`is_read` FROM `notifications` WHERE `id`=?', [`dig-${today}-ZWAG`]);
    assert.equal(notes.length, 1);
    assert.equal(notes[0].text, '1 پرداخت نزدیک سررسید و 1 پرداخت معوق و 1 بارگذاری فیش');
    assert.deepEqual([notes[0].type, notes[0].for_agent, notes[0].cust_key], ['proforma', 'ZWAG', 'zwa']);
    await conn.query('UPDATE `notifications` SET `is_read`=1 WHERE `id`=?', [notes[0].id]);
    await createNotification({ id: notes[0].id, forAgent: 'ZWAG', type: 'proforma', custKey: 'zwa', company: 'x', text: 'again', createdAt: now, read: false }, null, true);
    const [kept] = await conn.query('SELECT `text`,`is_read` FROM `notifications` WHERE `id`=?', [notes[0].id]);
    assert.deepEqual([kept[0].text, Number(kept[0].is_read)], [notes[0].text, 1]);
    await Q.ensureDigest(other);
    assert.equal((await conn.query('SELECT 1 FROM `notifications` WHERE `id`=?', [`dig-${today}-ZWOT`]))[0].length, 0);

    await conn.query('SET FOREIGN_KEY_CHECKS=1');
    await Q.deleteProforma(admin, 'zwa', 'test');
    assert.equal((await dues(conn, 'zwa')).length, 0);
  } finally {
    await conn.rollback();
    pool.getConnection = realGetConnection;
    pool.query = realQuery;
    Q.resetDocSettingsCache();
    conn.release();
  }

  for (const t of ['proformas', 'payments', 'bols', 'proforma_dues']) {
    const [{ n }] = await db.query(`SELECT COUNT(*) AS n FROM \`${t}\` WHERE ${t === 'proforma_dues' ? 'proforma_id' : 'id'} LIKE 'zw%'`);
    assert.equal(Number(n), 0, `${t} left rows behind`);
  }
  assert.equal((await db.query("SELECT COUNT(*) AS n FROM `notifications` WHERE `for_agent` LIKE 'ZW%'"))[0].n, 0);
  assert.equal((await Q.getDocSettings()).scheduleRule, false);
});

test('list pay and ship filters match payStateOf and shipOf', { skip }, async () => {
  const R = await import(url('../src/lib/documents/rules.js'));
  const { withTransaction } = await import(url('../src/lib/db.js'));
  const { listProformas } = await import(url('../src/lib/documents/queries.js'));
  const now = Date.now();
  const today = R.todayIso();
  const row = (key, o) => ({ id: `zy${key}`, number: `zy-${key}`, issuer_id: 'zyissuer', issuer_name: 'zy', buyer: `zybuyer ${key}`, date: today, currency: 'USD', total: 1000, paid: 0, advance_pct: 30, status: 'approved', cancelled: 0, created_at: now, updated_at: now, ...o });
  const bol = (key, i, status, arrival) => ({ id: `zy${key}b${i}`, proforma_id: `zy${key}`, number: `zyb-${key}${i}`, saved: 1, status, arrival });
  const fixtures = [
    row('a'), row('b', { paid: 300 }), row('c', { paid: 100 }), row('d', { paid: 1000 }), row('e', { paid: 1200 }), row('f', { date: R.addDays(today, -100) }),
    row('g', { cancelled: 1, paid: 50 }), row('h', { status: 'pending' }), row('i', { paid: 300 }),
  ];
  const bols = [bol('b', 0, 'در حال حمل', R.addDays(today, -2)), bol('c', 0, 'رسیده به مقصد'), bol('c', 1, 'در حال حمل'), bol('d', 0, 'ترخیص شده')];
  const rollback = new Error('rollback');
  try {
    await withTransaction(async (conn) => {
      await conn.query('SET FOREIGN_KEY_CHECKS=0');
      for (const f of fixtures) await conn.query('INSERT INTO `proformas` SET ?', [f]);
      for (const b of bols) await conn.query('INSERT INTO `bols` SET ?', [b]);
      const all = (await listProformas({ page: 1, size: 100, q: 'zybuyer' }, conn)).proformas;
      const ids = async (extra) => (await listProformas({ page: 1, size: 100, q: 'zybuyer', ...extra }, conn)).proformas.map((p) => p.id).sort().join();
      const want = (pick) => all.filter(pick).map((p) => p.id).sort().join();
      assert.equal(all.length, fixtures.length);
      for (const key of R.PAY_KEYS) {
        assert.equal(await ids({ pay: key }), want((p) => R.payStateOf(p) === key), `pay ${key}`);
        assert.ok(want((p) => R.payStateOf(p) === key), `pay ${key} has a fixture`);
      }
      for (const status of [R.NO_BOL, ...R.SHIPMENT_STATUSES]) {
        assert.equal(await ids({ ship: status }), want((p) => p.ship && p.ship.status === status), `ship ${status}`);
      }
      assert.equal(await ids({ pay: 'none,paid' }), want((p) => ['none', 'paid'].includes(R.payStateOf(p))));
      throw rollback;
    });
  } catch (e) {
    if (e !== rollback) throw e;
  }
});
