import Utils from '../utils.js';
import { DOC_TYPES } from './docs.js';

export const refusal = (message) => Object.assign(new Error(`VALIDATION: ${message}`), { code: 'VALIDATION' });

export const FX_DEFAULT = { USD: 1, AED: 3.6725, EUR: 0.92, CNY: 7.2, GBP: 0.79, RUB: 90, TRY: 40 };

export const INCOTERMS = {
  FOB: { basis: 'FOB', totalLabel: 'Total FOB', showFreight: false, transportOptions: ['OCEAN FREIGHT'] },
  FCA: { basis: 'FCA', totalLabel: 'Total FCA', showFreight: false, transportOptions: ['RAILWAY', 'ROAD / TRUCK', 'AIR FREIGHT'] },
  CFR: { basis: 'FOB', totalLabel: 'Total CFR', showFreight: true, transportOptions: ['OCEAN FREIGHT (FCL)', 'OCEAN FREIGHT (LCL)'] },
  CIF: { basis: 'FOB', totalLabel: 'Total CIF', showFreight: true, transportOptions: ['OCEAN FREIGHT (FCL)', 'OCEAN FREIGHT (LCL)'] },
  CPT: { basis: 'FCA', totalLabel: 'Total CPT', showFreight: true, transportOptions: ['RAILWAY', 'ROAD / TRUCK', 'AIR FREIGHT', 'MULTIMODAL / OCEAN FREIGHT'] },
  CIP: { basis: 'FCA', totalLabel: 'Total CIP', showFreight: true, transportOptions: ['RAILWAY', 'ROAD / TRUCK', 'AIR FREIGHT', 'MULTIMODAL / OCEAN FREIGHT'] },
  EXW: { basis: 'EXW', totalLabel: 'Total EXW', showFreight: false, transportOptions: ['BUYER ARRANGED PICKUP'] },
  DAP: { basis: 'DAP', totalLabel: 'Total DAP', showFreight: true, transportOptions: ['ROAD / TRUCK', 'RAILWAY', 'MULTIMODAL'] },
  DDP: { basis: 'DDP', totalLabel: 'Total DDP', showFreight: true, transportOptions: ['ROAD / TRUCK', 'RAILWAY', 'MULTIMODAL'] },
};

const ALL_TRANSPORT_OPTIONS = ['OCEAN FREIGHT (FCL)', 'OCEAN FREIGHT (LCL)', 'OCEAN FREIGHT', 'RAILWAY', 'ROAD / TRUCK', 'AIR FREIGHT', 'MULTIMODAL / OCEAN FREIGHT', 'MULTIMODAL', 'BUYER ARRANGED PICKUP'];

export const SHIPMENT_STATUSES = ['در انتظار بارگیری', 'بارگیری شده', 'در حال حمل', 'رسیده به مقصد', 'ترخیص شده'];

export const AGE_BUCKETS = ['۰–۳۰ روز', '۳۱–۶۰ روز', '۶۱–۹۰ روز', 'بیش از ۹۰ روز'];

const DECIDER_ROLES = ['manager', 'admin', 'developer'];

const DEFAULT_SETTINGS = { fx: FX_DEFAULT, advDays: 7, balDays: 60, transportModes: [], receiptRequired: true, scheduleRule: false };

export const PRINT_FORM_KEYS = [
  'validity', 'freightForwarder', 'countryBeneficiary', 'transShipment', 'countryOrigin', 'countryDestination', 'partialShipment', 'relevantLocation',
  'portLoading', 'portDischarge', 'finalDelivery', 'packages', 'totalGw', 'deliveryTime', 'bankInclude', 'bank', 'placeIssue', 'dateIssue', 'signatory',
];

export const DEFAULT_TERMS_PAYMENT = '100% Thirty days after BL date.';

export const MANAGER_PRINT_KEYS = ['bank', 'bankInclude', 'signatory'];

export const DEFAULT_NOTES = [
  '1. Payment Terms: 30% of the total amount shall be paid in advance, and the remaining 70% shall be paid within 10 days from the BL date.',
  "2. Any documents required by the Buyer other than standard commercial and transportation documents shall be at the Buyer's cost.",
  '3. Delivery time:10 days after receiving the advance payment in China.',
  '4. Quantity and invoice amount tolerance: ±3%.',
  '5. payment can be made in cash/ TT transfer',
  '6. If payment is made in cash, all transfer fees and related remittance costs shall be borne by the Buyer.',
  '7. If the payment is not settled within one (1) week from the due date, the Buyer shall be subject to a penalty of 0.2% of the unpaid amount per day until full payment is received. If the outstanding balance remains unpaid for more than fourteen(14) consecutive days, the Seller shall have the right to deduct damages accordingly and unilaterally terminate this contract.',
  '8. In case freight charges increase at the time of shipment ,the final price will be adjusted accordingly',
  '9. All responsibilities, risks, and liabilities related to the cargo shall be governed by the CPT delivery term in accordance with Incoterms 2020.',
  '10. Any war risk surcharge, security surcharge, emergency surcharge, route deviation costs, sanctions-related costs, or other extraordinary transportation charges arising after shipment shall be for the Buyer’s account.',
  'It is hereby certified that all particulars are true and correct.',
].join('\n');

const DAY = 86400000;
const noon = (iso) => Date.parse(`${iso}T12:00:00Z`);
const num = (v) => Number(v) || 0;

export const round2 = (v) => Math.round((Number(v) + Number.EPSILON) * 100) / 100;
export const todayIso = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Tehran' });
export const daysBetween = (a, b) => Math.floor((noon(b) - noon(a)) / DAY);
export const addDays = (iso, n) => new Date(noon(iso) + n * DAY).toISOString().slice(0, 10);

export function isIsoDate(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

export function mergeSettings(body) {
  const s = body && typeof body === 'object' ? body : {};
  const fx = { ...FX_DEFAULT };
  for (const [k, v] of Object.entries(s.fx || {})) if (num(v) > 0) fx[k] = num(v);
  fx.USD = 1;
  return {
    fx,
    advDays: Math.min(Math.max(parseInt(s.advDays, 10) || 7, 0), 3650),
    balDays: Math.min(Math.max(parseInt(s.balDays, 10) || 60, 0), 3650),
    transportModes: Array.isArray(s.transportModes) ? s.transportModes.filter((t) => typeof t === 'string' && t) : [],
    receiptRequired: s.receiptRequired !== false,
    scheduleRule: s.scheduleRule === true,
  };
}

export function incotermConfig(term, lumpSum = false) {
  const base = INCOTERMS[term] || INCOTERMS.CFR;
  return base.showFreight && lumpSum ? { ...base, basis: term || base.basis, showFreight: false } : base;
}

export function bolTransportOptions(proforma, current, extra = []) {
  const cfg = proforma && proforma.incoterm && INCOTERMS[proforma.incoterm];
  const list = cfg ? cfg.transportOptions.slice() : [];
  for (const t of [...ALL_TRANSPORT_OPTIONS, ...extra, proforma && proforma.transport, current]) if (t && !list.includes(t)) list.push(t);
  return list;
}

export function calcTotals(items, incoterm, freight, lumpSum) {
  const cfg = incotermConfig(incoterm, lumpSum);
  const subtotal = items.reduce((s, it) => s + num(it.quantity) * num(it.price), 0);
  const shipping = cfg.showFreight ? Math.max(0, num(freight)) : 0;
  const total = round2(subtotal + shipping);
  if (!Number.isFinite(total) || total > 9e13) throw refusal('مبلغ کل بیش از حد مجاز است');
  return { subtotal: round2(subtotal), freight: round2(shipping), total };
}

export function summarizeItems(items) {
  return {
    goods: items.map((it) => it.name).join(', ').slice(0, 500) || null,
    quantity: items.map((it) => `${it.quantity || 0}${it.unit ? ` ${it.unit}` : ''}`).join(' + ').slice(0, 255) || null,
  };
}

export function paymentClause(terms) {
  let t = String(terms || '').trim().replace(/\s+/g, ' ');
  if (!t) return '';
  if (!/[.!؟]$/.test(t)) t += '.';
  return `1. Payment Terms: ${t}`;
}

export function syncPaymentLine(notes, terms) {
  const clause = paymentClause(terms);
  const re = /^1\.\s*Payment Terms?\s*:.*$/im;
  return clause && typeof notes === 'string' && re.test(notes) ? notes.replace(re, () => clause) : notes;
}

export function sheetTotals(rec, over) {
  const lump = Boolean(rec.form && rec.form.lumpSum);
  const cfg = incotermConfig(rec.incoterm, lump || (!over && !(num(rec.freight) > 0)));
  const freight = cfg.showFreight ? num(over ? over.freight : rec.freight) : 0;
  if (over) {
    const subtotal = round2((over.items || []).reduce((s, it) => s + num(it.quantity) * num(it.price), 0));
    return { cfg, freight, subtotal, total: round2(subtotal + freight) };
  }
  const total = num(rec.total);
  return { cfg, freight, total, subtotal: round2(total - freight) };
}

export const canDecide = (user) => DECIDER_ROLES.includes(user && user.role);

const CANCEL_WINDOW_MS = 15 * 60 * 1000;

export const canRemovePayment = (user, { recordedBy, hasReceipt, createdAt }, receiptRequired, { cancelOnly = false, now = Date.now() } = {}) =>
  canDecide(user) || (!!user && recordedBy === user.id && !hasReceipt && (!!receiptRequired || (cancelOnly && now - createdAt <= CANCEL_WINDOW_MS)));

export const canAmend =(user) => !!user && (user.role === 'admin' || user.role === 'developer');

export const MAX_COPY_VERSIONS = 50;
export const COPY_CAP_MESSAGE = 'سقف ۵۰ نسخه ذخیره‌شده برای این سند پر شده است';
export const STALE_MESSAGE = 'این پیش‌فاکتور در این فاصله تغییر کرده است؛ پنجره را دوباره باز کنید';
export const MAX_COPY_BYTES = 6 * 1024 * 1024;

export function assertCopyAllowed(rec, docValue, bolId) {
  const type = DOC_TYPES.find((d) => d.value === docValue);
  if (!type) throw refusal('نوع سند معتبر نیست');
  if (rec.cancelled) throw refusal('پیش‌فاکتور لغو شده است؛ ذخیره نسخه ممکن نیست');
  if (!type.needsBol) return;
  if (rec.status !== 'approved') throw refusal('این سند فقط برای پیش‌فاکتور تأییدشده قابل ذخیره است');
  if (!bolId || !(rec.bols || []).some((b) => b.id === bolId)) throw refusal('بارنامه پیدا نشد');
}

const DIFF_HEAD_BASICS = ['date', 'buyer', 'incoterm'];
const DIFF_HEAD_TERMS = ['currency', 'transport', 'destination', 'supplier', 'freight', 'total', 'advancePct', 'balanceDue', 'arrival', 'expert', 'contract', 'shipment', 'paymentSchedule'];
const DIFF_CONSIGNEE = [['name', 'consigneeName'], ['nationalId', 'consigneeNationalId'], ['address', 'consigneeAddress'], ['postal', 'consigneePostal'], ['email', 'consigneeEmail'], ['phone', 'consigneePhone'], ['commercialCode', 'consigneeCommercialCode']];
const DIFF_ITEM = ['name', 'unit', 'manufacturer', 'grade', 'origin', 'hs', 'quantity', 'price', 'netWeight', 'grossWeight'];

const diffNorm = (v) => (v === undefined || v === null || v === '' ? '' : typeof v === 'object' ? JSON.stringify(v) : v);

const diffSame = (a, b) => {
  const x = diffNorm(a) === false ? '' : diffNorm(a);
  const y = diffNorm(b) === false ? '' : diffNorm(b);
  return x === y;
};

export function diffProforma(before, after) {
  const b = before || {};
  const a = after || {};
  const out = [];
  const push = (field, from, to) => {
    if (!diffSame(from, to)) out.push({ field, from: diffNorm(from), to: diffNorm(to) });
  };
  push('number', b.number, a.number);
  if (!diffSame(b.issuerId, a.issuerId)) out.push({ field: 'issuerId', from: diffNorm(b.issuerName), to: diffNorm(a.issuerName) });
  for (const k of DIFF_HEAD_BASICS) push(k, b[k], a[k]);
  for (const [k, col] of DIFF_CONSIGNEE) push(`consignee.${k}`, b[col], a[col]);
  for (const k of DIFF_HEAD_TERMS) push(k, b[k], a[k]);
  const bf = b.form || {};
  const af = a.form || {};
  for (const k of new Set([...Object.keys(bf), ...Object.keys(af)])) push(`form.${k}`, bf[k], af[k]);
  const bi = b.items || [];
  const ai = a.items || [];
  const row = (it) => (it ? `${it.name || ''} × ${num(it.quantity)}` : '');
  for (let i = 0; i < Math.max(bi.length, ai.length); i++) {
    if (bi[i] && ai[i]) for (const c of DIFF_ITEM) push(`items.${i}.${c}`, bi[i][c], ai[i][c]);
    else out.push({ field: `items.${i}`, from: row(bi[i]), to: row(ai[i]) });
  }
  return out;
}

export const expertOf = (rec) => (rec && (rec.expert || rec.issuedBy)) || '';

export const defaultExpert = (user) => (user ? Utils.recipientKey(user) : null);

const PAYMENT_DATE_MESSAGE = 'تاریخ پرداخت نمی‌تواند در آینده باشد. لطفاً تاریخ را دوباره بررسی کنید.';

export function assertPaymentDate(date, today = todayIso()) {
  if (date > addDays(today, 1)) throw refusal(PAYMENT_DATE_MESSAGE);
}

export function assertLive(rec) {
  if (rec.cancelled) throw refusal('این پیش‌فاکتور لغو شده است');
  if (rec.status !== 'approved') throw refusal('این عملیات فقط پس از تأیید پیش‌فاکتور ممکن است');
}

export function assertEditable(rec) {
  if (rec.cancelled) throw refusal('این پیش‌فاکتور لغو شده و قابل ویرایش نیست');
}

export function decide(rec, action, reason, user) {
  assertEditable(rec);
  if (rec.status === 'approved') throw refusal('این پیش‌فاکتور قبلاً تأیید شده و وضعیتش قابل تغییر نیست');
  if (!canDecide(user)) throw refusal('فقط مدیر یا مدیر سیستم می‌تواند پیش‌فاکتور را تأیید یا رد کند');
  const text = String(reason || '').trim();
  if (action === 'reject' && !text) throw refusal('برای تأیید نشدن باید علت نوشته شود');
  return action === 'approve' ? { status: 'approved', rejectReason: null } : { status: 'rejected', rejectReason: text };
}

export const editDecision = (rec) => (rec.status === 'approved' ? {} : { status: 'pending', rejectReason: null, decidedBy: null, decidedAt: null });

export function assertDeletable(rec, user, reason) {
  if (!String(reason || '').trim()) throw refusal('برای حذف باید علت را بنویسید');
  if (rec.status === 'approved' && !canDecide(user)) throw refusal('حذف پیش‌فاکتور تأییدشده فقط توسط مدیر یا مدیر سیستم ممکن است');
}

export const remainingBalance = (total, paid) => round2(num(total) - num(paid));

export const fxRate = (cur, fx = FX_DEFAULT) => (num(fx[cur]) > 0 ? num(fx[cur]) : 1);

export function convertPayment(proformaCurrency, original, currency, rate, fx = FX_DEFAULT) {
  const orig = num(original);
  if (!(orig > 0)) throw refusal('مبلغ پرداخت را وارد کنید');
  if (round2(orig) <= 0) throw refusal('مبلغ پرداخت بسیار کوچک است');
  if (currency === proformaCurrency) return { amount: round2(orig), original: round2(orig), currency, rate: 1 };
  const known = (c) => num(fx[c]) > 0;
  if (!(num(rate) > 0 || known(currency)) || !known(proformaCurrency)) throw refusal('نرخ تبدیل این ارز مشخص نیست');
  const r = num(rate) > 0 ? num(rate) : fxRate(currency, fx);
  const usd = currency === 'USD' ? orig : orig / r;
  const amount = proformaCurrency === 'USD' ? usd : usd * fxRate(proformaCurrency, fx);
  if (!Number.isFinite(amount) || amount > 9e13 || orig > 9e13) throw refusal('مبلغ پرداخت از حد مجاز بیشتر است');
  if (round2(amount) <= 0) throw refusal('مبلغ پرداخت بسیار کوچک است');
  return { amount: round2(amount), original: round2(orig), currency, rate: currency === 'USD' ? 1 : r };
}

export function advPctOf(advancePct, terms) {
  if (advancePct !== undefined && advancePct !== null && advancePct !== '') return num(advancePct);
  const m = String(terms || '').match(/^(\d+)\s*-\s*\d+$/);
  return m ? parseInt(m[1], 10) : 0;
}

export function overdueOf(rec, settings = DEFAULT_SETTINGS, today = todayIso()) {
  const res = { amount: 0, days: 0, due: '', kind: '', noDate: false };
  if (rec.status !== 'approved' || rec.cancelled) return res;
  const rem = remainingBalance(rec.total, rec.paid);
  if (rem <= 0.01) return res;
  if (!rec.date) return { ...res, noDate: true };
  const advMiss = Math.max(0, (num(rec.total) * advPctOf(rec.advancePct, rec.terms)) / 100 - num(rec.paid));
  const advDue = addDays(rec.date, settings.advDays);
  if (advMiss > 0.01 && today > advDue) {
    res.amount += advMiss;
    res.days = daysBetween(advDue, today);
    res.due = advDue;
    res.kind = 'پیش‌پرداخت';
  }
  const balRem = Math.max(0, rem - advMiss);
  const arrival = [...(rec.bols || []).map((b) => b.arrival), rec.arrival].filter(Boolean).sort().slice(-1)[0];
  const balDue = rec.balanceDue || arrival || addDays(rec.date, settings.balDays);
  if (balRem > 0.01 && today > balDue) {
    res.amount += balRem;
    const d = daysBetween(balDue, today);
    if (d > res.days) {
      res.days = d;
      res.due = balDue;
    }
    res.kind = res.kind ? 'پیش‌پرداخت + مانده' : 'مانده';
  }
  return { ...res, amount: round2(res.amount) };
}

export function stageOf(rec) {
  if (rec.cancelled || rec.status === 'rejected') return 'rej';
  if (rec.status !== 'approved') return 'pend';
  if (remainingBalance(rec.total, rec.paid) <= 0.01 && num(rec.paid) > 0.01) return 'done';
  const saved = (rec.bols || []).filter((b) => b.saved);
  if (saved.some((b) => b.status === 'رسیده به مقصد' || b.status === 'ترخیص شده')) return 'arr';
  if (saved.length) return 'ship';
  return num(rec.paid) > 0.01 ? 'adv' : 'noadv';
}

export const NO_BOL = 'بدون بارنامه';
export const PAY_KEYS = ['none', 'adv', 'part', 'paid', 'overdue', 'credit'];

export function payStateOf(rec) {
  const paid = num(rec.paid);
  if (rec.cancelled) return paid > 0.01 ? 'credit' : null;
  if (rec.status !== 'approved') return null;
  if (paid - num(rec.total) > 0.01) return 'credit';
  if (rec.overdue && rec.overdue.amount > 0.01) return 'overdue';
  if (paid <= 0.01) return 'none';
  if (remainingBalance(rec.total, rec.paid) <= 0.01) return 'paid';
  const pct = num(rec.advancePct);
  return pct > 0 && paid >= (num(rec.total) * pct) / 100 - 0.01 ? 'adv' : 'part';
}

export function shipOf(rec, today = todayIso()) {
  if (rec.cancelled || rec.status !== 'approved') return null;
  const saved = (rec.bols || []).filter((b) => b.saved);
  if (!saved.length) return { status: NO_BOL, level: 0, parts: 0, arrived: 0, late: false, arrBal: false };
  const levels = saved.map((b) => Math.max(0, SHIPMENT_STATUSES.indexOf(b.status)) + 1);
  const level = Math.min(...levels);
  const arrived = levels.filter((l) => l >= 4).length;
  return {
    status: SHIPMENT_STATUSES[level - 1],
    level,
    parts: saved.length,
    arrived,
    late: saved.some((b) => b.status === SHIPMENT_STATUSES[2] && b.arrival && b.arrival < today),
    arrBal: arrived > 0 && remainingBalance(rec.total, rec.paid) > 0.01,
  };
}

const tehranDay = (ms) => (ms ? new Date(Number(ms)).toLocaleDateString('en-CA', { timeZone: 'Asia/Tehran' }) : null);

export function stripOf(rec, pay, ship) {
  const live = rec.status === 'approved' && !rec.cancelled;
  const level = ship ? ship.level : 0;
  const saved = (rec.bols || []).filter((b) => b.saved);
  const edge = (key, list, last) => {
    const v = list.map((b) => b[key]).filter(Boolean).sort();
    return v.length ? v[last ? v.length - 1 : 0] : null;
  };
  const arrived = saved.filter((b) => b.status === SHIPMENT_STATUSES[3] || b.status === SHIPMENT_STATUSES[4]);
  return [
    { done: true, date: rec.date },
    { done: live, date: live ? tehranDay(rec.decidedAt) : null },
    { done: live && num(rec.paid) > 0.01, date: rec.firstPay || null },
    { done: live && saved.length > 0, date: tehranDay(edge('draftSentAt', saved)) },
    { done: level >= 3, date: edge('shipped', saved) },
    { done: level >= 4, date: edge('arrival', arrived, true) },
    { done: pay === 'paid' || (live && pay === 'credit'), date: rec.lastPay || null },
  ];
}

export const SCHEDULE_TYPES = ['advance', 'interim', 'balance', 'other'];
const SCHEDULE_BASES = ['fixed_date', 'pi_date', 'bl_date'];
export const SCHEDULE_MAX = 12;
export const MINOR_GAP_USD = 1000;
export const SCHEDULE_MISSING_MESSAGE = 'برای این پیش‌فاکتور تاریخ سررسید پرداخت ثبت نشده است';

const UNSUPPORTED_BASES = { arrival: 'رسیدن محموله', before_loading: 'قبل از بارگیری' };
const BL_DEFAULT_DAYS = 10;

export const scheduleListOf = (rec) => {
  const list = rec && (rec.paymentSchedule || (rec.form && rec.form.paymentSchedule));
  return Array.isArray(list) ? list : [];
};

export function withoutSchedule(form) {
  if (!form || !('paymentSchedule' in form)) return form;
  const { paymentSchedule, ...rest } = form;
  return paymentSchedule ? rest : form;
}

const hasBasis = (i) => (i.basis === 'fixed_date' ? isIsoDate(i.date) : (i.basis === 'pi_date' || i.basis === 'bl_date') && Number.isInteger(i.days) && i.days >= 0);

const instalmentAmount = (i, total) => (num(i.percent) > 0 ? round2((total * num(i.percent)) / 100) : round2(num(i.amount)));

const dueOf = (i, rec, bol) => {
  if (!hasBasis(i)) return null;
  if (i.basis === 'fixed_date') return i.date;
  if (i.basis === 'pi_date') return rec.date ? addDays(rec.date, i.days) : null;
  return bol && bol.shipped ? addDays(bol.shipped, i.days) : null;
};

function splitParts(amount, bols, itemTotal = 0) {
  if (!bols.length) return [{ bolId: null, amount, bol: null }];
  const known = bols.filter((b) => num(b.quantity) > 0);
  const knownSum = known.reduce((s, b) => s + num(b.quantity), 0);
  const share = known.length && known.length < bols.length ? Math.max(0, itemTotal - knownSum) / (bols.length - known.length) : 0;
  const weights = known.length ? bols.map((b) => (num(b.quantity) > 0 ? num(b.quantity) : share)) : bols.map(() => 1);
  const sum = weights.reduce((s, w) => s + w, 0);
  const denom = known.length ? Math.max(sum, itemTotal) : sum;
  let left = amount;
  const parts = bols.map((bol, k) => {
    const part = k === bols.length - 1 && denom === sum ? left : Math.min(left, round2((amount * weights[k]) / denom));
    left = round2(left - part);
    return { bolId: bol.id, amount: part, bol };
  });
  return denom > sum ? [...parts, { bolId: null, amount: left, bol: null }] : parts;
}

function rowState(row, rate, today = todayIso()) {
  if (row.due == null) return 'waiting_event';
  if (num(row.gap) <= 0.01) return 'paid';
  if (row.waived) return 'waived';
  if (today > row.due) return num(row.gap) / rate >= MINOR_GAP_USD ? 'overdue' : 'minor_gap';
  return 'open';
}

export const isMinorGap = (row) => row.state === 'minor_gap';

export const canWaive = (rows, insId) => {
    const open = rows.filter((r) => r.insId === insId && r.gap > 0.01 && r.state !== 'waived');
    return open.length > 0 && open.every(isMinorGap);
};

export function scheduleOf(rec, settings = DEFAULT_SETTINGS, today = todayIso()) {
  const list = scheduleListOf(rec);
  if (!list.length) return [];
  const total = num(rec.total);
  const rate = fxRate(rec.currency, settings.fx);
  const saved = (rec.bols || []).filter((b) => b.saved);
  const paid = new Map();
  for (const p of rec.payments || []) if (p.instalmentId) paid.set(p.instalmentId, round2((paid.get(p.instalmentId) || 0) + num(p.amount)));
  const itemTotal = shippedOf(rec).total;
  const out = [];
  let carry = 0;
  list.forEach((i, n) => {
    const parts = i.basis === 'bl_date' ? splitParts(instalmentAmount(i, total), saved, itemTotal) : [{ bolId: null, amount: instalmentAmount(i, total), bol: null }];
    let left = round2((paid.get(i.id) || 0) + carry);
    parts.forEach((part, k) => {
      const allocated = n === list.length - 1 && k === parts.length - 1 ? left : Math.min(left, part.amount);
      left = round2(left - allocated);
      const gap = Math.max(0, round2(part.amount - allocated));
      const row = { insId: i.id, bolId: part.bolId, type: i.type, due: dueOf(i, rec, part.bol), amount: part.amount, allocated: round2(allocated), gap, waived: Boolean(i.waived) && gap / rate < MINOR_GAP_USD };
      out.push({ ...row, state: rowState(row, rate, today) });
    });
    carry = left;
  });
  return out;
}

export function missingScheduleOf(rec) {
  if (rec.status !== 'approved' || rec.cancelled) return false;
  const list = scheduleListOf(rec);
  return !list.length || !list.every(hasBasis);
}

export function creditOf(rec, rows = scheduleOf(rec)) {
  const known = new Set(scheduleListOf(rec).map((i) => i.id));
  const loose = (rec.payments || []).filter((p) => !p.instalmentId || !known.has(p.instalmentId)).reduce((s, p) => s + num(p.amount), 0);
  const over = rows.reduce((s, r) => s + Math.max(0, r.allocated - r.amount), 0);
  return round2(loose + over);
}

export const receiptStatusOf = (payment, attachment) => (attachment ? 'attached' : 'missing');

function overdueFromRows(rows, today, noDate = false, cap = Infinity) {
  const late = rows.filter((r) => r.state === 'overdue').sort((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : 0));
  if (!late.length) return { amount: 0, days: 0, due: '', kind: '', noDate };
  const adv = late.some((r) => r.type === 'advance');
  const rest = late.some((r) => r.type !== 'advance');
  return {
    amount: round2(Math.min(cap, late.reduce((s, r) => s + num(r.gap), 0))),
    days: daysBetween(late[0].due, today),
    due: late[0].due,
    kind: adv && rest ? 'پیش‌پرداخت + مانده' : adv ? 'پیش‌پرداخت' : 'مانده',
    noDate,
  };
}

export function overdueFromDues(dues, rec, settings, today = todayIso()) {
  if (rec.status !== 'approved' || rec.cancelled || remainingBalance(rec.total, rec.paid) <= 0.01) return overdueFromRows([], today);
  const rate = fxRate(rec.currency, settings.fx);
  const rows = dues.map((d) => ({ ...d, state: rowState(d, rate, today) }));
  return overdueFromRows(rows, today, !rows.length, remainingBalance(rec.total, rec.paid));
}

export function overdueByRule(rec, settings = DEFAULT_SETTINGS, today = todayIso(), rows = scheduleOf(rec, settings, today)) {
  if (!settings.scheduleRule) return overdueOf(rec, settings, today);
  if (rec.status !== 'approved' || rec.cancelled || remainingBalance(rec.total, rec.paid) <= 0.01) return overdueFromRows([], today);
  return overdueFromRows(rows, today, missingScheduleOf(rec), remainingBalance(rec.total, rec.paid));
}

export function defaultSchedule(terms, rec = {}, settings = DEFAULT_SETTINGS) {
  const pct = Math.min(100, Math.max(0, advPctOf(rec.advancePct, terms)));
  const advance = { id: 'ins-1', type: 'advance', basis: 'pi_date', days: settings.advDays, percent: pct, amount: null };
  const balance = (id, percent) => ({ id, type: 'balance', basis: 'bl_date', days: BL_DEFAULT_DAYS, percent, amount: null });
  if (pct >= 100) return [advance];
  if (pct <= 0) return [balance('ins-1', 100)];
  return [advance, balance('ins-2', round2(100 - pct))];
}

export function migrationSchedule(rec, settings = DEFAULT_SETTINGS) {
  const pct = Math.min(100, Math.max(0, advPctOf(rec.advancePct, rec.terms)));
  const arrival = [...(rec.bols || []).map((b) => b.arrival), rec.arrival].filter(Boolean).sort().slice(-1)[0];
  const date = rec.balanceDue || arrival || addDays(rec.date, settings.balDays);
  const advance = { id: 'ins-1', type: 'advance', basis: 'pi_date', days: settings.advDays, percent: pct, auto: true };
  const balance = (id, percent) => ({ id, type: 'balance', basis: 'fixed_date', date, percent, auto: true });
  if (pct >= 100) return [advance];
  if (pct <= 0) return [balance('ins-1', 100)];
  return [advance, balance('ins-2', round2(100 - pct))];
}

export function allocateOldestFirst(schedule, total, payments) {
  const slots = schedule.map((i) => ({ id: i.id, cap: instalmentAmount(i, num(total)) }));
  const assigned = new Map();
  let straddled = 0;
  const order = [...payments].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0) || num(a.createdAt) - num(b.createdAt) || (a.id < b.id ? -1 : 1));
  for (const p of order) {
    const slot = slots.find((s) => s.cap > 0.01);
    assigned.set(p.id, slot ? slot.id : null);
    if (!slot) continue;
    if (num(p.amount) > slot.cap + 0.01) straddled++;
    slot.cap = round2(slot.cap - num(p.amount));
  }
  return { assigned, straddled };
}

export function validateSchedule(schedule, total) {
  if (!Array.isArray(schedule) || !schedule.length) throw refusal('برنامه پرداخت باید دست‌کم یک قسط داشته باشد');
  if (schedule.length > SCHEDULE_MAX) throw refusal(`برنامه پرداخت حداکثر ${SCHEDULE_MAX} قسط می‌تواند داشته باشد`);
  const ids = new Set();
  let sum = 0;
  const out = schedule.map((i, k) => {
    const at = `قسط ${k + 1}`;
    if (!i.id || ids.has(i.id)) throw refusal(`${at}: شناسه تکراری یا نامعتبر است`);
    ids.add(i.id);
    if (!SCHEDULE_TYPES.includes(i.type)) throw refusal(`${at}: نوع قسط معتبر نیست`);
    if (UNSUPPORTED_BASES[i.basis]) throw refusal(`${at}: مبنای «${UNSUPPORTED_BASES[i.basis]}» در این مرحله پشتیبانی نمی‌شود؛ تاریخ ثابت، تاریخ پیش‌فاکتور یا تاریخ بارنامه را انتخاب کنید`);
    if (!SCHEDULE_BASES.includes(i.basis)) throw refusal(`${at}: مبنای سررسید معتبر نیست`);
    const next = { id: i.id, type: i.type, basis: i.basis };
    if (i.basis === 'fixed_date') {
      if (!isIsoDate(i.date)) throw refusal(`${at}: تاریخ سررسید را وارد کنید`);
      next.date = i.date;
    } else {
      if (!Number.isInteger(i.days) || i.days < 0 || i.days > 3650) throw refusal(`${at}: تعداد روز باید عدد صحیح بین ۰ تا ۳۶۵۰ باشد`);
      next.days = i.days;
    }
    const hasPercent = i.percent !== undefined && i.percent !== null;
    const hasAmount = i.amount !== undefined && i.amount !== null;
    if (hasPercent === hasAmount) throw refusal(`${at}: فقط یکی از درصد یا مبلغ را وارد کنید`);
    if (hasPercent) {
      if (!(i.percent > 0 && i.percent <= 100)) throw refusal(`${at}: درصد باید بین ۰ و ۱۰۰ باشد`);
      next.percent = i.percent;
    } else {
      if (!(i.amount > 0)) throw refusal(`${at}: مبلغ باید بزرگ‌تر از صفر باشد`);
      next.amount = i.amount;
    }
    sum += instalmentAmount(next, num(total));
    if (i.waived) next.waived = { by: String(i.waived.by || ''), at: num(i.waived.at) };
    if (i.auto) next.auto = true;
    return next;
  });
  if (num(total) > 0 && Math.abs(round2(sum) - round2(total)) > 0.01 * out.length) throw refusal('مجموع اقساط باید با مبلغ کل پیش‌فاکتور (یا ۱۰۰٪) برابر باشد');
  return out;
}

export function scheduleClause(schedule, currency = '') {
  return (schedule || []).map((i) => {
    const amount = num(i.percent) > 0 ? `${num(i.percent)}%` : `${num(i.amount).toLocaleString('en-US', { maximumFractionDigits: 2 })}${currency ? ` ${currency}` : ''}`;
    const when = i.basis === 'fixed_date' ? `on ${i.date}`
      : `${i.days > 0 ? `within ${i.days} days from` : 'on'} the ${i.basis === 'bl_date' ? 'BL' : 'PI'} date`;
    return `${amount} ${when}`;
  }).join('; ');
}

export const canAllocatePayment = (user, { recordedBy }) => canDecide(user) || (!!user && recordedBy === user.id);

export function assertBolOpen(bol) {
  if (bol.saved) throw refusal('بارنامه ذخیره شده است؛ ابتدا آن را برای ویرایش باز کنید');
}

export const bolSave = (bol, now) => ({ saved: true, draftSentAt: bol.draftSentAt || now });

export const bolReopen = () => ({ saved: false });

export function bolDraftApproval(bol, approved, by, now) {
  if (approved && !bol.saved) throw refusal('ابتدا بارنامه را ذخیره کنید');
  return approved ? { draftApprovedAt: now, draftApprovedBy: by } : { draftApprovedAt: null, draftApprovedBy: null };
}

const MULTI_KINDS = ['ci', 'pl', 'coo', 'insurance', 'inspection', 'other'];

export const isMultiKind = (kind) => MULTI_KINDS.includes(kind);

export function assertOwnerWritable(owner, state, upload, kind) {
  if (owner === 'issuer') return;
  if (state.cancelled || state.status !== 'approved') throw refusal('این پیش‌فاکتور تأییدشده و فعال نیست؛ فایل آن قابل تغییر نیست');
  if (owner === 'bol' && upload && kind === 'bol' && !state.draftApproved) throw refusal('ابتدا درفت بارنامه را تأیید کنید');
}

export function shippedOf(rec) {
  const items = rec.items || [];
  const sum = (list) => Math.round(list.reduce((s, x) => s + num(x.quantity), 0) * 1000) / 1000;
  const saved = (rec.bols || []).filter((b) => b.saved);
  return { shipped: saved.some((b) => b.quantity == null) ? null : sum(saved), total: sum(items), unit: (items[0] && items[0].unit) || '' };
}
