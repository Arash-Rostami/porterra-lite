export const DOC_TYPES = [
  { value: 'pi', label: 'پیش‌فاکتور', file: 'Proforma', needsBol: false },
  { value: 'ci', label: 'فاکتور تجاری', file: 'Invoice', needsBol: true, field: 'ciNo', dateField: 'ciDate' },
  { value: 'pl', label: 'پکینگ لیست', file: 'PackingList', needsBol: true, field: 'plNo', dateField: 'plDate' },
  { value: 'bol', label: 'بارنامه', file: 'BillOfLading', needsBol: true },
];

export const docType = (value) => DOC_TYPES.find((d) => d.value === value) || DOC_TYPES[0];

export const printUrl = (id, doc, bolId) => `/documents/print/${encodeURIComponent(id)}?doc=${doc}${bolId ? `&bol=${encodeURIComponent(bolId)}` : ''}`;

export const docNumber = (type, rec, bol) => (type.value === 'ci' ? bol.ciNo : type.value === 'pl' ? bol.plNo : type.value === 'bol' ? bol.number : rec.number) || 'draft';

export const safeName = (v) => String(v).replace(/[\\/:*?"<>|\s]+/g, '_');
