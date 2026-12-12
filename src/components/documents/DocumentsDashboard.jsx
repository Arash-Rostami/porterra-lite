'use client';
import { useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import KpiCards from '../dashboard/KpiCards.jsx';
import DashboardFilters, { emptyDashboardFilters } from '../dashboard/DashboardFilters.jsx';
import Dropdown from '../ui/Dropdown.jsx';
import Link from 'next/link';
import { SearchIcon, SettingsIcon } from '../ui/Icon.jsx';
import { useTheme } from '../../lib/theme.js';
import { useUiStore } from '../../lib/uiStore.js';
import { useStore } from '../../lib/store.js';
import { FX_DEFAULT, canDecide, todayIso } from '../../lib/documents/rules.js';
import { summaryAction } from '../../lib/documents/api.js';
import { AGING_LABELS, bucketMonths, dueReminders, kpiItems } from '../../lib/documents/stats.js';
import { useDocSettings, useRemoteList } from './hooks.js';
import UrgentList from './UrgentList.jsx';

const ChartCard = dynamic(() => import('./ChartCard.jsx'), { ssr: false });
const ProformaFormModal = dynamic(() => import('./ProformaFormModal.jsx'), { ssr: false });
const DocSettingsModal = dynamic(() => import('./DocSettingsModal.jsx'), { ssr: false });

const currencyOptsOf = (settings) => Object.keys(settings ? settings.fx : FX_DEFAULT).map((c) => ({ value: c, label: c }));

const KPI_LINKS = { total: '/documents/proformas', usdApproved: '/documents/proformas?status=approved' };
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

  const dueList = useMemo(() => dueReminders(reminders, currentUser, todayIso()), [reminders, currentUser]);
  const scope = useMemo(() => ({ expert: [].concat(filters.coordinator || []).join(','), from: filters.dateFrom, to: filters.dateTo, issuer: filters.issuer || '', currency: [].concat(filters.currency || []).join(','), status }), [filters, status]);
  const kpis = useMemo(() => kpiItems(data, { decider, dueReminders: dueList.length }).map((k) => (KPI_LINKS[k.key] ? { ...k, target: KPI_LINKS[k.key] } : k)), [data, decider, dueList]);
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
            <Link className="crm-btn-ghost" href={`/documents?tab=assistant&q=${encodeURIComponent('معوقات این ماه')}`}><SearchIcon />معوقات این ماه</Link>
            {decider && <button type="button" className="crm-btn-ghost" onClick={() => setSettingsOpen(true)}><SettingsIcon />تنظیمات</button>}
          </>
        )}
      />
      {failed ? (
        <div className="crm-empty">بارگذاری داشبورد ناموفق بود <button type="button" className="crm-btn-ghost" onClick={retry}>تلاش دوباره</button></div>
      ) : (
        <>
          <KpiCards items={kpis} onSelectKpi={(t) => (t.startsWith('/') ? router.push(t) : setUrgentOpen((o) => !o))} />
          {urgentOpen && <UrgentList decider={decider} version={version} scope={scope} dueList={dueList} onOpen={(id) => setModal({ id })} onOpenReminder={(rm) => setModal({ id: rm.ref })} />}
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
