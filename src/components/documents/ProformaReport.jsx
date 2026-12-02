'use client';
import { useMemo, useState } from 'react';
import ReportBuilder from '../reports/ReportBuilder.jsx';
import { summaryAction } from '../../lib/documents/api.js';
import { FX_DEFAULT, INCOTERMS } from '../../lib/documents/rules.js';
import { expertName, incotermOptions, isoDisplay, money, statusBadge, STATUS_BADGES } from '../../lib/documents/format.js';
import { useDocSettings, useRemoteList } from './hooks.js';

const MAX_ROWS = 500;
const EMPTY = { status: '', expert: '', issuer: '', currency: '', incoterm: '', destination: '', supplier: '', overdue: '', from: '', to: '' };
const STATUS_OPTS = [...Object.entries(STATUS_BADGES).map(([value, b]) => ({ value, label: b.text })), { value: 'cancelled', label: 'لغو شده' }];
const OVERDUE_OPTS = [{ value: '1', label: 'فقط معوق‌ها' }];
const INCOTERM_OPTS = incotermOptions(Object.keys(INCOTERMS));
const csv = (v) => (Array.isArray(v) ? v.join(',') : v || '');
const distinct = (rows, key) => [...new Set(rows.map((r) => r[key]).filter(Boolean))].sort((a, b) => a.localeCompare(b));
const fetchRows = (params) => summaryAction({ view: 'rows', size: MAX_ROWS, ...params });

export default function ProformaReport({ initial, experts, issuers }) {
  const settings = useDocSettings();
  const [params, setParams] = useState(EMPTY);
  const { data, failed, stale, retry } = useRemoteList(initial, fetchRows, params);
  const destinationOpts = useMemo(() => distinct(initial.rows, 'destination'), [initial]);
  const supplierOpts = useMemo(() => distinct(initial.rows, 'supplier'), [initial]);
  const currencyOpts = Object.keys(settings?.fx || FX_DEFAULT);

  const columns = useMemo(() => [
    { key: 'number', label: 'شماره', default: true, value: (r) => r.number },
    { key: 'date', label: 'تاریخ', default: true, value: (r, cal) => isoDisplay(r.date, cal) },
    { key: 'buyer', label: 'خریدار', default: true, value: (r) => r.buyer },
    { key: 'expert', label: 'کارشناس', value: (r) => expertName(experts, r.expert) },
    { key: 'supplier', label: 'تأمین‌کننده', value: (r) => r.supplier || '—' },
    { key: 'goods', label: 'کالا', value: (r) => r.goods || '—' },
    { key: 'quantity', label: 'مقدار', value: (r) => r.quantity || '—' },
    { key: 'currency', label: 'ارز', value: (r) => r.currency },
    { key: 'total', label: 'مبلغ کل', default: true, value: (r) => money(r.total), raw: (r) => Number(r.total) || 0 },
    { key: 'paid', label: 'پرداخت‌شده', default: true, value: (r) => money(r.paid), raw: (r) => Number(r.paid) || 0 },
    { key: 'rem', label: 'مانده', default: true, value: (r) => money(r.rem), raw: (r) => Number(r.rem) || 0 },
    { key: 'usdTotal', label: 'مبلغ کل USD', value: (r) => money(r.usdTotal), raw: (r) => Number(r.usdTotal) || 0 },
    { key: 'usdPaid', label: 'پرداخت‌شده USD', value: (r) => money(r.usdPaid), raw: (r) => Number(r.usdPaid) || 0 },
    { key: 'usdRem', label: 'مانده USD', value: (r) => money(r.usdRem), raw: (r) => Number(r.usdRem) || 0 },
    { key: 'odAmount', label: 'مبلغ معوق', value: (r) => money(r.odAmount), raw: (r) => Number(r.odAmount) || 0 },
    { key: 'odDays', label: 'روز معوق', value: (r) => r.odDays.toLocaleString('en-US') },
    {
      key: 'status', label: 'وضعیت', default: true, value: (r) => statusBadge(r).text,
      render: (r) => <span className={`crm-status-badge ${statusBadge(r).className}`}>{statusBadge(r).text}</span>,
    },
    { key: 'contract', label: 'قرارداد', value: (r) => r.contract || '—' },
    { key: 'incoterm', label: 'اینکوترم', value: (r) => r.incoterm || '—' },
    { key: 'destination', label: 'مقصد', value: (r) => r.destination || '—' },
    { key: 'issuer', label: 'صادرکننده', value: (r) => r.issuerName || '—' },
    { key: 'bols', label: 'بارنامه‌ها', value: (r) => r.bols.toLocaleString('en-US') },
  ], [experts]);

  const filters = useMemo(() => [
    { key: 'status', placeholder: 'همه وضعیت‌ها', multiple: true, options: STATUS_OPTS },
    { key: 'expert', placeholder: 'همه کارشناسان', multiple: true, options: experts.map((e) => ({ value: e.key, label: e.name })) },
    { key: 'issuer', placeholder: 'همه صادرکنندگان', options: issuers.map((i) => ({ value: i.id, label: i.name })) },
    { key: 'currency', placeholder: 'همه ارزها', multiple: true, options: currencyOpts },
    { key: 'incoterm', placeholder: 'همه اینکوترم‌ها', multiple: true, options: INCOTERM_OPTS },
    { key: 'destination', placeholder: 'همه مقصدها', options: destinationOpts },
    { key: 'supplier', placeholder: 'همه تأمین‌کننده‌ها', options: supplierOpts },
    { key: 'overdue', placeholder: 'معوق و غیرمعوق', options: OVERDUE_OPTS },
  ], [experts, issuers, currencyOpts, destinationOpts, supplierOpts]);

  const onFilters = (f) => setParams({
    status: csv(f.status),
    expert: csv(f.expert),
    issuer: f.issuer || '',
    currency: csv(f.currency),
    incoterm: csv(f.incoterm),
    destination: f.destination || '',
    supplier: f.supplier || '',
    overdue: f.overdue || '',
    from: f.dateFrom || '',
    to: f.dateTo || '',
  });

  return (
    <>
      {failed && <div className="crm-empty">بارگذاری گزارش ناموفق بود <button type="button" className="crm-btn-ghost" onClick={retry}>تلاش دوباره</button></div>}
      {stale && !failed && <div className="crm-manual-hint">در حال به‌روزرسانی نتایج...</div>}
      {data.total > data.rows.length && <div className="crm-manual-hint">حداکثر ۵۰۰ ردیف</div>}
      <ReportBuilder records={data.rows} columns={columns} filters={filters} onFilters={onFilters} exportName="گزارش-پیش‌فاکتورها" exportDisabled={stale} csv />
    </>
  );
}
