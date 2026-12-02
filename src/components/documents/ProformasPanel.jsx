'use client';
import { useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import Dropdown from '../ui/Dropdown.jsx';
import DateField from '../ui/DateField.jsx';
import Pagination from '../ui/Pagination.jsx';
import { toast } from '../ui/Toast.jsx';
import { ArrowsUpDownIcon, DownloadIcon, PlusIcon, TrashIcon } from '../ui/Icon.jsx';
import { useUiStore } from '../../lib/uiStore.js';
import { listProformasAction } from '../../lib/documents/api.js';
import { FX_DEFAULT, INCOTERMS } from '../../lib/documents/rules.js';
import { cleanErr, incotermOptions, isoDisplay, money, statusBadge, STATUS_BADGES, STAGE_BADGES, transportOptionsOf } from '../../lib/documents/format.js';
import { useDocSettings, useRemoteList } from './hooks.js';

const ProformaFormModal = dynamic(() => import('./ProformaFormModal.jsx'), { ssr: false });

const EMPTY = { status: [], expert: [], issuer: '', currency: [], incoterm: [], transport: [], destination: '', from: '', to: '', mine: false };
const STATUS_OPTS = [...Object.entries(STATUS_BADGES).map(([value, b]) => ({ value, label: b.text })), { value: 'cancelled', label: 'لغو شده' }];
const INCOTERM_OPTS = incotermOptions(Object.keys(INCOTERMS));
const BASE_TRANSPORTS = Object.values(INCOTERMS).flatMap((i) => i.transportOptions);
const DESC_FIRST = ['date', 'total', 'created'];
const EXPORT_MAX = 500;

export default function ProformasPanel({ initial, issuers, experts, scope = {}, initialFilters, title, onChanged, version = 0 }) {
  const calendar = useUiStore((u) => u.calendar);
  const settings = useDocSettings();
  const [q, setQ] = useState('');
  const [f, setF] = useState({ ...EMPTY, ...initialFilters });
  const [sort, setSort] = useState({ key: 'date', dir: 'desc' });
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(20);
  const [modal, setModal] = useState(null);
  const [exporting, setExporting] = useState(false);
  const query = { q, status: f.status.join(','), expert: f.expert.join(','), issuer: f.issuer, currency: f.currency.join(','), incoterm: f.incoterm.join(','), transport: f.transport.join(','), destination: f.destination.trim(), from: f.from, to: f.to, mine: f.mine ? '1' : '', sort: sort.key, dir: sort.dir, ...scope };
  const { data, refresh, failed, stale, retry } = useRemoteList(initial, listProformasAction, { ...query, page, size: perPage });
  const [seenVersion, setSeenVersion] = useState(version);
  if (seenVersion !== version) {
    setSeenVersion(version);
    refresh();
  }
  const filterActive =!!q || Object.values(f).some((v) => (Array.isArray(v) ? v.length : v));
  const totalPages = Math.max(1, Math.ceil(data.total / perPage));
  if (page > totalPages) setPage(totalPages);
  const issuerOpts = issuers.map((i) => ({ value: i.id, label: i.name }));
  const expertOpts = experts.map((e) => ({ value: e.key, label: e.name }));
  const currencyOpts = Object.keys(settings?.fx || FX_DEFAULT);
  const transportOpts = useMemo(() => transportOptionsOf([...new Set([...BASE_TRANSPORTS, ...(settings?.transportModes || [])])]), [settings]);

  const setFilter = (k) => (v) => {
    setF((s) => ({ ...s, [k]: v }));
    setPage(1);
  };
  const clearFilters = () => {
    setQ('');
    setF(EMPTY);
    setPage(1);
  };
  const toggleSort = (key) => {
    setSort((s) => (s.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: DESC_FIRST.includes(key) ? 'desc' : 'asc' }));
    setPage(1);
  };
  const sortMark = (key) => (sort.key === key ? (sort.dir === 'asc' ? ' ▲' : ' ▼') : <ArrowsUpDownIcon width={11} height={11} className="crm-sort-hint-icon" />);
  const open = (id) => setModal({ id });

  async function exportList() {
    if (exporting) return;
    setExporting(true);
    try {
      const first = await listProformasAction({ ...query, page: 1, size: 100 });
      const total = first.total;
      const pages = Math.ceil(Math.min(total, EXPORT_MAX) / 100);
      const rest = await Promise.all(Array.from({ length: Math.max(0, pages - 1) }, (_, n) => listProformasAction({ ...query, page: n + 2, size: 100 })));
      const rows = [...first.proformas, ...rest.flatMap((r) => r.proformas)];
      const { exportProformasToExcel } = await import('../../lib/excel.js');
      const res = await exportProformasToExcel(rows.slice(0, EXPORT_MAX), experts);
      toast(res.ok ? `${res.count.toLocaleString('en-US')} پیش‌فاکتور در فایل اکسل ذخیره شد${total > EXPORT_MAX ? ` (حداکثر ${EXPORT_MAX.toLocaleString('en-US')} ردیف)` : ''}` : 'پیش‌فاکتوری برای خروجی گرفتن نیست');
    } catch (err) {
      toast(cleanErr(err, 'خروجی اکسل ناموفق بود'));
    }
    setExporting(false);
  }

  return (
    <div className="crm-tab-panel">
      <div className="crm-section">
        <div className="crm-section-title-row">
          <div className="crm-section-title">{title || 'پیش‌فاکتورها'}</div>
          <span className="crm-result-count">{data.total.toLocaleString('en-US')} پیش‌فاکتور</span>
        </div>
        <div className="crm-toolbar">
          <input className="crm-input crm-search-input -compact" maxLength={100} value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} placeholder="جست‌وجوی خریدار، گیرنده یا شماره..." />
          <Dropdown multiple value={f.status} onChange={setFilter('status')} options={STATUS_OPTS} placeholder="همه وضعیت‌ها" />
          <Dropdown value={f.issuer} onChange={setFilter('issuer')} options={issuerOpts} placeholder="همه صادرکنندگان" />
          {!scope.expert && <Dropdown multiple value={f.expert} onChange={setFilter('expert')} options={expertOpts} placeholder="همه کارشناسان" />}
          <Dropdown multiple value={f.currency} onChange={setFilter('currency')} options={currencyOpts} placeholder="همه ارزها" />
          <Dropdown multiple value={f.incoterm} onChange={setFilter('incoterm')} options={INCOTERM_OPTS} placeholder="همه اینکوترم‌ها" />
          <Dropdown multiple value={f.transport} onChange={setFilter('transport')} options={transportOpts} placeholder="همه روش‌های حمل" />
          <input className="crm-input crm-search-input -compact" maxLength={100} value={f.destination} onChange={(e) => setFilter('destination')(e.target.value)} placeholder="مقصد" />
          {!scope.expert && <button type="button" className={`crm-badge -clickable${f.mine ? ' -active' : ''}`} onClick={() => setFilter('mine')(!f.mine)}>پرونده‌های من</button>}
          <div className="crm-date-range">
            <DateField className="crm-input crm-mono" value={f.from} onChange={setFilter('from')} />
            <span>تا</span>
            <DateField className="crm-input crm-mono" value={f.to} onChange={setFilter('to')} />
          </div>
          {filterActive && <button type="button" className="crm-suggest-clear-mini" title="پاک کردن" aria-label="پاک کردن" onClick={clearFilters}><TrashIcon /></button>}
          <div className="crm-table-actions">
            <button type="button" className="crm-export-btn" onClick={exportList} disabled={exporting || stale}><DownloadIcon />خروجی اکسل</button>
            <button type="button" className="crm-btn-primary" onClick={() => open(null)}><PlusIcon />افزودن پیش‌فاکتور</button>
          </div>
        </div>
        <div className="crm-table-wrap">
          <table className="crm-table">
            <thead>
              <tr>
                <th onClick={() => toggleSort('number')}>شماره{sortMark('number')}</th>
                <th onClick={() => toggleSort('buyer')}>خریدار / گیرنده{sortMark('buyer')}</th>
                <th onClick={() => toggleSort('date')}>تاریخ{sortMark('date')}</th>
                <th>صادرکننده</th>
                <th>مرحله</th>
                <th onClick={() => toggleSort('total')}>مبلغ کل{sortMark('total')}</th>
                <th>پرداخت‌شده / مانده</th>
                <th onClick={() => toggleSort('status')}>وضعیت{sortMark('status')}</th>
              </tr>
            </thead>
            <tbody aria-busy={stale}>
              {failed ? <tr><td colSpan={8}><div className="crm-empty">بارگذاری فهرست ناموفق بود <button type="button" className="crm-btn-ghost" onClick={retry}>تلاش دوباره</button></div></td></tr> : data.proformas.length ? data.proformas.map((p) => {
                const status = statusBadge(p);
                const stage = STAGE_BADGES[p.stage];
                return (
                  <tr key={p.id} className="crm-row-link" role="button" tabIndex={0} onClick={() => open(p.id)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(p.id); } }}>
                    <td className="crm-mono" dir="ltr">{p.number}</td>
                    <td>
                      <b>{p.buyer}</b>
                      {p.consigneeName && p.consigneeName !== p.buyer && <div className="crm-history-item-notes">{p.consigneeName}</div>}
                    </td>
                    <td className="crm-mono crm-date-text">{isoDisplay(p.date, calendar)}</td>
                    <td dir="ltr">{p.issuerName}</td>
                    <td><span className={`crm-status-badge ${stage.className}`}>{stage.text}</span></td>
                    <td className="crm-mono" dir="ltr">{money(p.total)} {p.currency}</td>
                    <td className="crm-mono" dir="ltr">{money(p.paid)} / {money(p.remaining)}</td>
                    <td>
                      <span className={`crm-status-badge ${status.className}`}>{status.text}</span>{' '}
                      {p.overdue.amount > 0 && <span className="crm-status-badge -fail">معوق · {p.overdue.days.toLocaleString('en-US')} روز</span>}
                    </td>
                  </tr>
                );
              }) : <tr><td colSpan={8}><div className="crm-empty">پیش‌فاکتوری یافت نشد</div></td></tr>}
            </tbody>
          </table>
        </div>
        <Pagination safePage={Math.min(page, totalPages)} totalPages={totalPages} onPage={setPage} perPage={perPage} onPerPage={(v) => { setPerPage(v); setPage(1); }} />
      </div>
      {modal && <ProformaFormModal proformaId={modal.id} issuers={issuers} experts={experts} onChanged={onChanged ? () => { refresh(); onChanged(); } : refresh} onClose={() => setModal(null)} />}
    </div>
  );
}
