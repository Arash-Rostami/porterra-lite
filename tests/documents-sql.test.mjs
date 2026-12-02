import { test, after } from 'node:test';
import assert from 'node:assert/strict';

const enabled = process.env.DOCS_DB_TEST === '1';
const skip = enabled ? false : 'set DOCS_DB_TEST=1 to run against the local MySQL';
const url = (p) => new URL(p, import.meta.url).href;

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
