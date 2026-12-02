export const DOC_TYPES = [
  { value: 'pi', label: 'پیش‌فاکتور', file: 'Proforma', needsBol: false },
  { value: 'ci', label: 'فاکتور تجاری', file: 'Invoice', needsBol: true, field: 'ciNo', dateField: 'ciDate' },
  { value: 'pl', label: 'پکینگ لیست', file: 'PackingList', needsBol: true, field: 'plNo', dateField: 'plDate' },
  { value: 'bol', label: 'بارنامه', file: 'BillOfLading', needsBol: true },
];

export const docType = (value) => DOC_TYPES.find((d) => d.value === value) || DOC_TYPES[0];

export const printUrl = (id, doc, bolId) => `/documents/print/${encodeURIComponent(id)}?doc=${doc}${bolId ? `&bol=${encodeURIComponent(bolId)}` : ''}`;

export const plNumber = (bol) => bol.plNo || (bol.ciNo ? `${bol.ciNo}-PL` : '');

export const docNumber = (type, rec, bol) => (type.value === 'ci' ? bol.ciNo : type.value === 'pl' ? plNumber(bol) : type.value === 'bol' ? bol.number : rec.number) || rec.number;

export const safeName = (v) => String(v).replace(/[\\/:*?"<>|\s]+/g, '_');

export const copyName = (type, number, version) => `${type.file}_${safeName(number)}_v${version}.pdf`;
