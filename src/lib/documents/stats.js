import { FA_MONTHS, JALALI_MONTHS, gregorianToJalali } from '../calendar.js';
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

const EVENT_TITLES = {
  pi: 'صدور پیش‌فاکتور',
  arrival: 'رسیدن پیش‌فاکتور',
  shipment: 'بارگیری',
  bolArrival: 'رسیدن بارنامه',
  received: 'دریافتی',
  dueAdv: 'سررسید پیش‌پرداخت',
  dueBal: 'سررسید مانده',
};
const EVENT_TONES = { pi: '-none', arrival: '-success', shipment: '-progress', bolArrival: '-success', received: '-success' };

export const eventsOf = (rows, today = todayIso()) => rows.map((e, i) => ({
  id: `${e.kind}:${e.proformaId}:${e.date}:${i}`,
  proformaId: e.proformaId,
  date: e.date,
  title: `${EVENT_TITLES[e.kind]} ${e.number}`,
  sub: [e.buyer, e.label, e.amount != null && `${money(e.amount)} ${e.currency}`].filter(Boolean).join(' · '),
  tone: EVENT_TONES[e.kind] || (e.date < today ? '-fail' : '-warn'),
  owner: e.owner,
}));
