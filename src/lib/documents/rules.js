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

const DEFAULT_SETTINGS = { fx: FX_DEFAULT, advDays: 7, balDays: 60, transportModes: [], receiptRequired: true };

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

export function sheetTotals(rec) {
  const cfg = incotermConfig(rec.incoterm, Boolean(rec.form && rec.form.lumpSum) || !(num(rec.freight) > 0));
  const freight = cfg.showFreight ? num(rec.freight) : 0;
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
const DIFF_HEAD_TERMS = ['currency', 'transport', 'destination', 'supplier', 'freight', 'total', 'advancePct', 'balanceDue', 'arrival', 'expert', 'contract', 'shipment'];
const DIFF_CONSIGNEE = [['name', 'consigneeName'], ['nationalId', 'consigneeNationalId'], ['address', 'consigneeAddress'], ['postal', 'consigneePostal'], ['email', 'consigneeEmail']];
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

export const PAYMENT_DATE_MESSAGE = 'تاریخ پرداخت نمی‌تواند در آینده باشد. لطفاً تاریخ را دوباره بررسی کنید.';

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

export function assertBolOpen(bol) {
  if (bol.saved) throw refusal('بارنامه ذخیره شده است؛ ابتدا آن را برای ویرایش باز کنید');
}

export const bolSave = (bol, now) => ({ saved: true, draftSentAt: bol.draftSentAt || now });

export const bolReopen = () => ({ saved: false });

export function bolDraftApproval(bol, approved, by, now) {
  if (approved && !bol.saved) throw refusal('ابتدا بارنامه را ذخیره کنید');
  return approved ? { draftApprovedAt: now, draftApprovedBy: by } : { draftApprovedAt: null, draftApprovedBy: null };
}

export function assertOwnerWritable(owner, state, upload) {
  if (owner === 'issuer') return;
  if (state.cancelled || state.status !== 'approved') throw refusal('این پیش‌فاکتور تأییدشده و فعال نیست؛ فایل آن قابل تغییر نیست');
  if (owner === 'bol' && upload && !state.draftApproved) throw refusal('ابتدا درفت بارنامه را تأیید کنید');
}
