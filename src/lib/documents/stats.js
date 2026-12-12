import { FA_MONTHS, JALALI_MONTHS, gregorianToJalali } from '../calendar.js';
import Utils from '../utils.js';
import { AGE_BUCKETS, SHIPMENT_STATUSES, addDays, todayIso } from './rules.js';
import { KIND_STYLE, STRIP_STEPS, TASK_KINDS, money } from './format.js';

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

export function dueReminders(reminders, user, today) {
  const code = user && user.agentCode;
  if (!code) return NO_REMINDERS;
  return (reminders || NO_REMINDERS).filter((r) => !r.done && r.ref && r.forAgent === code && r.dueDate && r.dueDate <= today);
}

export const count = (n) => (n || 0).toLocaleString('en-US');

export function myKpiItems({ totals: t = {} } = {}, expert = '') {
  const who = expert ? `&expert=${encodeURIComponent(expert)}` : '';
  return [
    { key: 'open', label: 'پرونده‌های در جریان', value: t.open || 0, sub: `${count(t.pending)} در انتظار تأیید`, target: `/documents/proformas?status=approved&pay=none,adv,part,overdue${who}` },
    { key: 'usdRem', label: 'مانده (USD)', value: Math.round(t.usdRem || 0), cls: '-amber', target: '/documents/customers?state=debt' },
    { key: 'usdOverdue', label: 'معوق (USD)', value: Math.round(t.usdOverdue || 0), cls: '-amber', sub: `${count(t.overdue)} پیش‌فاکتور معوق`, target: `/documents/proformas?pay=overdue${who}` },
    { key: 'transit', label: 'پرونده‌های در راه', value: t.transitCases || 0, sub: `${count(t.shipLate)} پرونده با تأخیر`, target: `/documents/proformas?ship=${encodeURIComponent(SHIPMENT_STATUSES[2])}${who}` },
  ];
}

const SEVERITY_RANK = { urgent: 0, today: 1, info: 2 };

export function taskList(rows, due, admin, today = todayIso()) {
  const server = (rows || []).filter((t) => TASK_KINDS[t.kind] && (admin || !TASK_KINDS[t.kind].admin)).map((t) => ({ ...t, key: `${t.kind}:${t.proformaId}` }));
  const manual = due.map((r) => ({ key: `reminder:${r.id}`, kind: 'reminder', severity: r.dueDate < today ? 'urgent' : 'today', proformaId: r.ref, number: r.company, reminder: r }));
  return [...manual, ...server].sort((a, b) => SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity]);
}

export const taskSummary = (list, open) => `${count(list.filter((t) => t.severity === 'urgent').length)} کار فوری و ${count(open)} پرونده در جریان`;

export function weekReminders(reminders, user, today = todayIso()) {
  const code = user && user.agentCode;
  const to = addDays(today, 7);
  return code ? (reminders || NO_REMINDERS).filter((r) => !r.done && r.ref && r.forAgent === code && r.dueDate > today && r.dueDate <= to) : NO_REMINDERS;
}

const WEEK_KINDS = ['dueAdv', 'dueBal', 'arrival', 'bolArrival'];

export function weekItems(events, reminders, today = todayIso()) {
  const style = KIND_STYLE.reminder;
  const fromEvents = pickEvents(eventsOf(events, today), WEEK_KINDS).map((e) => ({ key: e.id, date: e.date, tone: e.tone, title: e.title, sub: e.sub, id: e.proformaId }));
  const fromReminders = reminders.map((r) => ({ key: `reminder:${r.id}`, date: r.dueDate, tone: style.tone, title: `${style.label} ${r.company}`, sub: r.text || '', id: r.ref }));
  return [...fromEvents, ...fromReminders].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

export function kanbanColumns(rows) {
  const cols = STRIP_STEPS.map((label) => ({ label, items: [] }));
  for (const p of rows || []) cols[p.strip.findLastIndex((s) => s.done)].items.push(p);
  return cols;
}

export const payPercent = (p) => (p.total > 0 ? Math.max(0, Math.min(100, Math.round((p.paid / p.total) * 100))) : 0);

export function groupByBuyer(rows) {
  const by = new Map();
  for (const p of rows || []) by.set(p.buyer, [...(by.get(p.buyer) || []), p]);
  return [...by].map(([buyer, items]) => ({ buyer, items }));
}

const STATUS_CARDS = [
  { key: 'approved', label: 'تأیید شده', cls: '-teal' },
  { key: 'pending', label: 'در انتظار تأیید', cls: '-amber' },
  { key: 'rejected', label: 'رد شده' },
  { key: 'cancelled', label: 'لغو شده' },
];

export const statusKpiItems = (t = {}) => STATUS_CARDS.map((c) => ({ ...c, value: t[c.key] || 0, target: `/documents/proformas?status=${c.key}` }));

export const EVENT_TITLES = Object.fromEntries(Object.entries(KIND_STYLE).map(([k, v]) => [k, v.label]));
const DUE_KINDS = ['dueAdv', 'dueBal'];
const BOL_KINDS = ['shipment', 'bolArrival'];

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

export function postponeDate(due, today = todayIso()) {
  const [y, m, d] = (due > today ? due : today).split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
}

export function eventsOf(rows, today = todayIso()) {
  const seen = new Set();
  const out = [];
  for (const e of rows) {
    if (BOL_KINDS.includes(e.kind)) {
      const key = [e.kind, e.proformaId, e.label, e.date].join('|');
      if (seen.has(key)) continue;
      seen.add(key);
    }
    const due = DUE_KINDS.includes(e.kind);
    const bol = BOL_KINDS.includes(e.kind) && e.label ? e.label : '';
    const kind = due && e.date < today ? 'overdue' : e.kind;
    const style = KIND_STYLE[kind];
    out.push({
      id: `${kind}:${e.proformaId}:${e.date}:${out.length}`,
      proformaId: e.proformaId,
      date: e.date,
      kind,
      due,
      number: e.number,
      buyer: e.buyer,
      amount: e.amount,
      currency: e.currency,
      quantity: e.quantity,
      title: `${EVENT_TITLES[e.kind]} ${bol || e.number}`,
      sub: [e.buyer, bol ? e.number : e.label, e.amount != null && `${money(e.amount)} ${e.currency}`].filter(Boolean).join(' · '),
      tone: style ? style.tone : '-warn',
      icon: style && style.icon,
      owner: e.owner,
    });
  }
  return out;
}
