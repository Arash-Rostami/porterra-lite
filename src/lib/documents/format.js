import Utils from '../utils.js';
import { formatDisplayDate } from '../calendar.js';

export const isoDisplay = (iso, calendar) => (iso ? formatDisplayDate(Utils.fromISODate(iso), calendar) : '') || '—';

export const money = (v) => (Number(v) || 0).toLocaleString('en-US', { maximumFractionDigits: 2 });

export const newId = (prefix) => `${prefix}-${Date.now()}-${Math.floor(Math.random() * 10000)}`;

const FIELD_FA = {
  number: 'شماره پیش‌فاکتور', issuerId: 'صادرکننده', date: 'تاریخ', consignee: 'گیرنده', buyer: 'خریدار', incoterm: 'اینکوترم', currency: 'ارز',
  transport: 'نحوه حمل', destination: 'مقصد', supplier: 'تأمین‌کننده', freight: 'هزینه حمل', advancePct: 'درصد پیش‌پرداخت', balanceDue: 'سررسید مانده',
  arrival: 'تاریخ رسیدن', expert: 'کارشناس پرونده', items: 'کالاها', name: 'نام', unit: 'واحد', manufacturer: 'تولیدکننده', grade: 'گرید / مدل', origin: 'مبدا',
  hs: 'کد HS', quantity: 'مقدار', price: 'قیمت واحد', netWeight: 'وزن خالص', grossWeight: 'وزن ناخالص', amount: 'مبلغ', rate: 'نرخ', method: 'روش پرداخت',
  note: 'توضیحات', address: 'نشانی', postal: 'کد پستی', email: 'ایمیل', nationalId: 'شناسه ملی', q: 'عبارت جست‌وجو', reason: 'علت', form: 'اطلاعات تکمیلی',
  shipped: 'تاریخ بارگیری', status: 'وضعیت', ciNo: 'شماره فاکتور تجاری', plNo: 'شماره پکینگ لیست', lumpSum: 'مبلغ یکجا', category: 'دسته‌بندی',
  place: 'محل پرداخت', action: 'عملیات', patch: 'تغییرات', payment: 'پرداخت', bol: 'بارنامه', proforma: 'پیش‌فاکتور', '(root)': 'درخواست',
  validity: 'تاریخ اعتبار', freightForwarder: 'حمل‌کننده', countryBeneficiary: 'کشور ذی‌نفع', transShipment: 'انتقال بین کشتی‌ها', countryOrigin: 'کشور مبدا',
  countryDestination: 'کشور مقصد', partialShipment: 'حمل جزئی', relevantLocation: 'محل تحویل مربوطه', portLoading: 'بندر / فرودگاه بارگیری', portDischarge: 'بندر / فرودگاه تخلیه',
  finalDelivery: 'محل نهایی تحویل', packages: 'نوع و تعداد بسته‌بندی', totalGw: 'مجموع وزن ناخالص', deliveryTime: 'زمان تحویل', bankInclude: 'نمایش اطلاعات بانکی',
  placeIssue: 'محل صدور', dateIssue: 'تاریخ صدور', signatory: 'نام امضاکننده',
  total: 'مبلغ کل', contract: 'قرارداد', shipment: 'محموله', notes: 'توضیحات', termsPayment: 'شرایط پرداخت', short: 'نام کوتاه', bank: 'متن اطلاعات بانکی', id: 'شناسه', size: 'تعداد در صفحه', page: 'صفحه',
};

export const fieldLabel = (path) => path.split('.').map((p) => (/^\d+$/.test(p) ? `ردیف ${Number(p) + 1}` : FIELD_FA[p] || p)).join(' — ');

const changeValue = (v) => (v === true ? 'بله' : v === false ? 'خیر' : v === '' || v == null ? '—' : /^\d{4}-\d{2}-\d{2}$/.test(v) ? v.split('-').reverse().join('.') : String(v));

export const changeText = (c) => `${fieldLabel(c.field)}: از «${changeValue(c.from)}» به «${changeValue(c.to)}»`;

export function cleanErr(err, fallback) {
  const m = err && err.message ? err.message : '';
  if (m.startsWith('VALIDATION')) return m.replace('VALIDATION: ', '');
  const z = m.match(/^Validation \[(.+?)\]:/);
  return z ? `مقدار «${fieldLabel(z[1])}» نامعتبر یا خارج از محدوده است` : fallback;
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

export const expertName = (experts, key) => (experts.find((e) => e.key === key) || {}).name || key || '—';

export const STATUS_BADGES = {
  pending: { text: 'در انتظار تأیید', className: '-warn' },
  approved: { text: 'تأیید شده', className: '-success' },
  rejected: { text: 'رد شده', className: '-fail' },
};

export const statusBadge = (rec) => (rec.cancelled ? { text: 'لغو شده', className: '-none' } : STATUS_BADGES[rec.status]);

export const STAGE_BADGES = {
  pend: { text: 'در انتظار تأیید', className: '-none' },
  noadv: { text: 'تأیید شده · بدون دریافتی', className: '-warn' },
  adv: { text: 'دریافتی دارد · قبل از حمل', className: '-progress' },
  ship: { text: 'بارنامه دارد · در راه', className: '-progress' },
  arr: { text: 'رسیده · مانده دارد', className: '-progress' },
  done: { text: 'تسویه شده', className: '-success' },
  rej: { text: 'رد شده / لغو', className: '-fail' },
};
