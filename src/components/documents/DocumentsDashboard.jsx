'use client';
import { useEffect, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import KpiCards from '../dashboard/KpiCards.jsx';
import DashboardFilters, { emptyDashboardFilters } from '../dashboard/DashboardFilters.jsx';
import Dropdown from '../ui/Dropdown.jsx';
import { toast } from '../ui/Toast.jsx';
import { SettingsIcon } from '../ui/Icon.jsx';
import { useTheme } from '../../lib/theme.js';
import { useUiStore } from '../../lib/uiStore.js';
import { useStore } from '../../lib/store.js';
import { FX_DEFAULT, canDecide, todayIso } from '../../lib/documents/rules.js';
import { summaryAction } from '../../lib/documents/api.js';
import { cleanErr, isoDisplay, money, statusBadge } from '../../lib/documents/format.js';
import { AGING_LABELS, bucketMonths, kpiItems } from '../../lib/documents/stats.js';
import { useDocSettings, useRemoteList } from './hooks.js';

const ChartCard = dynamic(() => import('./ChartCard.jsx'), { ssr: false });
const ProformaFormModal = dynamic(() => import('./ProformaFormModal.jsx'), { ssr: false });
const DocSettingsModal = dynamic(() => import('./DocSettingsModal.jsx'), { ssr: false });

const NO_REMINDERS = [];
const REASON_OPTS = [
  { value: 'rejected', label: 'رد شده' },
  { value: 'overdue', label: 'معوق' },
  { value: 'arrival', label: 'رسیدن' },
  { value: 'soon', label: 'نزدیک رسیدن' },
  { value: 'draft', label: 'پیش‌نویس بارنامه' },
];
const REASON_TESTS = {
  rejected: (u) => u.rejected,
  overdue: (u) => u.overdue,
  arrival: (u) => u.arrDue,
  soon: (u) => u.soon > 0,
  draft: (u) => u.draft > 0,
};
const currencyOptsOf = (settings) => Object.keys(settings ? settings.fx : FX_DEFAULT).map((c) => ({ value: c, label: c }));

function reasonsOf(u) {
  return [
    u.rejected && 'رد شده',
    u.overdue && 'معوق',
    u.arrDue && 'رسیدن',
    u.soon > 0 && 'نزدیک رسیدن',
    u.draft > 0 && 'پیش‌نویس بارنامه در انتظار تأیید',
  ].filter(Boolean);
}

const URGENT_SHOWN = 15;

function UrgentList({ decider, version, scope, dueList, onOpen, onOpenReminder }) {
  const calendar = useUiStore((u) => u.calendar);
  const [state, setState] = useState({ rows: null, failed: false });
  const [reason, setReason] = useState('');
  const scopeKey = JSON.stringify(scope);

  useEffect(() => {
    let live = true;
    summaryAction({ view: 'rows', urgent: decider ? '2' : '1', size: 200, sort: 'odDays', dir: 'desc', ...JSON.parse(scopeKey) })
      .then((res) => { if (live) setState({ rows: res.rows, total: res.total, failed: false }); })
      .catch((err) => {
        if (!live) return;
        setState({ rows: null, failed: true });
        toast(cleanErr(err, 'بارگذاری کارهای فوری ناموفق بود'));
      });
    return () => { live = false; };
  }, [decider, version, scopeKey]);

  const filtered = state.rows && state.rows.filter((p) => !reason || REASON_TESTS[reason](p.urgent));
  const shown = filtered && filtered.slice(0, URGENT_SHOWN);
  const more = filtered ? filtered.length - shown.length + (reason ? 0 : state.total - state.rows.length) : 0;

  return (
    <div className="crm-section">
      <div className="crm-section-title-row">
        <div className="crm-section-title">کارهای فوری</div>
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

const STATUS_KEYS = ['approved', 'pending', 'rejected', 'cancelled'];
const STATUS_LABELS = ['تأیید شده', 'در انتظار تأیید', 'رد شده', 'لغو شده'];
const STATUS_COLORS = ['--good', '--warn', '--rust', '--info'];
const MONTH_COLORS = ['--info', '--info', '--info', '--info', '--info', '--info'];
const AGING_COLORS = ['--good', '--warn', '--warn', '--rust'];

export default function DocumentsDashboard({ initial, experts, issuers }) {
  const { dark } = useTheme();
  const router = useRouter();
  const calendar = useUiStore((u) => u.calendar);
  const currentUser = useStore((s) => s.currentUser);
  const reminders = useStore((s) => s.reminders);
  const [filters, setFilters] = useState(emptyDashboardFilters);
  const settings = useDocSettings();
  const [status, setStatus] = useState('');
  const [urgentOpen, setUrgentOpen] = useState(false);
  const [version, setVersion] = useState(0);
  const [modal, setModal] = useState(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const decider = canDecide(currentUser);
  const options = useMemo(() => experts.map((e) => ({ value: e.key, label: e.name })), [experts]);
  const issuerOpts = useMemo(() => issuers.map((i) => ({ value: i.id, label: i.name })), [issuers]);
  const issuer = filters.issuer || '';
  const currency = [].concat(filters.currency || []);
  const { data, failed, retry, refresh } = useRemoteList(initial, summaryAction, {
    view: 'dashboard',
    expert: [].concat(filters.coordinator || []).join(','),
    from: filters.dateFrom,
    to: filters.dateTo,
    issuer,
    currency: currency.join(','),
    status,
  });

  const dueList = useMemo(() => {
    const code = currentUser && currentUser.agentCode;
    if (!code) return NO_REMINDERS;
    const today = todayIso();
    return (reminders || NO_REMINDERS).filter((r) => !r.done && r.forAgent === code && r.dueDate && r.dueDate <= today);
  }, [reminders, currentUser]);
  const scope = useMemo(() => ({ expert: [].concat(filters.coordinator || []).join(','), from: filters.dateFrom, to: filters.dateTo, issuer: filters.issuer || '', currency: [].concat(filters.currency || []).join(','), status }), [filters, status]);
  const kpis = useMemo(() => kpiItems(data, { decider, dueReminders: dueList.length }), [data, decider, dueList]);
  const statusData = useMemo(() => STATUS_KEYS.map((k) => data.totals[k]), [data]);
  const months = useMemo(() => bucketMonths(data.days, calendar, data.asOf), [data, calendar]);
  const aging = useMemo(() => AGING_LABELS.map((_, i) => Math.round(data.aging.find((a) => a.k === i)?.usd || 0)), [data]);

  return (
    <div className="crm-tab-panel">
      <DashboardFilters
        filters={filters}
        extraActive={Boolean(issuer || currency.length)}
        onChange={setFilters}
        options={options}
        placeholder="همه کارشناسان"
        actions={(
          <>
            <Dropdown value={issuer} onChange={(v) => setFilters((f) => ({ ...f, issuer: v }))} options={issuerOpts} placeholder="همه صادرکنندگان" />
            <Dropdown multiple value={currency} onChange={(v) => setFilters((f) => ({ ...f, currency: v }))} options={currencyOptsOf(settings)} placeholder="همه ارزها" />
            {decider && <button type="button" className="crm-btn-ghost" onClick={() => setSettingsOpen(true)}><SettingsIcon />تنظیمات</button>}
          </>
        )}
      />
      {failed ? (
        <div className="crm-empty">بارگذاری داشبورد ناموفق بود <button type="button" className="crm-btn-ghost" onClick={retry}>تلاش دوباره</button></div>
      ) : (
        <>
          <KpiCards items={kpis} onSelectKpi={(t) => (t.startsWith('/') ? router.push(t) : setUrgentOpen((o) => !o))} />
          {urgentOpen && <UrgentList decider={decider} version={version} scope={scope} dueList={dueList} onOpen={(id) => setModal({ id })} onOpenReminder={(rm) => (rm.ref ? setModal({ id: rm.ref }) : router.push('/documents/calendar'))} />}
          <div className="crm-charts">
            <ChartCard title="روند ماهانه پیش‌فاکتورها (USD)" type="bar" labels={months.labels} data={months.data} colors={MONTH_COLORS} dark={dark} unit="USD" />
            <ChartCard title="وضعیت پیش‌فاکتورها" type="doughnut" labels={STATUS_LABELS} data={statusData} colors={STATUS_COLORS} dark={dark} onSelect={(i) => setStatus((s) => (s === STATUS_KEYS[i] ? '' : STATUS_KEYS[i]))} />
          </div>
          <div className="crm-charts">
            <ChartCard title="معوقات بر اساس سن (USD)" type="bar" labels={AGING_LABELS} data={aging} colors={AGING_COLORS} dark={dark} unit="USD" />
          </div>
        </>
      )}
      {modal && <ProformaFormModal proformaId={modal.id} issuers={issuers} experts={experts} onChanged={() => { refresh(); setVersion((v) => v + 1); }} onClose={() => setModal(null)} />}
      {settingsOpen && <DocSettingsModal onSaved={refresh} onClose={() => setSettingsOpen(false)} />}
    </div>
  );
}
