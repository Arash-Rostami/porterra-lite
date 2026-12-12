import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { KIND_STYLE } from '../src/lib/documents/format.js';
import { count, dueReminders, eventsOf, monthTotals, myKpiItems, pickEvents, postponeDate, statusKpiItems, sumByCurrency, taskList, taskSummary } from '../src/lib/documents/stats.js';

describe('shared helpers', () => {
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

const totals = { n: 10, approved: 5, pending: 3, rejected: 1, cancelled: 1, usdRem: 1234.6, usdOverdue: 99.4, overdue: 2, open: 4, transit: 7, transitCases: 6, shipLate: 2 };

describe('myKpiItems', () => {
  const items = myKpiItems({ totals });

  test('four clickable cards', () => {
    assert.equal(items.length, 4);
    assert.ok(items.every((i) => i.target.startsWith('/documents/')));
  });

  test('values and sub texts', () => {
    assert.deepEqual(items.map((i) => i.value), [4, 1235, 99, 6]);
    assert.equal(items[0].sub, '3 در انتظار تأیید');
    assert.equal(items[2].sub, '2 پیش‌فاکتور معوق');
    assert.equal(items[3].sub, '2 پرونده با تأخیر');
  });

  test('missing input does not throw', () => {
    assert.deepEqual(myKpiItems({}).map((i) => i.value), [0, 0, 0, 0]);
    assert.equal(myKpiItems(undefined).length, 4);
  });
});

describe('taskList', () => {
  const rows = [
    { kind: 'bolDocs', severity: 'info', proformaId: 'P1', n: 1 },
    { kind: 'minorGap', severity: 'info', proformaId: 'P2', amount: 5, currency: 'USD' },
    { kind: 'overdue', severity: 'urgent', proformaId: 'P3', amount: 9, currency: 'USD', days: 4 },
    { kind: 'unknown', severity: 'urgent', proformaId: 'P4' },
  ];
  const due = [{ id: 'R1', ref: 'P5', company: 'c', dueDate: '2026-01-09' }, { id: 'R2', ref: 'P6', company: 'c', dueDate: '2026-01-10' }];

  test('admin-only kinds and unknown kinds are dropped for non-admins', () => {
    assert.deepEqual(taskList(rows, [], false, '2026-01-10').map((t) => t.kind), ['overdue', 'bolDocs']);
    assert.deepEqual(taskList(rows, [], true, '2026-01-10').map((t) => t.kind), ['overdue', 'bolDocs', 'minorGap']);
  });

  test('reminders: overdue is urgent, due today is today; sorted by severity; summary counts urgent', () => {
    const list = taskList(rows, due, false, '2026-01-10');
    assert.deepEqual(list.map((t) => t.severity), ['urgent', 'urgent', 'today', 'info']);
    assert.equal(new Set(list.map((t) => t.key)).size, list.length);
    assert.equal(taskSummary(list, 1234), '2 کار فوری و 1,234 پرونده در جریان');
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

describe('eventsOf', () => {
  const bol = (label, date = '2026-12-03') => ({ kind: 'bolArrival', proformaId: 'P1', number: 'PI-1', buyer: 'Alpha', label, date, amount: null, currency: 'USD' });

  test('identical BOL events collapse, different BOLs and every payment stay', () => {
    const pay = (amount) => ({ kind: 'received', proformaId: 'P1', number: 'PI-1', label: '', date: '2026-12-03', amount, currency: 'USD' });
    const out = eventsOf([bol('SP-1'), bol('SP-1'), bol('SP-2'), pay(5), pay(5), pay(6)], '2026-12-10');
    assert.equal(out.length, 5);
    assert.deepEqual(out.map((e) => e.id).length, new Set(out.map((e) => e.id)).size);
  });

  test('title shows the BOL number, payment and arrival tones differ', () => {
    const [arrival, paid] = eventsOf([bol('SP-1'), { kind: 'received', proformaId: 'P1', number: 'PI-1', date: '2026-12-03', amount: 1, currency: 'USD' }], '2026-12-10');
    assert.equal(arrival.title, 'رسیدن بارنامه SP-1');
    assert.notEqual(arrival.tone, paid.tone);
  });

  test('past due kinds become overdue, upcoming stay due', () => {
    const due = (date) => ({ kind: 'dueBal', proformaId: 'P1', number: 'PI-1', date, amount: 1, currency: 'USD' });
    const [late, soon] = eventsOf([due('2026-12-01'), due('2026-12-20')], '2026-12-10');
    assert.deepEqual([late.kind, late.tone, late.due], ['overdue', KIND_STYLE.overdue.tone, true]);
    assert.deepEqual([soon.kind, soon.tone], ['dueBal', KIND_STYLE.dueBal.tone]);
  });

  test('postponeDate moves a past reminder to tomorrow and a future one one day on', () => {
    assert.equal(postponeDate('2026-12-01', '2026-12-10'), '2026-12-11');
    assert.equal(postponeDate('2026-12-31', '2026-12-10'), '2027-01-01');
  });
});
