'use client';
import { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import KpiCards from '../dashboard/KpiCards.jsx';
import Dropdown from '../ui/Dropdown.jsx';
import DateField from '../ui/DateField.jsx';
import Modal from '../ui/Modal.jsx';
import Pagination from '../ui/Pagination.jsx';
import { toast } from '../ui/Toast.jsx';
import { DownloadIcon, PrinterIcon, SearchIcon, XCircleIcon } from '../ui/Icon.jsx';
import { ClearFilterButton, ExportButton, SortMark } from '../ui/ListControls.jsx';
import { useUiStore } from '../../lib/uiStore.js';
import { monthTotals } from '../../lib/documents/stats.js';
import { FX_DEFAULT } from '../../lib/documents/rules.js';
import { summaryAction } from '../../lib/documents/api.js';
import { STATUS_BADGES, cleanErr, expertName, isoDisplay, money, statusBadge } from '../../lib/documents/format.js';
import { useDocSettings, useRemoteList } from './hooks.js';
import Collapsible from './Collapsible.jsx';

const ProformaFormModal = dynamic(() => import('./ProformaFormModal.jsx'), { ssr: false });

const ROWS_PER_PAGE = 10;
const EXPORT_SIZE = 100;
const EXPORT_MAX = 5000;
const PAGE_ROWS = 500;
const EXPORT_MAX_ROWS = 5000;
const PRINT_MAX_ROWS = 1000;
const STATUS_OPTS = [...Object.entries(STATUS_BADGES).map(([value, b]) => ({ value, label: b.text })), { value: 'cancelled', label: 'لغو شده' }];
const STATE_OPTS = [
  { value: 'debt', label: 'مانده‌دار' },
  { value: 'overdue', label: 'دارای معوقه' },
  { value: 'clear', label: 'تسویه‌شده' },
  { value: 'nopay', label: 'بدون دریافتی' },
  { value: 'credit', label: 'دارای اعتبار' },
];
const currencyOptsOf = (settings) => Object.keys(settings ? settings.fx : FX_DEFAULT).map((c) => ({ value: c, label: c }));
const OD_KINDS = { adv: 'پیش‌پرداخت', bal: 'مانده', both: 'پیش‌پرداخت و مانده' };

const monthsAction = (p) => summaryAction({ view: 'months', buyer: p.buyer });
const usd = (v) => `${money(v)} USD`;

function SortTh({ k, sort, onSort, compact, children }) {
  if (compact) return <th>{children}</th>;
  return (
    <th onClick={() => onSort(k)}>
      {children}
      <SortMark active={sort.key === k} asc={sort.dir === 'asc'} />
    </th>
  );
}

function Detail({ customer, scope, qActive, initialRows, initialMonths, issuers, experts, onClose, onChanged }) {
  const calendar = useUiStore((u) => u.calendar);
  const [tab, setTab] = useState('pi');
  const [page, setPage] = useState(1);
  const [modal, setModal] = useState(null);
  const [exporting, setExporting] = useState(false);
  const [printAll, setPrintAll] = useState(null);
  const overdueTab = tab === 'overdue';
  const rows = useRemoteList(initialRows, summaryAction, { view: 'rows', buyer: customer.buyer, ...scope, page, size: ROWS_PER_PAGE, overdue: overdueTab ? '1' : '', sort: overdueTab ? 'odDays' : '' });
  const months = useRemoteList(initialMonths, monthsAction, { buyer: customer.buyer });
  const buckets = monthTotals(months.data.days, calendar).slice(0, 6);
  const max = Math.max(...buckets.map((b) => b.n), 1);
  const totalPages = Math.max(1, Math.ceil(rows.data.total / ROWS_PER_PAGE));
  if (page > totalPages) setPage(totalPages);
  const pick = (t) => {
    setTab(t);
    setPage(1);
  };
  const changed = () => {
    rows.refresh();
    months.refresh();
    onChanged();
  };
  const open = (id) => setModal({ id });
  const cards = [
    { key: 'approved', label: 'جمع تأییدشده', value: Math.round(customer.usdApproved), sub: 'USD' },
    { key: 'paid', label: 'دریافتی', value: Math.round(customer.usdPaid), sub: 'USD', cls: '-teal' },
    { key: 'rem', label: 'مانده', value: Math.round(customer.usdRem), sub: 'USD', cls: '-amber' },
    { key: 'overdue', label: 'معوقه', value: Math.round(customer.usdOverdue), sub: 'USD', cls: '-amber' },
    { key: 'last', label: 'آخرین دریافتی', value: isoDisplay(customer.lastPay, calendar) },
    { key: 'credit', label: 'اعتبار', value: Math.max(0, Math.round(customer.usdCredit || 0)), sub: 'USD' },
  ];
  async function loadAll(max, extra) {
    const query = { view: 'rows', buyer: customer.buyer, ...scope, size: PAGE_ROWS, ...extra };
    const first = await summaryAction({ ...query, page: 1 });
    let all = first.rows;
    for (let p = 2; p <= Math.ceil(Math.min(first.total, max) / PAGE_ROWS); p++) all = all.concat((await summaryAction({ ...query, page: p })).rows);
    return { rows: all, total: first.total };
  }
  async function exportStatement() {
    if (exporting) return;
    setExporting(true);
    try {
      const res = await loadAll(EXPORT_MAX_ROWS, { sort: 'date', dir: 'desc' });
      const { exportFactRowsToExcel } = await import('../../lib/excel.js');
      const out = await exportFactRowsToExcel(res.rows, experts);
      const count = out.ok ? out.count.toLocaleString('en-US') : '';
      toast(out.ok ? `${out.count < res.total ? `فقط ${count} از ${res.total.toLocaleString('en-US')}` : count} پیش‌فاکتور در فایل اکسل ذخیره شد` : 'پیش‌فاکتوری برای خروجی گرفتن نیست');
    } catch (err) {
      toast(cleanErr(err, 'خروجی ناموفق بود'));
    }
    setExporting(false);
  }
  async function printStatement() {
    if (exporting) return;
    setExporting(true);
    try {
      setPrintAll(await loadAll(PRINT_MAX_ROWS, { overdue: overdueTab ? '1' : '', sort: overdueTab ? 'odDays' : '' }));
    } catch (err) {
      toast(cleanErr(err, 'چاپ ناموفق بود'));
    }
    setExporting(false);
  }
  useEffect(() => {
    if (!printAll) return;
    const id = requestAnimationFrame(() => {
      window.print();
      setPrintAll(null);
    });
    return () => cancelAnimationFrame(id);
  }, [printAll]);
  const shown = printAll ? printAll.rows.slice(0, PRINT_MAX_ROWS) : rows.data.rows;
  const countOf = (forOverdue, grouped) => (qActive ? (forOverdue === overdueTab ? rows.data.total : null) : grouped);
  const total = countOf(false, customer.n);
  const overdueCount = countOf(true, customer.overdue);

  return (
    <>
      <Modal open onClose={onClose} title={`صورت‌حساب مشتری — ${customer.buyer}`} className="crm-statement" width="4xl" actions={<>
        <button type="button" className="crm-export-btn" disabled={exporting} onClick={exportStatement}><DownloadIcon />خروجی اکسل</button>
        <button type="button" className="crm-export-btn" disabled={exporting} onClick={printStatement}><PrinterIcon />چاپ صورت‌حساب</button>
        <button type="button" className="crm-btn-ghost" onClick={onClose}><XCircleIcon />بستن</button>
      </>}>
        <KpiCards items={cards} />
        <div className="crm-badge-row">
          {total !== null && <span className="crm-badge"><b>{total.toLocaleString('en-US')}</b> پیش‌فاکتور</span>}
          {customer.maxDays > 0 && <span className="crm-badge">بیشترین تأخیر: <b>{customer.maxDays.toLocaleString('en-US')} روز</b></span>}
          <span className="crm-badge">ارزها: {customer.currencies.join('، ') || '—'}</span>
          <span className="crm-badge">کارشناس‌ها: {customer.experts.map((k) => expertName(experts, k)).join('، ') || '—'}</span>
        </div>
        {buckets.length > 0 && (
          <Collapsible title="پیش‌فاکتورهای ۶ ماه اخیر">
            <div className="crm-company-report-monthly">
              {buckets.map((b) => (
                <div className="crm-cr-month-row" key={b.key}>
                  <span>{b.label}</span>
                  <div className="crm-cr-month-bar-wrap"><div className="crm-cr-month-bar" style={{ width: Math.max(Math.round((b.n / max) * 100), 6) + '%' }}></div></div>
                  <b>{b.n.toLocaleString('en-US')}</b>
                </div>
              ))}
            </div>
          </Collapsible>
        )}
        <div className="crm-modal-tabs">
          <button type="button" className={`crm-modal-tab${!overdueTab ? ' -active' : ''}`} onClick={() => pick('pi')}>پیش‌فاکتورها{total !== null && <span> ({total.toLocaleString('en-US')})</span>}</button>
          <button type="button" className={`crm-modal-tab${overdueTab ? ' -active' : ''}`} onClick={() => pick('overdue')}>معوقات{overdueCount !== null && <span> ({overdueCount.toLocaleString('en-US')})</span>}</button>
        </div>
        {printAll && <div className="crm-history-item-notes">{printAll.total > shown.length ? `فقط ${shown.length.toLocaleString('en-US')} از ${printAll.total.toLocaleString('en-US')}` : printAll.total.toLocaleString('en-US')} پیش‌فاکتور</div>}
        <div className="crm-table-wrap">
          <table className="crm-table">
            <thead>
              <tr><th>شماره</th><th>تاریخ</th><th>وضعیت</th><th>مبلغ</th><th>دریافتی</th><th>مانده</th><th>معوقه</th></tr>
            </thead>
            <tbody>
              {rows.failed ? (
                <tr><td colSpan={7}><div className="crm-empty">بارگذاری فهرست ناموفق بود <button type="button" className="crm-btn-ghost" onClick={rows.retry}>تلاش دوباره</button></div></td></tr>
              ) : shown.length ? shown.map((p) => {
                const status = statusBadge(p);
                return (
                  <tr key={p.id} className="crm-row-link" role="button" tabIndex={0} onClick={() => open(p.id)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(p.id); } }}>
                    <td><b className="crm-mono" dir="ltr">{p.number}</b></td>
                    <td className="crm-mono crm-date-text">{isoDisplay(p.date, calendar)}</td>
                    <td><span className={`crm-status-badge ${status.className}`}>{status.text}</span></td>
                    <td className="crm-mono" dir="ltr">{money(p.total)} {p.currency}</td>
                    <td className="crm-mono" dir="ltr">{money(p.paid)}</td>
                    <td className="crm-mono" dir="ltr">{money(p.rem)}</td>
                    <td>
                      {p.odAmount > 0.01 ? (
                        <>
                          <span className="crm-status-badge -fail">{money(p.odAmount)} · {p.odDays.toLocaleString('en-US')} روز</span>
                          <div className="crm-history-item-notes">{OD_KINDS[p.odKind]} تا {isoDisplay(p.odDue, calendar)}</div>
                        </>
                      ) : '—'}
                    </td>
                  </tr>
                );
              }) : <tr><td colSpan={7}><div className="crm-empty">{overdueTab ? 'معوقه‌ای یافت نشد' : 'پیش‌فاکتوری یافت نشد'}</div></td></tr>}
            </tbody>
          </table>
        </div>
        <Pagination safePage={Math.min(page, totalPages)} totalPages={totalPages} onPage={setPage} />
      </Modal>
      {modal && <ProformaFormModal proformaId={modal.id} issuers={issuers} experts={experts} onChanged={changed} onClose={() => setModal(null)} />}
    </>
  );
}

export default function CustomersPanel({ initial, issuers, experts, initialState = '', initialQ = '', compact = false }) {
  const router = useRouter();
  const calendar = useUiStore((u) => u.calendar);
  const [q, setQ] = useState(initialQ);
  const [state, setState] = useState(initialState ? [initialState] : []);
  const [currency, setCurrency] = useState([]);
  const settings = useDocSettings();
  const [expert, setExpert] = useState([]);
  const [status, setStatus] = useState([]);
  const [issuer, setIssuer] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [sort, setSort] = useState({ key: 'usdRem', dir: 'desc' });
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(compact ? 5 : 20);
  const [detail, setDetail] = useState(null);
  const [opening, setOpening] = useState(false);
  const [exporting, setExporting] = useState(false);
  const scope = { currency: currency.join(','), status: status.join(','), issuer, from, to };
  const params = { view: 'customers', q, state: state.join(','), expert: expert.join(','), sort: sort.key, dir: sort.dir, ...scope };
  const { data, refresh, failed, stale, retry } = useRemoteList(initial, summaryAction, { ...params, page, size: perPage });
  const totalPages = Math.max(1, Math.ceil(data.total / perPage));
  if (page > totalPages) setPage(totalPages);
  const expertOpts = experts.map((e) => ({ value: e.key, label: e.name }));
  const issuerOpts = issuers.map((i) => ({ value: i.id, label: i.name }));
  const t = data.totals;
  const kpis = [
    { key: 'approved', label: 'جمع تأییدشده', value: Math.round(t.usdApproved), sub: 'USD' },
    { key: 'paid', label: 'جمع دریافتی', value: Math.round(t.usdPaid), sub: 'USD' },
    { key: 'debt', label: 'جمع مانده', value: Math.round(t.usdRem), sub: 'USD', target: 'debt', selected: state.includes('debt') },
    { key: 'overdue', label: 'جمع معوقه', value: Math.round(t.usdOverdue), sub: 'USD', target: 'overdue', selected: state.includes('overdue') },
  ];

  const setFilter = (set) => (v) => {
    set(v);
    setPage(1);
  };
  const toggleState = (v) => setFilter(setState)(state.includes(v) ? state.filter((s) => s !== v) : [...state, v]);
  const toggleSort = (key) => {
    if (compact) return;
    setSort((s) => (s.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: key === 'buyer' ? 'asc' : 'desc' }));
    setPage(1);
  };
  const clearFilters = () => {
    setQ('');
    setState([]);
    setCurrency([]);
    setExpert([]);
    setStatus([]);
    setIssuer('');
    setFrom('');
    setTo('');
    setPage(1);
  };

  async function handleExport(format) {
    if (exporting) return;
    setExporting(true);
    try {
      let all = [];
      let limit = EXPORT_MAX;
      for (let p = 1; all.length < limit; p++) {
        const res = await summaryAction({ ...params, page: p, size: EXPORT_SIZE });
        if (!res.customers.length) break;
        all = all.concat(res.customers);
        limit = Math.min(res.total, EXPORT_MAX);
      }
      const { exportCustomersToExcel } = await import('../../lib/excel.js');
      const res = await exportCustomersToExcel(all, format);
      toast(res.ok ? `${res.count.toLocaleString('en-US')} مشتری در فایل ${format === 'csv' ? 'CSV' : 'اکسل'} ذخیره شد` : 'مشتری‌ای برای خروجی گرفتن نیست');
    } catch (err) {
      toast(cleanErr(err, 'خروجی ناموفق بود'));
    }
    setExporting(false);
  }

  async function openCustomer(c) {
    if (opening) return;
    setOpening(true);
    try {
      const [rows, months] = await Promise.all([
        summaryAction({ view: 'rows', buyer: c.buyer, ...scope, page: 1, size: ROWS_PER_PAGE }),
        monthsAction({ buyer: c.buyer }),
      ]);
      setDetail({ buyer: c.buyer, snapshot: c, rows, months });
    } catch (err) {
      toast(cleanErr(err, 'بارگذاری اطلاعات مشتری ناموفق بود'));
    }
    setOpening(false);
  }

  const current = detail && (data.customers.find((c) => c.buyer === detail.buyer) || detail.snapshot);

  return (
    <div className="crm-tab-panel">
      <KpiCards items={kpis} onSelectKpi={compact ? (s) => router.push(`/documents/customers?state=${s}`) : toggleState} />
      <div className="crm-section">
        <div className="crm-section-title-row">
          <div className="crm-section-title">مشتریان</div>
          <span className="crm-result-count">{data.total.toLocaleString('en-US')} مشتری</span>
        </div>
        {!compact && <div className="crm-toolbar">
          <input className="crm-input crm-search-input -compact" maxLength={100} value={q} onChange={(e) => setFilter(setQ)(e.target.value)} placeholder="جست‌وجوی نام مشتری..." />
          <Dropdown multiple value={state} onChange={setFilter(setState)} options={STATE_OPTS} placeholder="همه حالت‌ها" />
          <Dropdown multiple value={currency} onChange={setFilter(setCurrency)} options={currencyOptsOf(settings)} placeholder="همه ارزها" />
          <Dropdown multiple value={expert} onChange={setFilter(setExpert)} options={expertOpts} placeholder="همه کارشناسان" />
          <Dropdown multiple value={status} onChange={setFilter(setStatus)} options={STATUS_OPTS} placeholder="همه وضعیت‌ها" />
          <Dropdown value={issuer} onChange={setFilter(setIssuer)} options={issuerOpts} placeholder="همه صادرکنندگان" />
          <div className="crm-date-range">
            <DateField className="crm-input crm-mono" value={from} onChange={setFilter(setFrom)} />
            <span>تا</span>
            <DateField className="crm-input crm-mono" value={to} onChange={setFilter(setTo)} />
          </div>
          <ClearFilterButton onClick={clearFilters} />
          <div className="crm-table-actions">
            <ExportButton disabled={stale || exporting} onClick={() => handleExport('xlsx')} />
            <ExportButton disabled={stale || exporting} onClick={() => handleExport('csv')}>خروجی CSV</ExportButton>
          </div>
        </div>}
        <div className="crm-table-wrap">
          <table className="crm-table">
            <thead>
              <tr>
                <SortTh k="buyer" sort={sort} onSort={toggleSort} compact={compact}>خریدار</SortTh>
                <th>پیش‌فاکتور</th>
                <SortTh k="usdRem" sort={sort} onSort={toggleSort} compact={compact}>مانده</SortTh>
                <SortTh k="usdApproved" sort={sort} onSort={toggleSort} compact={compact}>تأییدشده</SortTh>
                <SortTh k="usdPaid" sort={sort} onSort={toggleSort} compact={compact}>دریافتی</SortTh>
                <SortTh k="usdOverdue" sort={sort} onSort={toggleSort} compact={compact}>معوقه</SortTh>
                <SortTh k="lastPay" sort={sort} onSort={toggleSort} compact={compact}>آخرین دریافتی</SortTh>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {failed ? (
                <tr><td colSpan={8}><div className="crm-empty">بارگذاری فهرست ناموفق بود <button type="button" className="crm-btn-ghost" onClick={retry}>تلاش دوباره</button></div></td></tr>
              ) : data.customers.length ? data.customers.map((c) => (
                <tr key={c.buyer} className="crm-row-link" onClick={() => (compact ? router.push(`/documents/customers?q=${encodeURIComponent(c.buyer)}`) : openCustomer(c))}>
                  <td><span className="crm-company-text">{c.buyer}</span></td>
                  <td className="crm-mono">{c.n.toLocaleString('en-US')}</td>
                  <td className="crm-mono" dir="ltr">{usd(c.usdRem)}</td>
                  <td className="crm-mono" dir="ltr">{usd(c.usdApproved)}</td>
                  <td className="crm-mono" dir="ltr">{usd(c.usdPaid)}</td>
                  <td>{c.usdOverdue > 0.01 ? <span className="crm-status-badge -fail" dir="ltr">{usd(c.usdOverdue)}</span> : '—'}</td>
                  <td className="crm-mono crm-date-text">{isoDisplay(c.lastPay, calendar)}</td>
                  <td><button type="button" className="crm-edit-btn"><SearchIcon />جزئیات</button></td>
                </tr>
              )) : <tr><td colSpan={8}><div className="crm-empty">مشتری یافت نشد</div></td></tr>}
            </tbody>
          </table>
        </div>
        {compact ? <Link className="crm-btn-ghost" href="/documents/customers">مشاهده همه مشتریان</Link> : <Pagination safePage={Math.min(page, totalPages)} totalPages={totalPages} onPage={setPage} perPage={perPage} onPerPage={(v) => { setPerPage(v); setPage(1); }} />}
      </div>
      {detail && <Detail key={detail.buyer} customer={current} scope={scope} qActive={Boolean(q.trim())} initialRows={detail.rows} initialMonths={detail.months} issuers={issuers} experts={experts} onChanged={refresh} onClose={() => setDetail(null)} />}
    </div>
  );
}
