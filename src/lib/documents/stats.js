import { FA_MONTHS, JALALI_MONTHS, gregorianToJalali } from '../calendar.js';
import Utils from '../utils.js';
import { AGE_BUCKETS, todayIso } from './rules.js';
import { money } from './format.js';

export const AGING_LABELS = AGE_BUCKETS;

const monthOf = (iso, jalali) => {
  const [y, m, d] = iso.split('-').map(Number);
  return jalali ? gregorianToJalali(y, m, d) : [y, m];
};

export function bucketMonths(days, calendar, today = todayIso()) {
  const jalali = calendar === 'jalali';
  const [cy, cm] = monthOf(today, jalali);
  const keys = Array.from({ length: 6 }, (_, i) => {
    const t = cy * 12 + cm - 1 - (5 - i);
    return [Math.floor(t / 12), (t % 12) + 1];
  });
  const sums = new Map(keys.map(([y, m]) => [`${y}-${m}`, 0]));
  for (const { k, usdTotal } of days) {
    const [y, m] = monthOf(k, jalali);
    const key = `${y}-${m}`;
    if (sums.has(key)) sums.set(key, sums.get(key) + usdTotal);
  }
  const names = jalali ? JALALI_MONTHS : FA_MONTHS;
  return {
    labels: keys.map(([y, m]) => `${names[m - 1]} ${y}`),
    data: keys.map(([y, m]) => Math.round(sums.get(`${y}-${m}`))),
  };
}

export function kpiItems({ totals: t, paid30 }, { decider = false, dueReminders = 0 } = {}) {
  return [
    { key: 'total', label: 'کل پیش‌فاکتورها', value: t.n, sub: `${t.pending.toLocaleString('en-US')} در انتظار تأیید` },
    { key: 'urgent', label: 'کار فوری', value: t.urgent + (decider ? t.pending : 0) + dueReminders, cls: '-amber', sub: `${paid30.n.toLocaleString('en-US')} دریافتی در ۳۰ روز اخیر`, target: 'urgent' },
    { key: 'usdApproved', label: 'مبلغ تأیید شده USD', value: Math.round(t.usdApproved), cls: '-teal' },
    { key: 'paid30', label: 'دریافتی ۳۰ روز اخیر', value: Math.round(paid30.usd), sub: `${paid30.n.toLocaleString('en-US')} پرداخت` },
    { key: 'usdRem', label: 'مانده USD', value: Math.round(t.usdRem), cls: '-amber', target: '/documents/customers?state=debt' },
    { key: 'usdOverdue', label: 'معوق USD', value: Math.round(t.usdOverdue), cls: '-amber', sub: `${t.overdue.toLocaleString('en-US')} پیش‌فاکتور`, target: '/documents/customers?state=overdue' },
  ];
}

export const NO_REMINDERS = [];

export const myUrgentParams = (expertKey) => ({ view: 'rows', urgent: '1', expert: expertKey, size: 200, sort: 'odDays', dir: 'desc' });

export function dueReminders(reminders, user, today) {
  const code = user && user.agentCode;
  if (!code) return NO_REMINDERS;
  return (reminders || NO_REMINDERS).filter((r) => !r.done && r.ref && r.forAgent === code && r.dueDate && r.dueDate <= today);
}

export const count = (n) => (n || 0).toLocaleString('en-US');

export function myKpiItems({ totals: t = {} } = {}, { tasks = 0 } = {}) {
  return [
    { key: 'tasks', label: 'کارهای امروز', value: tasks, cls: '-amber' },
    { key: 'mine', label: 'پرونده‌های من', value: t.n || 0, sub: `${count(t.pending)} در انتظار تأیید` },
    { key: 'usdRem', label: 'مانده (USD)', value: Math.round(t.usdRem || 0), cls: '-amber' },
    { key: 'usdOverdue', label: 'معوق (USD)', value: Math.round(t.usdOverdue || 0), cls: '-amber', sub: `${count(t.overdue)} پیش‌فاکتور معوق` },
  ];
}

const STATUS_CARDS = [
  { key: 'approved', label: 'تأیید شده', cls: '-teal' },
  { key: 'pending', label: 'در انتظار تأیید', cls: '-amber' },
  { key: 'rejected', label: 'رد شده' },
  { key: 'cancelled', label: 'لغو شده' },
];

export const statusKpiItems = (t = {}) => STATUS_CARDS.map((c) => ({ ...c, value: t[c.key] || 0, target: `/documents/proformas?status=${c.key}` }));

export const EVENT_TITLES = {
  pi: 'صدور پیش‌فاکتور',
  arrival: 'رسیدن پیش‌فاکتور',
  shipment: 'بارگیری',
  bolArrival: 'رسیدن بارنامه',
  received: 'دریافتی',
  dueAdv: 'سررسید پیش‌پرداخت',
  dueBal: 'سررسید مانده',
};
const EVENT_TONES = { pi: '-none', arrival: '-success', shipment: '-progress', bolArrival: '-success', received: '-success' };

export function pickEvents(rows, kinds, q) {
  const tokens = Utils.normText(q || '').split(' ').filter(Boolean);
  return (rows || []).filter((e) => {
    if (kinds && !kinds.includes(e.kind)) return false;
    if (!tokens.length) return true;
    const hay = Utils.normText(`${e.buyer || ''} ${e.number || ''} ${e.label || ''}`);
    return tokens.every((t) => hay.includes(t));
  });
}

export function sumByCurrency(rows) {
  const by = new Map();
  for (const { amount, currency } of rows || []) {
    if (amount == null) continue;
    const s = by.get(currency) || { currency, amount: 0, n: 0 };
    s.amount += Number(amount);
    s.n += 1;
    by.set(currency, s);
  }
  return [...by.values()];
}

export function monthTotals(days, calendar) {
  const jalali = calendar === 'jalali';
  const names = jalali ? JALALI_MONTHS : FA_MONTHS;
  const acc = new Map();
  for (const d of days || []) {
    const [y, m] = monthOf(d.k, jalali);
    const key = `${y}-${String(m).padStart(2, '0')}`;
    const s = acc.get(key) || { key, label: `${names[m - 1]} ${y}`, n: 0, usdTotal: 0, usdPaid: 0, usdRem: 0 };
    s.n += d.n || 0;
    s.usdTotal += d.usdTotal || 0;
    s.usdPaid += d.usdPaid || 0;
    s.usdRem += d.usdRem || 0;
    acc.set(key, s);
  }
  return [...acc.values()].sort((a, b) => (a.key < b.key ? 1 : -1));
}

export const eventsOf = (rows, today = todayIso()) => rows.map((e, i) => ({
  id: `${e.kind}:${e.proformaId}:${e.date}:${i}`,
  proformaId: e.proformaId,
  date: e.date,
  title: `${EVENT_TITLES[e.kind]} ${e.number}`,
  sub: [e.buyer, e.label, e.amount != null && `${money(e.amount)} ${e.currency}`].filter(Boolean).join(' · '),
  tone: EVENT_TONES[e.kind] || (e.date < today ? '-fail' : '-warn'),
  owner: e.owner,
}));
