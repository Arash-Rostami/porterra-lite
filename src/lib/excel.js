import Utils from './utils.js';
import { coordLabel, coordCodeFromLabel, effectiveResult, TEMP_OPTS } from './filters.js';
import { companyKey } from './companies.js';
import { expertName, payBadge, shipBadge, statusBadge, transportLabel } from './documents/format.js';

const IMPORT_ALIASES = {
  coordinator: ['coordinator', 'کارشناس', 'هماهنگ کننده', 'هماهنگ\u200cکننده'],
  company: ['company', 'شرکت', 'نام شرکت'],
  name: ['name', 'مخاطب', 'نام مخاطب', 'نام'],
  phone: ['phone', 'تلفن', 'شماره تلفن'],
  product: ['product', 'محصول'],
  category: ['product category', 'دسته محصول', 'دسته'],
  source: ['lead source', 'منبع سرنخ', 'منبع'],
  date: ['date of contact', 'تاریخ تماس', 'تاریخ'],
  result: ['result', 'نتیجه', 'وضعیت'],
  notes: ['notes', 'یادداشت'],
  converted: ['سرنخ تبدیل‌شده', 'converted'],
};

export async function exportToExcel(records) {
  if (!records.length) return { ok: false, reason: 'empty' };
  const XLSX = await import('xlsx');
  const rows = records.map((r) => ({
    'کارشناس': r.coordinator ? coordLabel(r.coordinator) : '',
    'شرکت': r.company || '',
    'مخاطب': r.name || '',
    'تلفن': r.phone || '',
    'محصول': r.product || '',
    'دسته محصول': r.category || '',
    'منبع سرنخ': r.source || '',
    'تاریخ تماس': r.date || '',
    'وضعیت': effectiveResult(r) || '',
    'دما': (TEMP_OPTS.find((t) => t.value === r.temp) || {}).label || '',
    'تعداد تماس': r.calls || '',
    'سرنخ تبدیل‌شده': r.converted ? 'بله' : 'خیر',
    'یادداشت': r.notes || '',
  }));
  const ws = XLSX.utils.json_to_sheet(rows);
  ws['!cols'] = [{ wch: 10 }, { wch: 26 }, { wch: 20 }, { wch: 16 }, { wch: 16 }, { wch: 16 }, { wch: 20 }, { wch: 12 }, { wch: 14 }, { wch: 14 }, { wch: 10 }, { wch: 14 }, { wch: 40 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'سرنخ‌ها');
  const today = new Date();
  const fname = 'سرنخ‌ها-' + today.getFullYear() + '-' + String(today.getMonth() + 1).padStart(2, '0') + '-' + String(today.getDate()).padStart(2, '0') + '.xlsx';
  XLSX.writeFile(wb, fname);
  return { ok: true, count: records.length };
}

export async function exportProductsToExcel(products) {
  if (!products.length) return { ok: false, reason: 'empty' };
  const XLSX = await import('xlsx');
  const rows = products.map((p) => ({
    'نام محصول': p.name || '',
    'دسته‌بندی': p.category || '',
    'تاریخ ثبت': p.createdAt ? Utils.formatTs(p.createdAt, 'gregorian') : '',
  }));
  const ws = XLSX.utils.json_to_sheet(rows);
  ws['!cols'] = [{ wch: 26 }, { wch: 18 }, { wch: 20 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'محصولات');
  const today = new Date();
  const fname = 'محصولات-' + today.getFullYear() + '-' + String(today.getMonth() + 1).padStart(2, '0') + '-' + String(today.getDate()).padStart(2, '0') + '.xlsx';
  XLSX.writeFile(wb, fname);
  return { ok: true, count: products.length };
}

const yesNo = (v) => (v ? 'بله' : 'خیر');
const hasNot = (v) => (v ? 'دارد' : 'ندارد');

function proformaSheets(records, experts) {
  const sheets = [{
    name: 'پیش‌فاکتورها',
    rows: [['شماره پیش‌فاکتور', 'تاریخ', 'شرکت', 'خریدار', 'کالا', 'مقدار', 'مبلغ', 'ارز', 'وضعیت', 'درصد پیش‌پرداخت', 'پرداخت‌شده', 'مانده قابل تسویه', 'ثبت‌کننده', 'کارشناس پرونده', 'تصمیم‌گیرنده', 'علت رد', 'وضعیت پرداخت', 'وضعیت محموله']]
      .concat(records.map((r) => [r.number, r.date, r.issuerName, r.buyer, r.goods, r.quantity, r.total, r.currency, statusBadge(r).text, r.advancePct ?? '', r.paid, r.remaining, expertName(experts, r.issuedBy), expertName(experts, r.expert || r.issuedBy), r.decidedBy || '', r.rejectReason || '', (payBadge(r) || {}).text || '', (shipBadge(r) || {}).text || ''])),
  }];
  const detailed = records.filter((r) => Array.isArray(r.items));
  if (!detailed.length) return sheets;
  const flat = (head, key, row) => [head, ...detailed.flatMap((r) => r[key].map((x, i) => [r.number, r.buyer, ...row(x, i, r)]))];
  sheets.push(
    { name: 'اقلام', rows: flat(['شماره پیش‌فاکتور', 'خریدار', 'ردیف', 'کالا', 'گرید', 'تولیدکننده', 'مبدا', 'کد HS', 'واحد', 'مقدار', 'قیمت واحد', 'مبلغ', 'وزن خالص', 'وزن ناخالص'], 'items', (x, i) => [i + 1, x.name, x.grade || '', x.manufacturer || '', x.origin || '', x.hs || '', x.unit || '', x.quantity, x.price, Math.round(x.quantity * x.price * 100) / 100, x.netWeight ?? '', x.grossWeight ?? '']) },
    { name: 'پرداخت‌ها', rows: flat(['شماره پیش‌فاکتور', 'خریدار', 'نوع', 'تاریخ', 'مبلغ (ارز پیش‌فاکتور)', 'ارز', 'ثبت‌کننده', 'فیش', 'مبلغ اصلی', 'ارز اصلی', 'نرخ (۱ دلار=؟)', 'محل', 'روش'], 'payments', (p, i, r) => [p.category || `مرحله ${i + 1}`, p.date, p.amount, r.currency, p.recordedByName || '', hasNot(p.receipt), p.original, p.currency, p.rate, p.place || '', p.method || '']) },
    { name: 'بارنامه‌ها', rows: flat(['شماره پیش‌فاکتور', 'خریدار', 'شماره بارنامه', 'روش حمل', 'تاریخ حرکت', 'تاریخ تقریبی رسیدن', 'وضعیت', 'شماره فاکتور', 'شماره پکینگ', 'درفت ارسال شد', 'درفت تأیید شد', 'تصویر بارنامه'], 'bols', (b) => [b.number || '', transportLabel(b.transport || ''), b.shipped || '', b.arrival || '', b.status, b.ciNo || '', b.plNo || '', yesNo(b.draftSentAt), yesNo(b.draftApprovedAt), hasNot(b.image)]) },
  );
  return sheets;
}

export async function exportProformasToExcel(records, experts, name = 'پیش‌فاکتورها') {
  if (!records.length) return { ok: false, reason: 'empty' };
  const XLSX = await import('xlsx');
  const wb = XLSX.utils.book_new();
  for (const s of proformaSheets(records, experts)) {
    const ws = XLSX.utils.aoa_to_sheet(s.rows);
    ws['!cols'] = s.rows[0].map((_, i) => ({ wch: Math.min(40, Math.max(10, ...s.rows.map((r) => String(r[i] ?? '').length))) }));
    XLSX.utils.book_append_sheet(wb, ws, s.name);
  }
  wb.Workbook = { Views: [{ RTL: true }] };
  const today = new Date();
  XLSX.writeFile(wb, name.replace(/[\\/:*?"<>|]+/g, '_') + '-' + today.getFullYear() + '-' + String(today.getMonth() + 1).padStart(2, '0') + '-' + String(today.getDate()).padStart(2, '0') + '.xlsx');
  return { ok: true, count: records.length };
}

const FORMULA_START = /^[\s\u0000-\u001f]*[=+\-@]/;

export const csvSafe = (rows) => rows.map((r) => r.map((v) => (typeof v === 'string' && FORMULA_START.test(v) ? "'" + v : v)));

export async function saveSheet(rows, sheet, name, format = 'xlsx') {
  if (rows.length < 2) return { ok: false, reason: 'empty' };
  const csv = format === 'csv';
  const data = csv ? csvSafe(rows) : rows;
  const XLSX = await import('xlsx');
  const ws = XLSX.utils.aoa_to_sheet(data);
  ws['!cols'] = rows[0].map((_, i) => ({ wch: Math.min(40, Math.max(10, ...rows.map((r) => String(r[i] ?? '').length))) }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheet);
  wb.Workbook = { Views: [{ RTL: true }] };
  const today = new Date();
  const file = name + '-' + today.getFullYear() + '-' + String(today.getMonth() + 1).padStart(2, '0') + '-' + String(today.getDate()).padStart(2, '0') + (csv ? '.csv' : '.xlsx');
  if (csv) XLSX.writeFile(wb, file, { bookType: 'csv' });
  else XLSX.writeFile(wb, file);
  return { ok: true, count: rows.length - 1 };
}

export const exportConsigneesToExcel = (rows) => saveSheet(
  [['نام', 'شناسه ملی/ثبت', 'کد تجاری', 'ایمیل', 'تلفن', 'کد پستی', 'نشانی', 'تاریخ ثبت']].concat(rows.map((c) => [c.name, c.nationalId || '', c.commercialCode || '', c.email || '', c.phone || '', c.postal || '', c.address || '', c.createdAt ? new Date(c.createdAt).toLocaleDateString('en-CA', { timeZone: 'Asia/Tehran' }) : ''])),
  'گیرندگان',
  'گیرندگان',
);

export const exportCustomersToExcel = (rows, format) => saveSheet(
  [['خریدار', 'تعداد پیش‌فاکتور', 'تأییدشده USD', 'دریافتی USD', 'مانده USD', 'معوقه USD', 'بیشترین تأخیر (روز)', 'آخرین دریافتی']].concat(rows.map((c) => [c.buyer, c.n, c.usdApproved, c.usdPaid, c.usdRem, c.usdOverdue, c.maxDays, c.lastPay || ''])),
  'مشتریان',
  'مشتریان',
  format,
);

export const exportFactRowsToExcel = (rows, experts, format) => saveSheet(
  [['شماره پیش‌فاکتور', 'تاریخ', 'خریدار', 'کارشناس', 'تأمین‌کننده', 'کالا', 'مقدار', 'ارز', 'مبلغ کل', 'پرداخت‌شده', 'مانده', 'مبلغ معوق', 'روز تأخیر', 'وضعیت', 'لغو شده', 'قرارداد', 'اینکوترمز', 'مقصد', 'صادرکننده', 'تعداد بارنامه']].concat(rows.map((r) => [r.number, r.date, r.buyer, expertName(experts, r.expert), r.supplier || '', r.goods || '', r.quantity ?? '', r.currency, Number(r.total), Number(r.paid), Number(r.rem), Number(r.odAmount) || 0, Number(r.odDays) || 0, statusBadge(r).text, yesNo(r.cancelled), r.contract || '', r.incoterm || '', r.destination || '', r.issuerName || '', Number(r.bols) || 0])),
  'جست‌وجوی اسناد',
  'جست‌وجوی-اسناد',
  format,
);

export const exportEventsToExcel = async (rows, format) => {
  const { EVENT_TITLES } = await import('./documents/stats.js');
  return saveSheet(
  [['نوع', 'تاریخ', 'شماره پیش‌فاکتور', 'خریدار', 'شرح', 'مبلغ', 'ارز']].concat(rows.map((e) => [EVENT_TITLES[e.kind] || e.kind, e.date, e.number, e.buyer || '', e.label || '', e.amount ?? '', e.currency || ''])),
  'رویدادها',
  'گزارش-رویدادها',
  format,
  );
};

export const exportShipmentsToExcel = async (items, format) => {
  const { PORTS } = await import('./documents/ports.js');
  return saveSheet(
  [['شماره پیش‌فاکتور', 'خریدار', 'تأمین‌کننده', 'مبدأ', 'مقصد', 'وضعیت', 'دیرکرد ورود', 'معوق مالی', 'شماره بارنامه', 'تاریخ حرکت', 'موعد رسیدن']].concat(items.map((it) => [it.row.number, it.row.buyer, it.row.supplier || '', PORTS[it.from].fa, PORTS[it.to].fa, it.label, yesNo(it.late), yesNo(it.overdue), it.row.bolNumber || '', it.ship, it.eta])),
  'محموله‌ها',
  'محموله‌های-در-راه',
  format,
  );
};

export const exportTariffToExcel = (rows) => saveSheet(
  [['کد تعرفه', 'شرح کالا', 'English', 'حقوق ورودی ٪', 'گروه کالایی', 'اولویت ارزی', 'تعداد ضوابط']].concat(rows.map((t) => [t.code, t.description || '', t.english || '', t.duty ?? '', t.group || '', t.priority ?? '', Array.isArray(t.regulations) ? t.regulations.length : (t.regulations ?? 0)])),
  'تعرفه',
  'تعرفه',
);

export async function downloadImportTemplate() {
  const XLSX = await import('xlsx');
  const headers = ['کارشناس', 'شرکت', 'مخاطب', 'تلفن', 'محصول', 'دسته محصول', 'منبع سرنخ', 'تاریخ تماس', 'نتیجه', 'سرنخ تبدیل‌شده', 'یادداشت'];
  const sample = [{
    'کارشناس': 'فرناز', 'شرکت': 'شرکت نمونه صنعت', 'مخاطب': 'آقای محمدی', 'تلفن': '09121234567',
    'محصول': 'PVC', 'دسته محصول': 'Polymer', 'منبع سرنخ': 'نمایشگاه', 'تاریخ تماس': '14.07.2026',
    'نتیجه': 'در حال پیگیری', 'سرنخ تبدیل‌شده': 'خیر',
    'یادداشت': 'این یک ردیف نمونه‌ست — پاکش کن و ردیف‌های خودت رو جایگزین کن',
  }];
  const ws = XLSX.utils.json_to_sheet(sample, { header: headers });
  ws['!cols'] = headers.map(() => ({ wch: 18 }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'سرنخ‌های جدید');
  XLSX.writeFile(wb, 'قالب-ورود-سرنخ.xlsx');
}

function findImportField(rowObj, aliases) {
  const keys = Object.keys(rowObj);
  for (const alias of aliases) {
    const found = keys.find((k) => k.toString().trim().toLowerCase() === alias);
    if (found && rowObj[found] !== null && rowObj[found] !== '' && rowObj[found] !== undefined) return rowObj[found];
  }
  return null;
}

function normalizeImportCoordinator(v) {
  if (v == null) return null;
  const s = String(v).trim();
  const fromLabel = coordCodeFromLabel(s);
  if (fromLabel) return fromLabel;
  if (s === 'فرناز') return 'FARNAZ';
  if (s === 'پردیس') return 'PARDIS';
  if (s === 'زهره') return 'ZOHREH';
  return s.toUpperCase() === 'FARNAZ' || s.toUpperCase() === 'PARDIS' || s.toUpperCase() === 'ZOHREH' ? s.toUpperCase() : s;
}

function normalizeImportDate(v) {
  if (v == null) return null;
  if (v instanceof Date) {
    return String(v.getDate()).padStart(2, '0') + '.' + String(v.getMonth() + 1).padStart(2, '0') + '.' + v.getFullYear();
  }
  return String(v).trim();
}

function normalizeImportConverted(v) {
  if (v == null) return false;
  if (typeof v === 'boolean') return v;
  const s = String(v).trim().toLowerCase();
  return ['بله', 'true', 'yes', '1', 'y'].includes(s);
}

// Legacy/alias free-text category names (from older exports or external sources) that should
// resolve to the same canonical category as 'Chemical/Polymer' — same mapping documented for
// the categories migration (Polymer/Petrochemical/Chemical -> CAT-chempoly).
const CATEGORY_ALIASES_OF_CHEMPOLY = ['polymer', 'petrochemical', 'chemical'];

// Called by the import UI after parseImportFile, with the live `categories` list — kept
// separate from parseImportFile itself (which returns data only, no store/categories access)
// so "read the file" stays decoupled from "resolve against current app state".
export function resolveImportCategoryIds(records, categories) {
  const catIndex = new Map(categories.map((c) => [Utils.normSpace(c.name).toLowerCase(), c.id]));
  const chemPolyId = catIndex.get('chemical/polymer');
  if (chemPolyId) {
    for (const alias of CATEGORY_ALIASES_OF_CHEMPOLY) catIndex.set(alias, chemPolyId);
  }
  return records.map((r) => {
    const { category, ...rest } = r;
    return { ...rest, categoryId: catIndex.get(Utils.normSpace(category || '').toLowerCase()) || null };
  });
}

export async function parseImportFile(file) {
  const XLSX = await import('xlsx');
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array', cellDates: true });
  const sheetName = wb.SheetNames[0];
  const ws = wb.Sheets[sheetName];
  const rows = XLSX.utils.sheet_to_json(ws, { defval: null });
  let imported = 0, skipped = 0;
  const newRecords = [];
  const stamp = Date.now();
  for (const row of rows) {
    const company = findImportField(row, IMPORT_ALIASES.company);
    if (!company || !String(company).trim()) { skipped++; continue; }
    newRecords.push({
      id: 'IMP-' + stamp + '-' + newRecords.length,
      converted: normalizeImportConverted(findImportField(row, IMPORT_ALIASES.converted)),
      coordinator: normalizeImportCoordinator(findImportField(row, IMPORT_ALIASES.coordinator)),
      company: String(company).trim(),
      name: findImportField(row, IMPORT_ALIASES.name),
      phone: findImportField(row, IMPORT_ALIASES.phone) != null ? String(findImportField(row, IMPORT_ALIASES.phone)).trim() : null,
      product: findImportField(row, IMPORT_ALIASES.product),
      category: findImportField(row, IMPORT_ALIASES.category),
      source: findImportField(row, IMPORT_ALIASES.source),
      date: normalizeImportDate(findImportField(row, IMPORT_ALIASES.date)),
      result: findImportField(row, IMPORT_ALIASES.result),
      notes: findImportField(row, IMPORT_ALIASES.notes),
    });
    imported++;
  }
  return { imported, skipped, newRecords };
}

export function countDuplicates(existingRecords, newRecords) {
  const existingCompanies = new Set(existingRecords.map((r) => companyKey(r.company)));
  return newRecords.filter((r) => existingCompanies.has(companyKey(r.company))).length;
}
