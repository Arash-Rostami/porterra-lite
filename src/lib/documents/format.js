import Utils from '../utils.js';
import { formatDisplayDate } from '../calendar.js';
import { NO_BOL, SCHEDULE_MISSING_MESSAGE, SHIPMENT_STATUSES, payStateOf, shipOf } from './rules.js';

export const isoDisplay = (iso, calendar) => (iso ? formatDisplayDate(Utils.fromISODate(iso), calendar) : '') || '—';

export const money = (v) => (Number(v) || 0).toLocaleString('en-US', { maximumFractionDigits: 2 });

export const newId = (prefix) => `${prefix}-${Date.now()}-${Math.floor(Math.random() * 10000)}`;

const FIELD_FA = {
  number: 'شماره پیش‌فاکتور', issuerId: 'صادرکننده', date: 'تاریخ', consignee: 'گیرنده', buyer: 'خریدار', incoterm: 'اینکوترم', currency: 'ارز',
  transport: 'نحوه حمل', destination: 'مقصد', supplier: 'تأمین‌کننده', freight: 'هزینه حمل', advancePct: 'درصد پیش‌پرداخت', balanceDue: 'سررسید مانده',
  arrival: 'تاریخ رسیدن', expert: 'کارشناس پرونده', items: 'کالاها', name: 'نام', unit: 'واحد', manufacturer: 'تولیدکننده', grade: 'گرید / مدل', origin: 'مبدا',
  hs: 'کد HS', description: 'توضیحات', packing: 'بسته‌بندی پیش‌فرض', products: 'محصولات', quantity: 'مقدار', price: 'قیمت واحد', netWeight: 'وزن خالص', grossWeight: 'وزن ناخالص', amount: 'مبلغ', rate: 'نرخ', method: 'روش پرداخت',
  note: 'توضیحات', address: 'نشانی', postal: 'کد پستی', email: 'ایمیل', nationalId: 'شناسه ملی', q: 'عبارت جست‌وجو', reason: 'علت', form: 'اطلاعات تکمیلی',
  shipped: 'تاریخ بارگیری', status: 'وضعیت', ciNo: 'شماره فاکتور تجاری', plNo: 'شماره پکینگ لیست', lumpSum: 'مبلغ یکجا', category: 'دسته‌بندی',
  place: 'محل پرداخت', action: 'عملیات', patch: 'تغییرات', payment: 'پرداخت', bol: 'بارنامه', proforma: 'پیش‌فاکتور', '(root)': 'درخواست',
  validity: 'تاریخ اعتبار', freightForwarder: 'حمل‌کننده', countryBeneficiary: 'کشور ذی‌نفع', transShipment: 'انتقال بین کشتی‌ها', countryOrigin: 'کشور مبدا',
  countryDestination: 'کشور مقصد', partialShipment: 'حمل جزئی', relevantLocation: 'محل تحویل مربوطه', portLoading: 'بندر / فرودگاه بارگیری', portDischarge: 'بندر / فرودگاه تخلیه',
  finalDelivery: 'محل نهایی تحویل', packages: 'نوع و تعداد بسته‌بندی', totalGw: 'مجموع وزن ناخالص', deliveryTime: 'زمان تحویل', bankInclude: 'نمایش اطلاعات بانکی',
  placeIssue: 'محل صدور', dateIssue: 'تاریخ صدور', signatory: 'نام امضاکننده',
  'document.upload': 'بارگذاری سند', 'document.delete': 'حذف سند', 'document.restore': 'بازیابی سند', 'bol.quantity': 'مقدار بارنامه',
  'payment.add': 'ثبت پرداخت', 'payment.remove': 'حذف پرداخت', 'bol.add': 'ثبت بارنامه', 'bol.remove': 'حذف بارنامه', 'bol.save': 'ذخیره بارنامه', 'bol.reopen': 'بازگشایی بارنامه', 'bol.approve': 'تأیید پیش‌نویس بارنامه',
  phone: 'تلفن', commercialCode: 'کد تجاری', ci: 'فاکتور تجاری', pl: 'پکینگ لیست',
  paymentSchedule: 'برنامه پرداخت', 'payment.instalment': 'قسط پرداخت',
  total: 'مبلغ کل', contract: 'قرارداد', shipment: 'محموله', notes: 'توضیحات', termsPayment: 'شرایط پرداخت', short: 'نام کوتاه', bank: 'متن اطلاعات بانکی', id: 'شناسه', size: 'تعداد در صفحه', page: 'صفحه',
};

const fieldLabel = (path) => FIELD_FA[path] || path.split('.').map((p) => (/^\d+$/.test(p) ? `ردیف ${Number(p) + 1}` : FIELD_FA[p] || p)).join(' — ');

const changeValue = (v) => (v === true ? 'بله' : v === false ? 'خیر' : v === '' || v == null ? '—' : /^\d{4}-\d{2}-\d{2}$/.test(v) ? v.split('-').reverse().join('.') : String(v));

export const changeText = (c) => `${fieldLabel(c.field)}: از «${changeValue(c.from)}» به «${changeValue(c.to)}»`;

export function cleanErr(err, fallback) {
  const m = err && err.message ? err.message : '';
  if (m.startsWith('VALIDATION')) return m.replace('VALIDATION: ', '');
  const z = m.match(/^Validation \[(.+?)\]:/);
  return z ? `مقدار «${fieldLabel(z[1])}» نامعتبر یا خارج از محدوده است` : `${fallback}؛ دوباره تلاش کنید و اگر ادامه داشت صفحه را تازه کنید`;
}

const TRANSPORT_FA = {
  'OCEAN FREIGHT': 'حمل دریایی', 'OCEAN FREIGHT (FCL)': 'حمل دریایی (کانتینر کامل)', 'OCEAN FREIGHT (LCL)': 'حمل دریایی (کانتینر مشترک)',
  RAILWAY: 'حمل ریلی', 'ROAD / TRUCK': 'حمل جاده‌ای', 'AIR FREIGHT': 'حمل هوایی', MULTIMODAL: 'حمل ترکیبی',
  'MULTIMODAL / OCEAN FREIGHT': 'حمل ترکیبی / دریایی', 'BUYER ARRANGED PICKUP': 'تحویل در مبدا توسط خریدار',
};

const INCOTERM_FA = {
  FOB: 'تحویل روی کشتی', FCA: 'تحویل به حمل‌کننده', CFR: 'هزینه و کرایه', CIF: 'هزینه، بیمه و کرایه', CPT: 'کرایه حمل پرداخت‌شده',
  CIP: 'کرایه و بیمه پرداخت‌شده', EXW: 'تحویل در محل فروشنده', DAP: 'تحویل در مقصد', DDP: 'تحویل با حقوق گمرکی',
};

export const transportLabel = (v) => TRANSPORT_FA[v] || v;
export const transportOptionsOf = (list) => (list || []).map((v) => ({ value: v, label: transportLabel(v) }));
export const incotermOptions = (codes) => codes.map((c) => ({ value: c, label: INCOTERM_FA[c] ? `${c} — ${INCOTERM_FA[c]}` : c }));

const UNIT_FA = { MT: 'تن', KG: 'کیلوگرم' };

export const unitFa = (unit) => UNIT_FA[String(unit || '').toUpperCase()] || unit || '';

export const expertName = (experts, key) => (experts.find((e) => e.key === key) || {}).name || key || '—';

export const STATUS_BADGES = {
  pending: { text: 'در انتظار تأیید', className: '-warn' },
  approved: { text: 'تأیید شده', className: '-success' },
  rejected: { text: 'رد شده', className: '-fail' },
};

export const statusBadge = (rec) => (rec.cancelled ? { text: 'لغو شده', className: '-none' } : STATUS_BADGES[rec.status]);

export const KIND_STYLE = {
  pi: { tone: '-none', icon: 'DocumentIcon', label: 'صدور پیش‌فاکتور' },
  arrival: { tone: '-teal', icon: 'FlagIcon', label: 'رسیدن پیش‌فاکتور' },
  shipment: { tone: '-progress', icon: 'UploadIcon', label: 'بارگیری' },
  bolArrival: { tone: '-teal', icon: 'FlagIcon', label: 'رسیدن بارنامه' },
  received: { tone: '-success', icon: 'CheckIcon', label: 'دریافتی' },
  dueAdv: { tone: '-warn', icon: 'CalendarIcon', label: 'سررسید پیش‌پرداخت' },
  dueBal: { tone: '-warn', icon: 'CalendarIcon', label: 'سررسید مانده' },
  overdue: { tone: '-fail', icon: 'XCircleIcon', label: 'سررسید گذشته' },
  reminder: { tone: '-violet', icon: 'BellIcon', label: 'یادآوری' },
};

export const PAY_BADGES = {
  none: { text: 'بدون دریافتی', className: '-none' },
  adv: { text: 'پیش‌پرداخت شده', className: '-progress' },
  part: { text: 'بخشی پرداخت‌شده', className: '-warn' },
  paid: { text: 'تسویه', className: '-success' },
  overdue: { text: 'معوق', className: '-fail' },
  credit: { text: 'اعتبار مشتری', className: '-teal' },
};

export const SHIP_BADGES = {
  [NO_BOL]: '-none',
  [SHIPMENT_STATUSES[0]]: '-warn',
  [SHIPMENT_STATUSES[1]]: '-violet',
  [SHIPMENT_STATUSES[2]]: '-progress',
  [SHIPMENT_STATUSES[3]]: '-teal',
  [SHIPMENT_STATUSES[4]]: '-success',
};

export const STRIP_STEPS = ['صدور', 'تأیید', 'پیش‌پرداخت', 'بارنامه', 'در راه', 'رسیده', 'تسویه'];

export function payBadge(rec) {
  const key = payStateOf(rec);
  if (!key) return null;
  const badge = PAY_BADGES[key];
  return key === 'overdue' ? { ...badge, text: `${badge.text} (${rec.overdue.days.toLocaleString('en-US')} روز)` } : badge;
}

export function shipBadge(rec) {
  const ship = rec.ship !== undefined ? rec.ship : shipOf(rec);
  if (!ship) return null;
  const parts = ship.parts > 1 && ship.arrived > 0 && ship.arrived < ship.parts ? ` · ${ship.arrived.toLocaleString('en-US')} از ${ship.parts.toLocaleString('en-US')} پارت رسیده` : '';
  return { text: ship.status + parts, className: SHIP_BADGES[ship.status], late: ship.late, arrBal: ship.arrBal };
}

export const STAGE_BADGES = {
  pend: { text: 'در انتظار تأیید', className: '-none' },
  noadv: { text: 'تأیید شده · بدون دریافتی', className: '-warn' },
  adv: { text: 'دریافتی دارد · قبل از حمل', className: '-progress' },
  ship: { text: 'بارنامه دارد · در راه', className: '-progress' },
  arr: { text: 'رسیده · مانده دارد', className: '-progress' },
  done: { text: 'تسویه شده', className: '-success' },
  rej: { text: 'رد شده / لغو', className: '-fail' },
};

export const TASK_TONES = {
  urgent: { text: 'فوری', className: '-fail' },
  today: { text: 'امروز', className: '-warn' },
  info: { text: 'اطلاع', className: '-progress' },
};

const sum = (t) => `${money(t.amount)} ${t.currency}`;
const num = (n) => (n || 0).toLocaleString('en-US');

export const TASK_KINDS = {
  overdue: { icon: 'PlusIcon', action: 'ثبت پرداخت', tab: 'payments', text: (t) => `معوق ${num(t.days)} روز · ${sum(t)}` },
  dueToday: { icon: 'PlusIcon', action: 'ثبت پرداخت', tab: 'payments', text: (t) => `سررسید پرداخت امروز · ${sum(t)}` },
  arrBal: { icon: 'PlusIcon', action: 'ثبت پرداخت', tab: 'payments', text: (t) => `رسیده به مقصد با مانده ${sum(t)}` },
  noReceipt: { icon: 'UploadIcon', action: 'بارگذاری فیش', tab: 'payments', text: (t) => `${num(t.n)} پرداخت بدون فیش` },
  minorGap: { icon: 'CheckIcon', action: 'بخشودن', tab: 'payments', admin: true, text: (t) => `اختلاف جزئی ${sum(t)}` },
  noSchedule: { icon: 'PencilIcon', action: 'تکمیل برنامه پرداخت', tab: 'payments', text: () => SCHEDULE_MISSING_MESSAGE },
  rejected: { icon: 'PencilIcon', action: 'اصلاح', tab: 'main', text: () => 'پیش‌فاکتور رد شده و نیاز به اصلاح دارد' },
  shipLate: { icon: 'PencilIcon', action: 'تغییر وضعیت محموله', tab: 'bols', text: () => 'تأخیر محموله؛ تاریخ رسیدن گذشته است' },
  arrival: { icon: 'PencilIcon', action: 'تغییر وضعیت محموله', tab: 'bols', text: () => 'رسیدن محموله تا ۳ روز آینده یا گذشته است' },
  draft: { icon: 'CheckIcon', action: 'تأیید درفت', tab: 'bols', text: (t) => `${num(t.n)} درفت بارنامه تأیید نشده` },
  bolDocs: { icon: 'UploadIcon', action: 'صدور / بارگذاری', tab: 'bols', text: (t) => `${num(t.n)} بارنامه بدون فاکتور تجاری یا پکینگ لیست` },
  bolImage: { icon: 'UploadIcon', action: 'بارگذاری تصویر', tab: 'bols', text: (t) => `${num(t.n)} بارنامه بدون تصویر` },
  consignee: { icon: 'PencilIcon', action: 'تکمیل گیرنده', tab: 'main', admin: true, text: () => 'شناسه ملی یا آدرس گیرنده ثبت نشده است' },
};
