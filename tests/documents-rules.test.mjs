import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import * as R from '../src/lib/documents/rules.js';
import * as D from '../src/lib/documents/docs.js';

const refused = { code: 'VALIDATION' };
const SETTINGS = { advDays: 7, balDays: 60, fx: { USD: 1 } };
const TODAY = '2026-06-30';
const manager = { role: 'manager' };
const agent = { role: 'agent' };

describe('calcTotals', () => {
  const items = [{ quantity: 2, price: 10.5 }, { quantity: 3, price: 1 }];

  test('line is quantity x price and freight is added where the incoterm shows it', () => {
    assert.deepEqual(R.calcTotals(items, 'CFR', 5, false), { subtotal: 24, freight: 5, total: 29 });
  });

  test('FOB and lump sum hide freight', () => {
    assert.deepEqual(R.calcTotals(items, 'FOB', 5, false), { subtotal: 24, freight: 0, total: 24 });
    assert.deepEqual(R.calcTotals(items, 'CIF', 5, true), { subtotal: 24, freight: 0, total: 24 });
  });

  test('negative freight is ignored and an unknown incoterm behaves like CFR', () => {
    assert.equal(R.calcTotals(items, 'CFR', -5, false).freight, 0);
    assert.equal(R.calcTotals(items, 'NOPE', 5, false).total, 29);
  });

  test('totals are rounded to cents', () => {
    assert.equal(R.calcTotals([{ quantity: 1, price: 0.1 }, { quantity: 1, price: 0.2 }], 'FOB', 0, false).total, 0.3);
  });

  test('9e13 is allowed and anything above is refused', () => {
    assert.equal(R.calcTotals([{ quantity: 9e13, price: 1 }], 'FOB', 0, false).total, 9e13);
    assert.throws(() => R.calcTotals([{ quantity: 1e14, price: 1 }], 'FOB', 0, false), refused);
    assert.throws(() => R.calcTotals([{ quantity: 9e13, price: 1 }], 'CFR', 1e14, false), refused);
  });
});

describe('incotermConfig and bolTransportOptions', () => {
  test('config follows the incoterm', () => {
    assert.equal(R.incotermConfig('FOB').showFreight, false);
    assert.equal(R.incotermConfig('CIF').showFreight, true);
    assert.deepEqual([R.incotermConfig('CIF', true).showFreight, R.incotermConfig('CIF', true).basis], [false, 'CIF']);
    assert.equal(R.incotermConfig('FOB', true).basis, 'FOB');
    assert.equal(R.incotermConfig('NOPE').totalLabel, 'Total CFR');
  });

  test('transport options start with the incoterm own list, without duplicates', () => {
    assert.deepEqual(R.bolTransportOptions({ incoterm: 'FOB' }, '').slice(0, 1), ['OCEAN FREIGHT']);
    assert.deepEqual(R.bolTransportOptions({ incoterm: 'CIF' }, '').slice(0, 2), ['OCEAN FREIGHT (FCL)', 'OCEAN FREIGHT (LCL)']);
    assert.deepEqual(R.bolTransportOptions({ incoterm: 'FCA' }, '').slice(0, 3), ['RAILWAY', 'ROAD / TRUCK', 'AIR FREIGHT']);
    const list = R.bolTransportOptions({ incoterm: 'EXW' }, '');
    assert.equal(new Set(list).size, list.length);
  });

  test('a stored custom transport stays selectable', () => {
    const list = R.bolTransportOptions({ incoterm: 'FOB', transport: 'PIPELINE' }, 'DRONE', ['SLED']);
    for (const t of ['PIPELINE', 'DRONE', 'SLED']) assert.ok(list.includes(t));
  });
});

describe('convertPayment', () => {
  test('same currency stores rate 1 and no conversion', () => {
    assert.deepEqual(R.convertPayment('EUR', 250.456, 'EUR', 7), { amount: 250.46, original: 250.46, currency: 'EUR', rate: 1 });
  });

  test('USD payment into EUR proforma converts through the USD leg', () => {
    assert.deepEqual(R.convertPayment('EUR', 92, 'USD', undefined), { amount: 84.64, original: 92, currency: 'USD', rate: 1 });
  });

  test('foreign payment into USD proforma divides by the currency rate', () => {
    const r = R.convertPayment('USD', 3672.5, 'AED', undefined);
    assert.equal(r.amount, 1000);
    assert.equal(r.rate, 3.6725);
  });

  test('cross currency goes AED -> USD -> EUR', () => {
    assert.equal(R.convertPayment('EUR', 3672.5, 'AED', undefined).amount, 920);
  });

  test('an explicit rate wins and unlocks an unknown currency', () => {
    assert.deepEqual(R.convertPayment('USD', 100, 'EUR', 0.5), { amount: 200, original: 100, currency: 'EUR', rate: 0.5 });
    assert.equal(R.convertPayment('USD', 10, 'XYZ', 2).amount, 5);
  });

  test('unknown currencies without a rate are refused', () => {
    assert.throws(() => R.convertPayment('USD', 10, 'XYZ', undefined), refused);
    assert.throws(() => R.convertPayment('XYZ', 10, 'USD', 1), refused);
  });

  test('empty, zero or cent-rounding-to-zero amounts are refused', () => {
    assert.throws(() => R.convertPayment('USD', '', 'USD'), refused);
    assert.throws(() => R.convertPayment('USD', 0, 'USD'), refused);
    assert.throws(() => R.convertPayment('USD', 0.004, 'USD'), refused);
    assert.throws(() => R.convertPayment('USD', 0.01, 'AED', 1e9), refused);
  });

  test('absurd cross-currency amounts are refused', () => {
    assert.throws(() => R.convertPayment('USD', 1e14, 'EUR', 1), refused);
    assert.throws(() => R.convertPayment('USD', 1e13, 'EUR', 1e-6), refused);
  });
});

describe('advPctOf', () => {
  test('explicit advance percent wins, even zero', () => {
    assert.equal(R.advPctOf(30, '20-80'), 30);
    assert.equal(R.advPctOf('30', '20-80'), 30);
    assert.equal(R.advPctOf(0, '20-80'), 0);
  });

  test('terms in the 20-80 form are parsed when no explicit value exists', () => {
    assert.equal(R.advPctOf(undefined, '20-80'), 20);
    assert.equal(R.advPctOf(null, '20 - 80'), 20);
    assert.equal(R.advPctOf('', '50-50'), 50);
  });

  test('garbage gives 0', () => {
    assert.equal(R.advPctOf(undefined, '100% Thirty days after BL date.'), 0);
    assert.equal(R.advPctOf(null, 'abc'), 0);
    assert.equal(R.advPctOf(undefined, undefined), 0);
  });
});

describe('overdueOf', () => {
  const rec = (o) => ({ status: 'approved', cancelled: false, total: 1000, paid: 0, advancePct: 0, ...o });
  const ZERO = { amount: 0, days: 0, due: '', kind: '', noDate: false };

  test('advance-only overdue', () => {
    const r = R.overdueOf(rec({ date: '2026-06-10', advancePct: 30, balanceDue: '2026-12-01' }), SETTINGS, TODAY);
    assert.deepEqual(r, { amount: 300, days: 13, due: '2026-06-17', kind: 'پیش‌پرداخت', noDate: false });
  });

  test('the due day itself is not overdue', () => {
    assert.deepEqual(R.overdueOf(rec({ date: '2026-06-23', advancePct: 30, balanceDue: '2026-12-01' }), SETTINGS, TODAY), ZERO);
  });

  test('balance-only overdue', () => {
    const r = R.overdueOf(rec({ date: '2026-03-01' }), SETTINGS, TODAY);
    assert.deepEqual(r, { amount: 1000, days: 61, due: '2026-04-30', kind: 'مانده', noDate: false });
  });

  test('both overdue sums the amounts and keeps the longest delay', () => {
    const r = R.overdueOf(rec({ date: '2026-03-01', advancePct: 20 }), SETTINGS, TODAY);
    assert.deepEqual(r, { amount: 1000, days: 114, due: '2026-03-08', kind: 'پیش‌پرداخت + مانده', noDate: false });
  });

  test('balance due follows the latest BOL arrival, then rec.arrival, and balanceDue overrides both', () => {
    const base = { date: '2026-03-01', bols: [{ arrival: '2026-06-10' }, { arrival: '2026-06-20' }, { arrival: null }], arrival: '2026-06-15' };
    const viaBol = R.overdueOf(rec(base), SETTINGS, TODAY);
    assert.deepEqual([viaBol.days, viaBol.due], [10, '2026-06-20']);
    const viaRec = R.overdueOf(rec({ ...base, bols: [] }), SETTINGS, TODAY);
    assert.deepEqual([viaRec.days, viaRec.due], [15, '2026-06-15']);
    const overridden = R.overdueOf(rec({ ...base, balanceDue: '2026-06-25' }), SETTINGS, TODAY);
    assert.deepEqual([overridden.days, overridden.due], [5, '2026-06-25']);
  });

  test('fully paid, cancelled and not approved are all zero', () => {
    assert.deepEqual(R.overdueOf(rec({ date: '2026-03-01', paid: 1000 }), SETTINGS, TODAY), ZERO);
    assert.deepEqual(R.overdueOf(rec({ date: '2026-03-01', cancelled: true }), SETTINGS, TODAY), ZERO);
    assert.deepEqual(R.overdueOf(rec({ date: '2026-03-01', status: 'pending' }), SETTINGS, TODAY), ZERO);
    assert.deepEqual(R.overdueOf(rec({ date: '2026-03-01', status: 'rejected' }), SETTINGS, TODAY), ZERO);
  });

  test('a missing date is flagged noDate with nothing overdue', () => {
    assert.deepEqual(R.overdueOf(rec({ date: '' }), SETTINGS, TODAY), { ...ZERO, noDate: true });
    assert.deepEqual(R.overdueOf(rec({ date: null }), SETTINGS, TODAY), { ...ZERO, noDate: true });
  });
});

describe('stageOf', () => {
  const approved = (o) => ({ status: 'approved', cancelled: false, total: 100, paid: 0, bols: [], ...o });

  test('rejected, cancelled and pending', () => {
    assert.equal(R.stageOf({ status: 'rejected' }), 'rej');
    assert.equal(R.stageOf(approved({ cancelled: true })), 'rej');
    assert.equal(R.stageOf({ status: 'pending' }), 'pend');
  });

  test('approved records move through payment and shipment stages', () => {
    assert.equal(R.stageOf(approved({})), 'noadv');
    assert.equal(R.stageOf(approved({ paid: 10 })), 'adv');
    assert.equal(R.stageOf(approved({ bols: [{ saved: true, status: 'در حال حمل' }] })), 'ship');
    assert.equal(R.stageOf(approved({ bols: [{ saved: true, status: 'رسیده به مقصد' }] })), 'arr');
    assert.equal(R.stageOf(approved({ bols: [{ saved: true, status: 'ترخیص شده' }] })), 'arr');
  });

  test('unsaved BOLs do not count and a fully paid record is done', () => {
    assert.equal(R.stageOf(approved({ bols: [{ saved: false, status: 'ترخیص شده' }] })), 'noadv');
    assert.equal(R.stageOf(approved({ paid: 100, bols: [{ saved: true, status: 'ترخیص شده' }] })), 'done');
    assert.equal(R.stageOf(approved({ total: 0, paid: 0 })), 'noadv');
  });
});

describe('decisions', () => {
  test('deciders only', () => {
    for (const role of ['manager', 'admin', 'developer']) assert.equal(R.canDecide({ role }), true);
    assert.equal(R.canDecide(agent), false);
    assert.equal(R.canDecide(null), false);
    assert.throws(() => R.decide({ status: 'pending' }, 'approve', '', agent), refused);
  });

  test('payment removal rule', () => {
    const own = { recordedBy: 'u1', hasReceipt: false };
    const user = { id: 'u1', role: 'agent' };
    for (const role of ['manager', 'admin', 'developer']) assert.equal(R.canRemovePayment({ id: 'x', role }, { recordedBy: 'u1', hasReceipt: true }, false), true);
    assert.equal(R.canRemovePayment(user, own, true), true);
    assert.equal(R.canRemovePayment(user, own, false), false);
    const now = 10_000_000;
    const fresh = { ...own, createdAt: now - 14 * 60 * 1000 };
    const old = { ...own, createdAt: now - 16 * 60 * 1000 };
    assert.equal(R.canRemovePayment(user, fresh, false, { cancelOnly: true, now }), true);
    assert.equal(R.canRemovePayment(user, old, false, { cancelOnly: true, now }), false);
    assert.equal(R.canRemovePayment(user, fresh, false, { now }), false);
    assert.equal(R.canRemovePayment(user, { ...fresh, hasReceipt: true }, false, { cancelOnly: true, now }), false);
    assert.equal(R.canRemovePayment({ id: 'u2', role: 'agent' }, fresh, false, { cancelOnly: true, now }), false);
    assert.equal(R.canRemovePayment(null, fresh, false, { cancelOnly: true, now }), false);
    assert.equal(R.canRemovePayment(user, { ...own, hasReceipt: true }, true), false);
    assert.equal(R.canRemovePayment({ id: 'u2', role: 'agent' }, own, true), false);
    assert.equal(R.canRemovePayment(null, own, true), false);
  });

  test('approve and reject results', () => {
    assert.deepEqual(R.decide({ status: 'pending' }, 'approve', '', manager), { status: 'approved', rejectReason: null });
    assert.deepEqual(R.decide({ status: 'pending' }, 'reject', '  no stock ', manager), { status: 'rejected', rejectReason: 'no stock' });
    assert.deepEqual(R.decide({ status: 'rejected' }, 'approve', '', manager), { status: 'approved', rejectReason: null });
  });

  test('reject needs a reason', () => {
    assert.throws(() => R.decide({ status: 'pending' }, 'reject', '   ', manager), refused);
    assert.throws(() => R.decide({ status: 'pending' }, 'reject', undefined, manager), refused);
  });

  test('approved is final and cancelled cannot be decided', () => {
    assert.throws(() => R.decide({ status: 'approved' }, 'reject', 'x', manager), refused);
    assert.throws(() => R.decide({ status: 'approved' }, 'approve', '', manager), refused);
    assert.throws(() => R.decide({ status: 'pending', cancelled: true }, 'approve', '', manager), refused);
  });

  test('editing resets a decision except on approved records', () => {
    assert.deepEqual(R.editDecision({ status: 'approved' }), {});
    const reset = { status: 'pending', rejectReason: null, decidedBy: null, decidedAt: null };
    assert.deepEqual(R.editDecision({ status: 'rejected' }), reset);
    assert.deepEqual(R.editDecision({ status: 'pending' }), reset);
  });

  test('deleting needs a reason and approved ones need a decider', () => {
    assert.throws(() => R.assertDeletable({ status: 'pending' }, agent, ''), refused);
    assert.throws(() => R.assertDeletable({ status: 'pending' }, manager, '   '), refused);
    assert.throws(() => R.assertDeletable({ status: 'approved' }, agent, 'dup'), refused);
    assert.doesNotThrow(() => R.assertDeletable({ status: 'approved' }, manager, 'dup'));
    assert.doesNotThrow(() => R.assertDeletable({ status: 'pending' }, agent, 'dup'));
  });

  test('live operations need an approved, non-cancelled record', () => {
    assert.throws(() => R.assertLive({ status: 'pending' }), refused);
    assert.throws(() => R.assertLive({ status: 'approved', cancelled: true }), refused);
    assert.doesNotThrow(() => R.assertLive({ status: 'approved' }));
    assert.throws(() => R.assertEditable({ cancelled: true }), refused);
  });
});

describe('BOL rules', () => {
  test('save marks saved and keeps the first draft-sent time', () => {
    assert.deepEqual(R.bolSave({ draftSentAt: null }, 5), { saved: true, draftSentAt: 5 });
    assert.deepEqual(R.bolSave({ draftSentAt: 3 }, 5), { saved: true, draftSentAt: 3 });
  });

  test('reopen only clears saved', () => {
    assert.deepEqual(R.bolReopen(), { saved: false });
    assert.throws(() => R.assertBolOpen({ saved: true }), refused);
    assert.doesNotThrow(() => R.assertBolOpen({ saved: false }));
  });

  test('draft approval needs a saved BOL, un-approval does not', () => {
    assert.throws(() => R.bolDraftApproval({ saved: false }, true, 'u1', 9), refused);
    assert.deepEqual(R.bolDraftApproval({ saved: true }, true, 'u1', 9), { draftApprovedAt: 9, draftApprovedBy: 'u1' });
    assert.deepEqual(R.bolDraftApproval({ saved: false }, false, 'u1', 9), { draftApprovedAt: null, draftApprovedBy: null });
  });

  test('only the bol image needs an approved draft', () => {
    assert.throws(() => R.assertOwnerWritable('bol', { status: 'approved', cancelled: false, draftApproved: false }, true, 'bol'), refused);
    assert.doesNotThrow(() => R.assertOwnerWritable('bol', { status: 'approved', cancelled: false, draftApproved: true }, true, 'bol'));
    for (const kind of ['ci', 'pl', 'coo', 'insurance', 'inspection', 'other']) assert.doesNotThrow(() => R.assertOwnerWritable('bol', { status: 'approved', cancelled: false, draftApproved: false }, true, kind));
    assert.throws(() => R.assertOwnerWritable('bol', { status: 'pending', cancelled: false, draftApproved: false }, true, 'ci'), refused);
    assert.throws(() => R.assertOwnerWritable('bol', { status: 'approved', cancelled: true, draftApproved: true }, true, 'other'), refused);
    assert.throws(() => R.assertOwnerWritable('payment', { status: 'pending' }, true, 'receipt'), refused);
    assert.doesNotThrow(() => R.assertOwnerWritable('issuer', { status: 'pending' }, true, 'logo'));
  });

  test('multi kinds are the document kinds, the single slots are not', () => {
    for (const k of ['ci', 'pl', 'coo', 'insurance', 'inspection', 'other']) assert.equal(R.isMultiKind(k), true);
    for (const k of ['logo', 'stamp', 'receipt', 'approved', 'bol']) assert.equal(R.isMultiKind(k), false);
  });

  test('shippedOf sums saved BOL quantities against the item total', () => {
    const rec = { items: [{ quantity: 30, unit: 'MT' }, { quantity: 10.5, unit: 'MT' }], bols: [{ saved: true, quantity: 20 }, { saved: false, quantity: 5 }, { saved: false, quantity: null }] };
    assert.deepEqual(R.shippedOf(rec), { shipped: 20, total: 40.5, unit: 'MT' });
    assert.deepEqual(R.shippedOf({ items: [], bols: [] }), { shipped: 0, total: 0, unit: '' });
    assert.deepEqual(R.shippedOf({}), { shipped: 0, total: 0, unit: '' });
    assert.equal(R.shippedOf({ items: [{ quantity: 40, unit: 'MT' }], bols: [{ saved: true, quantity: null }] }).shipped, null);
  });
});

describe('bol documents', () => {
  test('bolDocState counts an uploaded file or a saved copy, the image only as a file', () => {
    assert.deepEqual(D.bolDocState({}), { ci: false, pl: false, image: false });
    assert.deepEqual(D.bolDocState({ files: [{ kind: 'ci' }], copies: { pl: 2 }, image: { id: 'a' } }), { ci: true, pl: true, image: true });
    assert.deepEqual(D.bolDocState({ files: [{ kind: 'coo' }], copies: { ci: 0 } }), { ci: false, pl: false, image: false });
  });

  test('filesOf joins the proforma and BOL files', () => {
    assert.deepEqual(D.filesOf({ files: [{ id: 1 }], bols: [{ files: [{ id: 2 }] }, {}] }).map((f) => f.id), [1, 2]);
  });
});

describe('print keys', () => {
  test('manager-only keys are a subset of the print whitelist', () => {
    for (const k of R.MANAGER_PRINT_KEYS) assert.ok(R.PRINT_FORM_KEYS.includes(k));
    assert.equal(new Set(R.PRINT_FORM_KEYS).size, R.PRINT_FORM_KEYS.length);
  });
});

describe('mergeSettings', () => {
  test('USD is always 1 and invalid rates are ignored', () => {
    const s = R.mergeSettings({ fx: { USD: 5, AED: 4, EUR: -1, GBP: 'x', XXX: '3' } });
    assert.equal(s.fx.USD, 1);
    assert.equal(s.fx.AED, 4);
    assert.equal(s.fx.EUR, R.FX_DEFAULT.EUR);
    assert.equal(s.fx.GBP, R.FX_DEFAULT.GBP);
    assert.equal(s.fx.XXX, 3);
    assert.equal(R.FX_DEFAULT.AED, 3.6725);
  });

  test('0 or missing days fall back to 7 and 60, and values are clamped', () => {
    assert.deepEqual(
      [R.mergeSettings({ advDays: 0, balDays: 0 }).advDays, R.mergeSettings({ advDays: 0, balDays: 0 }).balDays],
      [7, 60],
    );
    assert.deepEqual([R.mergeSettings(null).advDays, R.mergeSettings(null).balDays], [7, 60]);
    assert.equal(R.mergeSettings({ advDays: 14 }).advDays, 14);
    assert.equal(R.mergeSettings({ balDays: '30' }).balDays, 30);
    assert.equal(R.mergeSettings({ advDays: 99999 }).advDays, 3650);
    assert.equal(R.mergeSettings({ balDays: -5 }).balDays, 0);
  });

  test('transport modes keep only non-empty strings', () => {
    assert.deepEqual(R.mergeSettings({ transportModes: ['A', '', 3, null, 'B'] }).transportModes, ['A', 'B']);
    assert.deepEqual(R.mergeSettings({ transportModes: 'A' }).transportModes, []);
  });
});

describe('dates and money helpers', () => {
  test('isIsoDate accepts only real calendar dates', () => {
    assert.equal(R.isIsoDate('2028-02-29'), true);
    for (const bad of ['2026-02-29', '2026-04-31', '2026-13-01', '2026-1-1', '20260101', 20260101, null, undefined]) assert.equal(R.isIsoDate(bad), false);
  });

  test('addDays crosses month, year and leap boundaries', () => {
    assert.equal(R.addDays('2026-01-31', 1), '2026-02-01');
    assert.equal(R.addDays('2026-12-31', 1), '2027-01-01');
    assert.equal(R.addDays('2028-02-28', 1), '2028-02-29');
    assert.equal(R.addDays('2026-03-01', -1), '2026-02-28');
    assert.equal(R.addDays('2026-03-01', 60), '2026-04-30');
  });

  test('daysBetween is signed and boundary-safe', () => {
    assert.equal(R.daysBetween('2026-01-31', '2026-03-01'), 29);
    assert.equal(R.daysBetween('2025-12-31', '2026-01-01'), 1);
    assert.equal(R.daysBetween('2026-01-02', '2026-01-01'), -1);
    assert.equal(R.daysBetween('2028-02-28', '2028-03-01'), 2);
    assert.equal(R.daysBetween('2026-06-30', '2026-06-30'), 0);
  });

  test('remainingBalance and round2', () => {
    assert.equal(R.remainingBalance(0.3, 0.1), 0.2);
    assert.equal(R.remainingBalance('1000', '250.5'), 749.5);
    assert.equal(R.round2(0.1 + 0.2), 0.3);
    assert.equal(R.round2(12.345678), 12.35);
  });
});

describe('stage 1 rules', () => {
  test('assertPaymentDate allows today and tomorrow, refuses later', () => {
    R.assertPaymentDate('2026-12-01', '2026-12-01');
    R.assertPaymentDate('2026-12-02', '2026-12-01');
    assert.throws(() => R.assertPaymentDate('2026-12-03', '2026-12-01'), refused);
  });

  test('defaultExpert is the creator key for every role', () => {
    assert.equal(R.defaultExpert({ role: 'agent', agentCode: 'FARNAZ', username: 'f' }), 'FARNAZ');
    assert.equal(R.defaultExpert({ role: 'manager', username: 'mgr' }), 'mgr');
    assert.equal(R.defaultExpert({ role: 'admin', username: 'root' }), 'root');
    assert.equal(R.defaultExpert(null), null);
  });

  test('sheetTotals: CPT keeps freight as its own row and the total', () => {
    const t = R.sheetTotals({ incoterm: 'CPT', freight: 1000, total: 54000, form: {} });
    assert.equal(t.freight, 1000);
    assert.equal(t.total, 54000);
    assert.equal(t.subtotal, 53000);
  });

  test('sheetTotals: FOB and lump sum hide freight', () => {
    assert.equal(R.sheetTotals({ incoterm: 'FOB', freight: 1000, total: 53000, form: {} }).freight, 0);
    assert.equal(R.sheetTotals({ incoterm: 'CPT', freight: 1000, total: 53000, form: { lumpSum: true } }).freight, 0);
  });

  test('sheetTotals: zero or empty freight behaves like a lump sum', () => {
    for (const freight of [0, null, undefined, -5]) {
      const t = R.sheetTotals({ incoterm: 'CPT', freight, total: 53000, form: {} });
      assert.equal(t.cfg.showFreight, false);
      assert.equal(t.cfg.basis, 'CPT');
      assert.equal(t.freight, 0);
    }
  });

  test('sheetTotals: empty incoterm with zero freight keeps a non-empty basis', () => {
    for (const incoterm of [null, '', undefined]) {
      assert.ok(R.sheetTotals({ incoterm, freight: 0, total: 100, form: {} }).cfg.basis);
    }
  });

  test('packing list number falls back to the invoice number, then the proforma number', () => {
    const pl = D.docType('pl');
    assert.equal(D.plNumber({ plNo: 'PL-1', ciNo: 'CI-1' }), 'PL-1');
    assert.equal(D.plNumber({ ciNo: 'CI-1' }), 'CI-1-PL');
    assert.equal(D.docNumber(pl, { number: 'SP-1' }, {}), 'SP-1');
  });

  test('mergeSettings: receipt is required unless explicitly switched off', () => {
    assert.equal(R.mergeSettings({}).receiptRequired, true);
    assert.equal(R.mergeSettings(null).receiptRequired, true);
    assert.equal(R.mergeSettings({ receiptRequired: false }).receiptRequired, false);
  });

  test('canAmend is admin and developer only', () => {
    assert.equal(R.canAmend({ role: 'admin' }), true);
    assert.equal(R.canAmend({ role: 'developer' }), true);
    assert.equal(R.canAmend({ role: 'manager' }), false);
    assert.equal(R.canAmend({ role: 'agent' }), false);
    assert.equal(R.canAmend(null), false);
  });

  test('diffProforma logs real changes only', () => {
    const base = { number: 'P1', date: '2026-01-01', total: 100, form: { lumpSum: undefined, hs: '0801' }, items: [{ name: 'A', quantity: 2, price: 5 }] };
    assert.deepEqual(R.diffProforma(base, { ...base, form: { lumpSum: false, hs: '0801' } }), []);
    const changed = R.diffProforma(base, { ...base, total: 120, form: { hs: '801' }, items: [{ name: 'A', quantity: 3, price: 5 }, { name: 'B', quantity: 1 }] });
    const fields = changed.map((c) => c.field);
    assert.ok(fields.includes('total'));
    assert.ok(fields.includes('form.hs'));
    assert.ok(fields.includes('items.0.quantity'));
    assert.ok(fields.includes('items.1'));
  });

  test('assertCopyAllowed follows the print page rules', () => {
    const rec = (over) => ({ status: 'approved', cancelled: false, bols: [{ id: 'b1' }], ...over });
    assert.doesNotThrow(() => R.assertCopyAllowed(rec({ status: 'pending' }), 'pi', ''));
    assert.throws(() => R.assertCopyAllowed(rec({ status: 'pending' }), 'ci', 'b1'), /VALIDATION/);
    assert.throws(() => R.assertCopyAllowed(rec({ cancelled: true }), 'pi', ''), /VALIDATION/);
    assert.throws(() => R.assertCopyAllowed(rec(), 'ci', 'other'), /VALIDATION/);
    assert.throws(() => R.assertCopyAllowed(rec(), 'xx', ''), /VALIDATION/);
    for (const doc of ['ci', 'pl', 'bol']) assert.doesNotThrow(() => R.assertCopyAllowed(rec(), doc, 'b1'));
  });

  test('copyName and copy limits', () => {
    assert.equal(D.copyName(D.docType('ci'), 'INV 1/2', 3), 'Invoice_INV_1_2_v3.pdf');
    assert.equal(R.MAX_COPY_VERSIONS, 50);
    assert.equal(R.MAX_COPY_BYTES, 6 * 1024 * 1024);
  });
});

describe('CI and PL forms', () => {
  const rec = {
    number: 'SP-KBG301126-06', issuerName: 'SUNPRO', currency: 'USD', incoterm: 'CPT', destination: 'TEHRAN', freight: 13000, total: 53000, form: {},
    consigneeId: 'c1', consigneeName: 'TEB PLASTIC', consigneeNationalId: '1700', consigneePostal: '1664634611', consigneePhone: '02122883618',
    items: [{ name: 'T438G', quantity: 40, unit: 'MT', price: 1000, hs: '70191100', grossWeight: 41600 }],
    bols: [{ id: 'b1' }],
  };
  const full = { id: 'b1', shipped: '2026-10-14', quantity: null };

  test('defaults: number keeps hyphens, date follows loading, incoterm carries the destination', () => {
    const ci = D.ciDefaults(rec, full, '2026-12-01');
    assert.equal(ci.no, 'SP-KBG301126-06');
    assert.equal(ci.date, '2026-10-14');
    assert.equal(D.ciDefaults(rec, { id: 'b1' }, '2026-12-01').date, '2026-12-01');
    assert.equal(ci.incoterm, 'CPT TEHRAN');
    assert.equal(ci.consignee.phone, '02122883618');
    assert.equal(ci.consignee.commercialCode, '');
  });

  test('a second BOL does not reuse the proforma number already taken by the first', () => {
    const two = { ...rec, bols: [{ id: 'b1', ciNo: rec.number }, { id: 'b2' }] };
    assert.equal(D.ciDefaults(two, { id: 'b2' }, '2026-12-01').no, `${rec.number}-2`);
    assert.equal(D.ciDefaults(two, two.bols[0], '2026-12-01').no, rec.number);
  });

  test('items and freight follow the BOL quantity; totals show goods, freight and total', () => {
    const whole = D.ciDefaults(rec, full, '2026-12-01');
    const t = R.sheetTotals(rec, whole);
    assert.deepEqual([t.subtotal, t.freight, t.total], [40000, 13000, 53000]);
    const half = D.ciDefaults(rec, { ...full, quantity: 20 }, '2026-12-01');
    assert.equal(half.items[0].quantity, 20);
    assert.deepEqual([R.sheetTotals(rec, half).subtotal, R.sheetTotals(rec, half).freight, R.sheetTotals(rec, half).total], [20000, 6500, 26500]);
  });

  test('lump sum or an incoterm without freight hides the freight line', () => {
    const ci = { ...D.ciDefaults(rec, full, '2026-12-01'), freight: 500 };
    assert.equal(R.sheetTotals({ ...rec, form: { lumpSum: true } }, ci).freight, 0);
    assert.equal(R.sheetTotals({ ...rec, incoterm: 'FOB' }, ci).total, 40000);
    assert.equal(R.sheetTotals(rec, ci).total, 40500);
  });

  test('packing list defaults: number, HS, net from MT, gross from the proforma', () => {
    const ci = D.ciDefaults(rec, full, '2026-12-01');
    const pl = D.plDefaults(rec, full, ci);
    assert.equal(pl.no, 'SP-KBG301126-06-PL');
    assert.equal(pl.ciNo, ci.no);
    assert.equal(pl.date, ci.date);
    assert.equal(pl.hs, '70191100');
    assert.deepEqual([pl.items[0].netWeight, pl.items[0].grossWeight], [40000, 41600]);
    assert.deepEqual(D.plTotals(pl), { quantity: 40, net: 40000, gross: 41600 });
    assert.equal(D.plDefaults(rec, { ...full, quantity: 20 }, D.ciDefaults(rec, { ...full, quantity: 20 }, 't')).items[0].netWeight, 20000);
  });

  test('a saved form always wins over the defaults', () => {
    const bol = { ...full, docs: { ci: { no: 'CI-9', items: [] }, pl: { hs: '' } } };
    assert.equal(D.resolveForm('ci', rec, bol, 't').no, 'CI-9');
    assert.deepEqual(D.resolveForm('ci', rec, bol, 't').items, []);
    const pl = D.resolveForm('pl', rec, bol, 't');
    assert.equal(pl.no, 'CI-9-PL');
    assert.equal(pl.hs, '');
  });

  test('warnings: missing gross weight, missing HS and net total different from the invoice quantity', () => {
    const ci = D.ciDefaults(rec, full, 't');
    const pl = D.plDefaults(rec, full, ci);
    assert.deepEqual(D.docWarnings(ci, pl), []);
    assert.equal(D.docWarnings(ci, null).length, 0);
    const bad = { ...pl, hs: ' ', items: [{ ...pl.items[0], grossWeight: null, netWeight: 39000 }] };
    assert.equal(D.docWarnings(ci, bad).length, 3);
    const other = { ...ci, items: [{ ...ci.items[0], unit: 'BAG' }] };
    assert.equal(D.docWarnings(other, pl).length, 0);
  });

  test('normalizeDocForm trims, turns numbers into numbers and drops empty rows', () => {
    const out = D.normalizeDocForm('ci', {
      no: ' A-1 ', date: '', freight: '1,200.5', consignee: { name: ' X ', phone: '' },
      items: [{ name: ' Resin ', quantity: '2', unit: 'MT', price: '10.5' }, { name: '', quantity: '', unit: '', price: '' }],
    });
    assert.equal(out.no, 'A-1');
    assert.equal(out.date, null);
    assert.equal(out.freight, 1200.5);
    assert.deepEqual([out.consignee.name, out.consignee.phone, out.consignee.address], ['X', null, null]);
    assert.deepEqual(out.items, [{ name: 'Resin', quantity: 2, unit: 'MT', price: 10.5 }]);
    assert.equal(D.normalizeDocForm('pl', { items: [{ packages: '960 BAGS', netWeight: 'x' }] }).items[0].netWeight, null);
  });

  test('sameForm ignores key order and null versus missing', () => {
    assert.equal(D.sameForm({ a: 1, b: { c: 2, d: 3 } }, { b: { d: 3, c: 2 }, a: 1 }), true);
    assert.equal(D.sameForm({ a: 1 }, { a: 2 }), false);
    assert.equal(D.sameForm(undefined, null), true);
  });
});

describe('payment schedule (R-4)', () => {
  const ON = { ...SETTINGS, fx: { USD: 1, AED: 3.6725 }, scheduleRule: true };
  const sched = [
    { id: 'ins-1', type: 'advance', basis: 'pi_date', days: 7, percent: 30 },
    { id: 'ins-2', type: 'balance', basis: 'bl_date', days: 10, percent: 70 },
  ];
  const rec = (o = {}) => ({ status: 'approved', cancelled: false, currency: 'USD', total: 10000, paid: 0, date: '2026-06-01', paymentSchedule: sched, payments: [], bols: [], ...o });
  const bol = (id, o = {}) => ({ id, saved: true, shipped: '2026-06-10', quantity: null, ...o });
  const by = (rows, id) => rows.filter((r) => r.insId === id);

  test('balance waits for a saved BOL and is never overdue before it; 11 days after the BL date it is', () => {
    const before = R.scheduleOf(rec(), ON, TODAY);
    assert.deepEqual(by(before, 'ins-2').map((r) => [r.state, r.due, r.bolId]), [['waiting_event', null, null]]);
    assert.equal(by(before, 'ins-1')[0].state, 'overdue');
    const unsaved = R.scheduleOf(rec({ bols: [bol('b1', { saved: false })] }), ON, TODAY);
    assert.equal(by(unsaved, 'ins-2')[0].state, 'waiting_event');
    const late = rec({ bols: [bol('b1', { shipped: '2026-06-19' })], payments: [{ amount: 3000, instalmentId: 'ins-1' }] });
    const rows = R.scheduleOf(late, ON, TODAY);
    assert.deepEqual(by(rows, 'ins-2').map((r) => [r.state, r.due, r.gap]), [['overdue', '2026-06-29', 7000]]);
    const o = R.overdueByRule(late, ON, TODAY);
    assert.deepEqual([o.amount, o.days, o.due, o.kind, o.noDate], [7000, 1, '2026-06-29', 'مانده', false]);
    assert.equal(R.overdueByRule({ ...late, bols: [bol('b1', { shipped: '2026-06-20' })] }, ON, TODAY).amount, 0);
  });

  test('overdue never exceeds the remaining balance when payments are unlinked', () => {
    const r = rec({ paid: 9500, payments: [{ amount: 9500, instalmentId: null }] });
    assert.equal(R.overdueByRule(r, ON, TODAY).amount, 500);
  });

  test('legacy path is untouched while the switch is off', () => {
    const r = rec({ paymentSchedule: undefined });
    assert.deepEqual(R.overdueByRule(r, { ...ON, scheduleRule: false }, TODAY), R.overdueOf(r, ON, TODAY));
  });

  test('instalments split pro rata by BOL quantity, equal without quantity, last part absorbs the cent', () => {
    const two = R.scheduleOf(rec({ bols: [bol('b1', { quantity: 20 }), bol('b2', { quantity: 40, shipped: '2026-06-12' })] }), ON, TODAY);
    assert.deepEqual(by(two, 'ins-2').map((r) => [r.bolId, r.amount, r.due]), [['b1', 2333.33, '2026-06-20'], ['b2', 4666.67, '2026-06-22']]);
    const equal = R.scheduleOf(rec({ total: 100, bols: [bol('b1'), bol('b2'), bol('b3')] }), ON, TODAY);
    assert.deepEqual(by(equal, 'ins-2').map((r) => r.amount), [23.33, 23.33, 23.34]);
  });

  test('payments fill the parts of an instalment in order', () => {
    const r = rec({ bols: [bol('b1', { quantity: 1 }), bol('b2', { quantity: 1, shipped: '2026-06-12' })], payments: [{ amount: 4000, instalmentId: 'ins-2' }] });
    assert.deepEqual(by(R.scheduleOf(r, ON, TODAY), 'ins-2').map((x) => [x.allocated, x.gap]), [[3500, 0], [500, 3000]]);
  });

  test('a payment larger than its instalment carries the surplus to the next one', () => {
    const r = rec({ bols: [bol('b1')], payments: [{ amount: 1000, instalmentId: 'ins-1' }, { amount: 2900, instalmentId: 'ins-1' }] });
    const rows = R.scheduleOf(r, ON, TODAY);
    assert.deepEqual(rows.map((x) => [x.insId, x.allocated, x.gap]), [['ins-1', 3000, 0], ['ins-2', 900, 6100]]);
    assert.equal(R.creditOf(r, rows), 0);
    const split = R.scheduleOf(rec({ bols: [bol('b1', { quantity: 1 }), bol('b2', { quantity: 1 })], payments: [{ amount: 7000, instalmentId: 'ins-1' }] }), ON, TODAY);
    assert.deepEqual(split.map((x) => [x.insId, x.bolId, x.allocated]), [['ins-1', null, 3000], ['ins-2', 'b1', 3500], ['ins-2', 'b2', 500]]);
  });

  test('unshipped quantity stays as a waiting remainder and tiny amounts never go negative', () => {
    const items = [{ quantity: 60, unit: 'MT' }];
    const part = R.scheduleOf(rec({ items, bols: [bol('b1', { quantity: 20 })] }), ON, TODAY);
    assert.deepEqual(by(part, 'ins-2').map((r) => [r.bolId, r.amount, r.state, r.due]), [['b1', 2333.33, 'overdue', '2026-06-20'], [null, 4666.67, 'waiting_event', null]]);
    const all = R.scheduleOf(rec({ items, bols: [bol('b1', { quantity: 20 }), bol('b2', { quantity: 40 })] }), ON, TODAY);
    assert.deepEqual(by(all, 'ins-2').map((r) => [r.bolId, r.amount]), [['b1', 2333.33], ['b2', 4666.67]]);
    const mixed = R.scheduleOf(rec({ items, bols: [bol('b1', { quantity: 20 }), bol('b2')] }), ON, TODAY);
    assert.deepEqual(by(mixed, 'ins-2').map((r) => [r.bolId, r.amount]), [['b1', 2333.33], ['b2', 4666.67]]);
  });

  test('2.5 USD short is a minor gap, not overdue; waived and paid win in the spec order', () => {
    const r = rec({ paymentSchedule: [{ id: 'a', type: 'balance', basis: 'fixed_date', date: '2026-06-01', percent: 100 }], payments: [{ amount: 9997.5, instalmentId: 'a' }] });
    const [row] = R.scheduleOf(r, ON, TODAY);
    assert.equal(row.state, 'minor_gap');
    assert.ok(R.isMinorGap(row));
    assert.equal(R.overdueByRule(r, ON, TODAY).amount, 0);
    const waived = R.scheduleOf({ ...r, paymentSchedule: [{ ...r.paymentSchedule[0], waived: { by: 'x', at: 1 } }] }, ON, TODAY)[0];
    assert.equal(waived.state, 'waived');
    assert.equal(R.scheduleOf({ ...r, payments: [{ amount: 10000, instalmentId: 'a' }] }, ON, TODAY)[0].state, 'paid');
    const aed = R.scheduleOf({ ...r, currency: 'AED', total: 3672.5 * 1.1, payments: [] }, ON, TODAY)[0];
    assert.equal(aed.state, 'overdue');
  });

  test('missing schedule is flagged for approved live records only and is never overdue', () => {
    const none = rec({ paymentSchedule: undefined, total: 500 });
    assert.equal(R.missingScheduleOf(none), true);
    const o = R.overdueByRule(none, ON, TODAY);
    assert.deepEqual([o.amount, o.noDate], [0, true]);
    assert.equal(R.missingScheduleOf({ ...none, status: 'pending' }), false);
    assert.equal(R.missingScheduleOf({ ...none, cancelled: true }), false);
    assert.equal(R.missingScheduleOf(rec({ paymentSchedule: [{ id: 'a', type: 'balance', basis: 'bl_date', percent: 100 }] })), true);
    assert.equal(R.missingScheduleOf(rec()), false);
  });

  test('credit is unallocated payments plus overpayment, and an allocation can be moved later', () => {
    const r = rec({ payments: [{ amount: 500, instalmentId: null }, { amount: 4000, instalmentId: 'ins-1' }, { amount: 100, instalmentId: 'gone' }] });
    assert.equal(R.creditOf(r), 600);
    const moved = { ...r, payments: [{ amount: 500, instalmentId: 'ins-1' }, { amount: 4000, instalmentId: 'ins-1' }] };
    assert.equal(R.creditOf(moved), 0);    assert.equal(R.canAllocatePayment({ id: 'u1', role: 'agent' }, { recordedBy: 'u1' }), true);
    assert.equal(R.canAllocatePayment({ id: 'u2', role: 'agent' }, { recordedBy: 'u1' }), false);
    assert.equal(R.canAllocatePayment(manager, { recordedBy: 'u1' }), true);
    assert.equal(R.receiptStatusOf({}, { id: 'a' }), 'attached');
    assert.equal(R.receiptStatusOf({}, null), 'missing');
  });

  test('default schedule follows the advance percent, validation refuses bad input in Persian', () => {
    assert.deepEqual(R.defaultSchedule('30-70', {}, ON).map((i) => [i.type, i.basis, i.days, i.percent]), [['advance', 'pi_date', 7, 30], ['balance', 'bl_date', 10, 70]]);
    assert.equal(R.defaultSchedule('', { advancePct: 100 }, ON).length, 1);
    assert.deepEqual(R.defaultSchedule('', {}, ON).map((i) => [i.type, i.percent]), [['balance', 100]]);
    assert.deepEqual(R.validateSchedule(R.defaultSchedule('30-70', {}, ON), 1000).map((i) => i.id), ['ins-1', 'ins-2']);
    const bad = (s, total = 1000) => assert.throws(() => R.validateSchedule(s, total), refused);
    bad([]);
    bad([{ id: 'a', type: 'balance', basis: 'arrival', days: 1, percent: 100 }]);
    bad([{ id: 'a', type: 'balance', basis: 'before_loading', days: 1, percent: 100 }]);
    bad([{ id: 'a', type: 'balance', basis: 'pi_date', days: 1, percent: 60 }]);
    bad([{ id: 'a', type: 'balance', basis: 'pi_date', days: 1, percent: 50, amount: 500 }, { id: 'b', type: 'other', basis: 'pi_date', days: 1, percent: 50 }]);
    bad([{ id: 'a', type: 'balance', basis: 'pi_date', days: 1.5, percent: 100 }]);
    bad([{ id: 'a', type: 'balance', basis: 'pi_date', days: 4000, percent: 100 }]);
    bad([{ id: 'a', type: 'balance', basis: 'fixed_date', percent: 100 }]);
    bad([{ id: 'a', type: 'balance', basis: 'pi_date', days: 1, percent: 50 }, { id: 'a', type: 'other', basis: 'pi_date', days: 1, percent: 50 }]);
    assert.equal(R.validateSchedule([{ id: 'a', type: 'balance', basis: 'pi_date', days: 1, amount: 400 }, { id: 'b', type: 'other', basis: 'pi_date', days: 1, percent: 60 }], 1000).length, 2);
  });

  test('clause 1 is generated from the schedule and merged into the notes', () => {
    const clause = R.scheduleClause(sched);
    assert.equal(clause, '30% within 7 days from the PI date; 70% within 10 days from the BL date');
    assert.equal(R.syncPaymentLine('1. Payment Terms: old.\n2. x', clause), `1. Payment Terms: ${clause}.\n2. x`);
    assert.equal(R.scheduleClause([{ basis: 'fixed_date', date: '2026-07-01', amount: 1500.5 }], 'USD'), '1,500.5 USD on 2026-07-01');
  });

  test('settings keep scheduleRule off by default and form helpers hide the schedule', () => {
    assert.equal(R.mergeSettings({}).scheduleRule, false);
    assert.equal(R.mergeSettings({ scheduleRule: true }).scheduleRule, true);
    assert.equal(R.mergeSettings({ scheduleRule: 'yes' }).scheduleRule, false);
    assert.deepEqual(R.withoutSchedule({ a: 1, paymentSchedule: sched }), { a: 1 });
    assert.equal(R.withoutSchedule(null), null);
  });
});

describe('payment and shipment status', () => {
  test('pay state vocabulary and slowest-BOL shipment status', () => {
    const base = { status: 'approved', cancelled: false, total: 1000, paid: 0, advancePct: 30, overdue: { amount: 0 }, bols: [] };
    const pay = (o) => R.payStateOf({ ...base, ...o });
    assert.equal(pay({}), 'none');
    assert.equal(pay({ paid: 300 }), 'adv');
    assert.equal(pay({ paid: 100 }), 'part');
    assert.equal(pay({ paid: 1000 }), 'paid');
    assert.equal(pay({ paid: 1200 }), 'credit');
    assert.equal(pay({ paid: 100, overdue: { amount: 50 } }), 'overdue');
    assert.equal(pay({ status: 'pending' }), null);
    assert.equal(pay({ cancelled: true, paid: 10 }), 'credit');
    const bol = (status, arrival) => ({ saved: true, status, arrival });
    const ship = (bols, o) => R.shipOf({ ...base, ...o, bols }, '2026-06-30');
    assert.equal(ship([]).status, R.NO_BOL);
    assert.equal(ship([bol('رسیده به مقصد'), bol('در حال حمل', '2026-06-01')]).status, 'در حال حمل');
    const mixed = ship([bol('رسیده به مقصد'), bol('در حال حمل', '2026-06-01')], { paid: 400 });
    assert.deepEqual([mixed.parts, mixed.arrived, mixed.late, mixed.arrBal], [2, 1, true, true]);
    assert.equal(ship([{ saved: false, status: 'در حال حمل' }]).status, R.NO_BOL);
  });
});
