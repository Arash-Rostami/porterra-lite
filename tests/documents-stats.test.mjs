import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { count, dueReminders, monthTotals, myKpiItems, myUrgentParams, pickEvents, statusKpiItems, sumByCurrency } from '../src/lib/documents/stats.js';

describe('shared helpers', () => {
  test('myUrgentParams is the exact urgent query', () => {
    assert.deepEqual(myUrgentParams('K1'), { view: 'rows', urgent: '1', expert: 'K1', size: 200, sort: 'odDays', dir: 'desc' });
  });

  test('count groups digits and treats empty as 0', () => {
    assert.equal(count(1234), '1,234');
    assert.equal(count(undefined), '0');
  });
});

const EVENTS = [
  { kind: 'pi', buyer: 'Alpha Co', number: 'PI-1', label: '', amount: 100, currency: 'USD' },
  { kind: 'received', buyer: 'Beta Trading', number: 'PI-2', label: 'پرداخت اول', amount: 50, currency: 'EUR' },
  { kind: 'shipment', buyer: 'Alpha Co', number: 'PI-3', label: 'Bandar Abbas' },
];

describe('pickEvents', () => {
  test('kinds only', () => {
    assert.deepEqual(pickEvents(EVENTS, ['pi', 'shipment'], '').map((e) => e.number), ['PI-1', 'PI-3']);
  });

  test('text tokens are ANDed over buyer, number and label', () => {
    assert.deepEqual(pickEvents(EVENTS, null, 'alpha pi-3').map((e) => e.number), ['PI-3']);
    assert.deepEqual(pickEvents(EVENTS, null, 'alpha beta'), []);
    assert.deepEqual(pickEvents(EVENTS, null, 'پرداخت‌اول').map((e) => e.number), ['PI-2']);
    assert.deepEqual(pickEvents(EVENTS, null, 'پرداخت اول').map((e) => e.number), ['PI-2']);
  });

  test('kinds and text together', () => {
    assert.deepEqual(pickEvents(EVENTS, ['pi'], 'alpha').map((e) => e.number), ['PI-1']);
    assert.deepEqual(pickEvents(EVENTS, ['received'], 'alpha'), []);
  });

  test('empty or null args do not throw', () => {
    assert.equal(pickEvents(EVENTS, null, '').length, 3);
    assert.equal(pickEvents(EVENTS, null, undefined).length, 3);
    assert.deepEqual(pickEvents(undefined, null, 'x'), []);
    assert.deepEqual(pickEvents([], [], null), []);
  });
});

describe('sumByCurrency', () => {
  test('sums per currency and skips rows without amount', () => {
    const rows = [...EVENTS, { kind: 'dueBal', amount: 25, currency: 'USD' }];
    assert.deepEqual(sumByCurrency(rows), [
      { currency: 'USD', amount: 125, n: 2 },
      { currency: 'EUR', amount: 50, n: 1 },
    ]);
  });

  test('empty input', () => {
    assert.deepEqual(sumByCurrency([]), []);
    assert.deepEqual(sumByCurrency(undefined), []);
  });
});

describe('monthTotals', () => {
  const days = [
    { k: '2026-03-20', n: 1, usdTotal: 10, usdPaid: 4, usdRem: 6 },
    { k: '2026-03-21', n: 2, usdTotal: 20, usdPaid: 5, usdRem: 15 },
    { k: '2026-03-31', n: 3, usdTotal: 30, usdPaid: 0, usdRem: 30 },
    { k: '2025-12-05', n: 1, usdTotal: 1, usdPaid: 1, usdRem: 0 },
  ];

  test('Gregorian buckets, newest first, summed', () => {
    const r = monthTotals(days, 'gregorian');
    assert.deepEqual(r.map((m) => m.key), ['2026-03', '2025-12']);
    assert.deepEqual(r.map((m) => m.label), ['مارس 2026', 'دسامبر 2025']);
    assert.deepEqual(r[0], { key: '2026-03', label: 'مارس 2026', n: 6, usdTotal: 60, usdPaid: 9, usdRem: 51 });
  });

  test('Jalali buckets roll Esfand into Farvardin of the next year', () => {
    const r = monthTotals(days, 'jalali');
    assert.deepEqual(r.map((m) => m.key), ['1405-01', '1404-12', '1404-09']);
    assert.deepEqual(r.map((m) => m.label), ['فروردین 1405', 'اسفند 1404', 'آذر 1404']);
    assert.deepEqual(r.map((m) => m.n), [5, 1, 1]);
  });

  test('empty input', () => {
    assert.deepEqual(monthTotals([], 'jalali'), []);
    assert.deepEqual(monthTotals(undefined, 'gregorian'), []);
  });
});

const totals = { n: 10, approved: 5, pending: 3, rejected: 1, cancelled: 1, usdRem: 1234.6, usdOverdue: 99.4, overdue: 2 };

describe('myKpiItems', () => {
  const items = myKpiItems({ totals }, { tasks: 7 });

  test('four cards, none clickable', () => {
    assert.equal(items.length, 4);
    assert.ok(items.every((i) => !('target' in i)));
  });

  test('values and sub texts', () => {
    assert.deepEqual(items.map((i) => i.value), [7, 10, 1235, 99]);
    assert.equal(items[1].sub, '3 در انتظار تأیید');
    assert.equal(items[3].sub, '2 پیش‌فاکتور معوق');
  });

  test('missing input does not throw', () => {
    assert.deepEqual(myKpiItems({}).map((i) => i.value), [0, 0, 0, 0]);
    assert.equal(myKpiItems(undefined, undefined).length, 4);
  });
});

describe('statusKpiItems', () => {
  const items = statusKpiItems(totals);

  test('keys, targets and labels', () => {
    assert.deepEqual(items.map((i) => i.key), ['approved', 'pending', 'rejected', 'cancelled']);
    assert.deepEqual(items.map((i) => i.target), ['approved', 'pending', 'rejected', 'cancelled'].map((k) => `/documents/proformas?status=${k}`));
    assert.deepEqual(items.map((i) => i.label), ['تأیید شده', 'در انتظار تأیید', 'رد شده', 'لغو شده']);
  });

  test('values add up to the total', () => {
    assert.equal(items.reduce((s, i) => s + i.value, 0), totals.n);
  });

  test('zero or undefined totals do not throw', () => {
    assert.deepEqual(statusKpiItems().map((i) => i.value), [0, 0, 0, 0]);
    assert.deepEqual(statusKpiItems({}).map((i) => i.value), [0, 0, 0, 0]);
  });
});

describe('dueReminders', () => {
  const user = { agentCode: 'A1' };
  const base = { forAgent: 'A1', ref: 'P1', done: false, dueDate: '2026-01-10' };
  const today = '2026-01-10';

  test('keeps own due reminders linked to a proforma', () => {
    const late = { ...base, id: 2, dueDate: '2026-01-01' };
    assert.deepEqual(dueReminders([{ ...base, id: 1 }, late], user, today).map((r) => r.id), [1, 2]);
  });

  test('excludes done, ref-less, future and other-agent reminders', () => {
    const list = [{ ...base, done: true }, { ...base, ref: null }, { ...base, dueDate: '2026-01-11' }, { ...base, forAgent: 'B2' }, { ...base, dueDate: '' }];
    assert.deepEqual(dueReminders(list, user, today), []);
  });

  test('null user, no agent code or no list returns an empty array', () => {
    assert.deepEqual(dueReminders([base], null, today), []);
    assert.deepEqual(dueReminders([base], {}, today), []);
    assert.deepEqual(dueReminders(undefined, user, today), []);
  });
});
