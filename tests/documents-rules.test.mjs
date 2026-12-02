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

  test('bol uploads need an approved draft', () => {
    assert.throws(() => R.assertOwnerWritable('bol', { status: 'approved', cancelled: false, draftApproved: false }, true), refused);
    assert.doesNotThrow(() => R.assertOwnerWritable('bol', { status: 'approved', cancelled: false, draftApproved: true }, true));
    assert.throws(() => R.assertOwnerWritable('payment', { status: 'pending' }, true), refused);
    assert.doesNotThrow(() => R.assertOwnerWritable('issuer', { status: 'pending' }, true));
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
