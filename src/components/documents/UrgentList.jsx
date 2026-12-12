'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import Dropdown from '../ui/Dropdown.jsx';
import { toast } from '../ui/Toast.jsx';
import { useUiStore } from '../../lib/uiStore.js';
import { summaryAction } from '../../lib/documents/api.js';
import { cleanErr, isoDisplay, money, statusBadge } from '../../lib/documents/format.js';

const REASON_OPTS = [
  { value: 'rejected', label: 'رد شده' },
  { value: 'overdue', label: 'معوق' },
  { value: 'arrival', label: 'رسیدن' },
  { value: 'soon', label: 'نزدیک رسیدن' },
  { value: 'draft', label: 'پیش‌نویس بارنامه' },
  { value: 'shipLate', label: 'تأخیر محموله' },
  { value: 'arrBal', label: 'رسیده با مانده' },
];
const REASON_TESTS = {
  rejected: (u) => u.rejected,
  overdue: (u) => u.overdue,
  arrival: (u) => u.arrDue,
  soon: (u) => u.soon > 0,
  draft: (u) => u.draft > 0,
  shipLate: (u) => u.shipLate,
  arrBal: (u) => u.arrBal,
};

function reasonsOf(u) {
  return [
    u.rejected && 'رد شده',
    u.overdue && 'معوق',
    u.arrDue && 'رسیدن',
    u.soon > 0 && 'نزدیک رسیدن',
    u.draft > 0 && 'پیش‌نویس بارنامه در انتظار تأیید',
    u.shipLate && 'تأخیر محموله',
    u.arrBal && 'رسیده با مانده',
  ].filter(Boolean);
}

const URGENT_SHOWN = 15;

export default function UrgentList({ title = 'کارهای فوری', preset, decider, version, scope, dueList, onOpen, onOpenReminder }) {
  const calendar = useUiStore((u) => u.calendar);
  const [fetched, setFetched] = useState({ rows: null, failed: false });
  const [reason, setReason] = useState('');
  const scopeKey = JSON.stringify(scope);
  const state = preset ? { rows: preset.rows, total: preset.total, failed: false } : fetched;

  useEffect(() => {
    if (preset) return undefined;
    let live = true;
    summaryAction({ view: 'rows', urgent: decider ? '2' : '1', size: 200, sort: 'odDays', dir: 'desc', ...JSON.parse(scopeKey) })
      .then((res) => { if (live) setFetched({ rows: res.rows, total: res.total, failed: false }); })
      .catch((err) => {
        if (!live) return;
        setFetched({ rows: null, failed: true });
        toast(cleanErr(err, 'بارگذاری کارهای فوری ناموفق بود'));
      });
    return () => { live = false; };
  }, [preset, decider, version, scopeKey]);

  const filtered = state.rows && state.rows.filter((p) => !reason || REASON_TESTS[reason](p.urgent));
  const shown = filtered && filtered.slice(0, URGENT_SHOWN);
  const more = filtered ? filtered.length - shown.length + (reason ? 0 : state.total - state.rows.length) : 0;

  return (
    <div className="crm-section">
      <div className="crm-section-title-row">
        <div className="crm-section-title">{title}</div>
        <div className="crm-table-actions">
          <Dropdown value={reason} onChange={setReason} options={REASON_OPTS} placeholder="همه دلایل" />
          <Link href="/documents/proformas" className="crm-btn-ghost">مشاهده همه</Link>
        </div>
      </div>
      <div className="crm-history-list -flat">
        {dueList.map((rm) => (
          <div className="crm-history-item" key={rm.id} role="button" tabIndex={0} onClick={() => onOpenReminder(rm)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpenReminder(rm); } }}>
            <div className="crm-history-item-top">
              <span><b>{rm.company || rm.text}</b> <span className="crm-date-text">{isoDisplay(rm.dueDate, calendar)}</span></span>
              <span className="crm-status-badge -warn">یادآوری</span>
            </div>
            {rm.text && rm.company && <div className="crm-history-item-notes">{rm.text}</div>}
          </div>
        ))}
        {state.failed ? <div className="crm-empty">بارگذاری کارهای فوری ناموفق بود</div>
          : !state.rows ? <div className="crm-empty">در حال بارگذاری…</div>
          : shown.length ? shown.map((p) => {
            const status = statusBadge(p);
            return (
              <div className="crm-history-item" key={p.id} role="button" tabIndex={0} onClick={() => onOpen(p.id)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpen(p.id); } }}>
                <div className="crm-history-item-top">
                  <span><b className="crm-mono" dir="ltr">{p.number}</b> <span className="crm-date-text">{isoDisplay(p.date, calendar)}</span> {p.buyer}</span>
                  <span>
                    <span className={`crm-status-badge ${status.className}`}>{status.text}</span>{' '}
                    {reasonsOf(p.urgent).map((r) => <span key={r} className="crm-status-badge -warn">{r}</span>)}
                  </span>
                </div>
                <div className="crm-history-item-notes"><span dir="ltr">{money(p.total)} {p.currency}</span> · مانده <span dir="ltr">{money(p.rem)}</span></div>
              </div>
            );
          }) : !dueList.length && <div className="crm-empty">کار فوری‌ای وجود ندارد</div>}
        {more > 0 && <div className="crm-history-item-notes">و {more.toLocaleString('en-US')} مورد دیگر</div>}
      </div>
    </div>
  );
}
