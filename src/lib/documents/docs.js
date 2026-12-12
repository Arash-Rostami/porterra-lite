import { round2, sheetTotals } from './rules.js';

export const DOC_TYPES = [
  { value: 'pi', label: 'پیش‌فاکتور', file: 'Proforma', needsBol: false },
  { value: 'ci', label: 'فاکتور تجاری', file: 'Invoice', needsBol: true, field: 'ciNo', dateField: 'ciDate' },
  { value: 'pl', label: 'پکینگ لیست', file: 'PackingList', needsBol: true, field: 'plNo', dateField: 'plDate' },
  { value: 'bol', label: 'بارنامه', file: 'BillOfLading', needsBol: true },
];

export const ATTACH_KINDS = { ci: 'فاکتور تجاری', pl: 'پکینگ لیست', bol: 'تصویر بارنامه', coo: 'گواهی مبدأ', insurance: 'بیمه‌نامه', inspection: 'گواهی بازرسی', other: 'سایر' };

export const OTHER_DOC_KINDS = ['coo', 'insurance', 'inspection', 'other'];

export function bolDocState(bol) {
  const files = bol.files || [];
  const copies = bol.copies || {};
  const has = (kind) => files.some((f) => f.kind === kind) || (copies[kind] || 0) > 0;
  return { ci: has('ci'), pl: has('pl'), image: Boolean(bol.image) };
}

export const filesOf = (rec) => [...(rec.files || []), ...(rec.bols || []).flatMap((b) => b.files || [])];

export const docType = (value) => DOC_TYPES.find((d) => d.value === value) || DOC_TYPES[0];

export const printUrl = (id, doc, bolId) => `/documents/print/${encodeURIComponent(id)}?doc=${doc}${bolId ? `&bol=${encodeURIComponent(bolId)}` : ''}`;

export const plNumber = (bol) => bol.plNo || (bol.ciNo ? `${bol.ciNo}-PL` : '');

export const docNumber = (type, rec, bol) => (type.value === 'ci' ? bol.ciNo : type.value === 'pl' ? plNumber(bol) : type.value === 'bol' ? bol.number : rec.number) || rec.number;

export const safeName = (v) => String(v).replace(/[\\/:*?"<>|\s]+/g, '_');

export const copyName = (type, number, version) => `${type.file}_${safeName(number)}_v${version}.pdf`;

export const draftKey = (bolId, kind) => `doc-draft:${bolId}:${kind}`;

export const DUP_DOC_NUMBER = 'این شماره قبلاً برای سند دیگری ثبت شده است';

const num = (v) => Number(v) || 0;
const round3 = (v) => Math.round(v * 1000) / 1000;
const text = (v) => (v == null ? '' : String(v).trim());
const decimal = (v) => {
  if (v == null || v === '') return null;
  const x = Number(String(v).replace(/,/g, ''));
  return Number.isFinite(x) ? x : null;
};
const KG_PER = { MT: 1000, KG: 1 };
const kgOf = (unit, qty) => (KG_PER[text(unit).toUpperCase()] ? round3(num(qty) * KG_PER[text(unit).toUpperCase()]) : null);

export const consigneeOf = (rec) => ({
  id: rec.consigneeId || null,
  name: rec.consigneeName || '',
  nationalId: rec.consigneeNationalId || '',
  commercialCode: rec.consigneeCommercialCode || '',
  address: rec.consigneeAddress || '',
  postal: rec.consigneePostal || '',
  phone: rec.consigneePhone || '',
  email: rec.consigneeEmail || '',
});

function shipRatio(rec, bol) {
  const total = rec.items.reduce((s, it) => s + num(it.quantity), 0);
  return bol && bol.quantity != null && total > 0 ? num(bol.quantity) / total : 1;
}

export function ciDefaults(rec, bol, today) {
  const ratio = shipRatio(rec, bol);
  const bols = rec.bols || [];
  const taken = bols.some((b) => b.id !== bol.id && b.ciNo === rec.number);
  const freight = sheetTotals(rec).freight;
  return {
    seller: rec.issuerName || '',
    no: bol.ciNo || (taken ? `${rec.number}-${bols.findIndex((b) => b.id === bol.id) + 1}` : rec.number),
    date: bol.ciDate || bol.shipped || today,
    currency: rec.currency,
    incoterm: `${rec.incoterm || ''} ${rec.destination || ''}`.trim(),
    freight: freight ? round2(freight * ratio) : null,
    notes: '',
    consignee: consigneeOf(rec),
    items: rec.items.map((it) => ({ name: it.name, quantity: round3(num(it.quantity) * ratio), unit: it.unit || '', price: it.price })),
  };
}

export function plDefaults(rec, bol, ci) {
  const ratio = shipRatio(rec, bol);
  return {
    no: bol.plNo || `${ci.no}-PL`,
    ciNo: ci.no,
    date: bol.plDate || ci.date,
    hs: (rec.items.find((it) => it.hs) || {}).hs || '',
    consignee: ci.consignee,
    items: ci.items.map((it, i) => {
      const gross = rec.items[i] && num(rec.items[i].grossWeight) > 0 ? round3(rec.items[i].grossWeight * ratio) : null;
      return { packages: '', quantity: it.quantity, unit: it.unit, name: it.name, netWeight: kgOf(it.unit, it.quantity), grossWeight: gross };
    }),
  };
}

export function resolveForm(kind, rec, bol, today) {
  const docs = bol.docs || {};
  const ci = { ...ciDefaults(rec, bol, today), ...docs.ci };
  return kind === 'ci' ? ci : { ...plDefaults(rec, bol, ci), ...docs.pl };
}

export function plTotals(pl) {
  const rows = pl.items || [];
  const sum = (key) => round3(rows.reduce((s, r) => s + num(r[key]), 0));
  return { quantity: sum('quantity'), net: sum('netWeight'), gross: sum('grossWeight') };
}

export function docWarnings(ci, pl) {
  const out = [];
  if (!pl) return out;
  if ((pl.items || []).some((r) => !(num(r.grossWeight) > 0))) out.push('وزن ناخالص یک یا چند ردیف پکینگ لیست خالی است');
  if (!text(pl.hs)) out.push('کد HS پکینگ لیست خالی است');
  const kg = ci ? (ci.items || []).map((it) => kgOf(it.unit, it.quantity)) : [];
  if (kg.length && kg.every((x) => x !== null)) {
    const want = round3(kg.reduce((s, x) => s + x, 0));
    const got = plTotals(pl).net;
    if (Math.abs(got - want) > 0.001) out.push(`جمع وزن خالص (${got.toLocaleString('en-US')} کیلوگرم) با مقدار فاکتور (${want.toLocaleString('en-US')} کیلوگرم) برابر نیست`);
  }
  return out;
}

const cleanConsignee = (c) => {
  const v = c || {};
  return {
    id: text(v.id) || null, name: text(v.name) || null, nationalId: text(v.nationalId) || null, commercialCode: text(v.commercialCode) || null,
    address: text(v.address) || null, postal: text(v.postal) || null, phone: text(v.phone) || null, email: text(v.email) || null,
  };
};

const ROW_KEYS = { ci: ['name', 'quantity', 'unit', 'price'], pl: ['packages', 'quantity', 'unit', 'name', 'netWeight', 'grossWeight'] };
const NUMERIC = ['quantity', 'price', 'netWeight', 'grossWeight'];

export function normalizeDocForm(kind, form) {
  const f = form || {};
  const items = (f.items || [])
    .map((r) => Object.fromEntries(ROW_KEYS[kind].map((k) => [k, NUMERIC.includes(k) ? decimal(r[k]) : text(r[k]) || null])))
    .filter((r) => Object.values(r).some((v) => v !== null));
  const head = kind === 'ci'
    ? { seller: text(f.seller) || null, no: text(f.no) || null, date: text(f.date) || null, currency: text(f.currency) || null, incoterm: text(f.incoterm) || null, freight: decimal(f.freight), notes: text(f.notes) || null }
    : { no: text(f.no) || null, ciNo: text(f.ciNo) || null, date: text(f.date) || null, hs: text(f.hs) || null };
  return { ...head, consignee: cleanConsignee(f.consignee), items };
}

const stable = (v) => JSON.stringify(v, (k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x));

export const sameForm = (a, b) => stable(a ?? null) === stable(b ?? null);
