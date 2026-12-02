'use client';
import { useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import KpiCards from '../dashboard/KpiCards.jsx';
import Dropdown from '../ui/Dropdown.jsx';
import { useStore } from '../../lib/store.js';
import { todayIso } from '../../lib/documents/rules.js';
import { summaryAction } from '../../lib/documents/api.js';
import { NO_REMINDERS, dueReminders, myKpiItems, myUrgentParams } from '../../lib/documents/stats.js';
import { useRemoteList } from './hooks.js';
import UrgentList from './UrgentList.jsx';
import ProformasPanel from './ProformasPanel.jsx';
import DocumentsCalendar from './DocumentsCalendar.jsx';

const ProformaFormModal = dynamic(() => import('./ProformaFormModal.jsx'), { ssr: false });

export default function MyDashboard({ expertKey, own, noExpert, decider, experts, issuers, initialUrgent, initialDash, initialProformas }) {
  const router = useRouter();
  const currentUser = useStore((s) => s.currentUser);
  const reminders = useStore((s) => s.reminders);
  const [modal, setModal] = useState(null);
  const [rev, setRev] = useState(0);
  const options = useMemo(() => experts.map((e) => ({ value: e.key, label: e.name })), [experts]);
  const dash = useRemoteList(initialDash, summaryAction, { view: 'dashboard', expert: expertKey });
  const urgent = useRemoteList(initialUrgent, summaryAction, myUrgentParams(expertKey));
  const dueList = useMemo(() => (own ? dueReminders(reminders, currentUser, todayIso()) : NO_REMINDERS), [own, reminders, currentUser]);
  const kpis = useMemo(() => myKpiItems(dash.data, { tasks: urgent.data.total + dueList.length }), [dash.data, urgent.data, dueList]);
  const changed = () => {
    dash.refresh();
    urgent.refresh();
    setRev((v) => v + 1);
  };

  return (
    <div className="crm-overview">
      <div className="crm-tab-panel">
        {decider && (
          <div className="crm-section">
            <div className="crm-toolbar">
              <Dropdown value={expertKey} onChange={(v) => router.push(`/documents/my?expert=${encodeURIComponent(v)}`)} options={options} placeholder="کارشناس" />
            </div>
            {noExpert && <div className="crm-manual-hint">برای دیدن پرونده‌های یک کارشناس، او را از فهرست بالا انتخاب کنید</div>}
          </div>
        )}
        <KpiCards items={kpis} />
        <UrgentList title="کارهای امروز من" preset={{ rows: urgent.data.rows, total: urgent.data.total }} decider={decider} dueList={dueList} onOpen={(id) => setModal({ id })} onOpenReminder={(rm) => setModal({ id: rm.ref })} />
      </div>
      <ProformasPanel initial={initialProformas} issuers={issuers} experts={experts} scope={{ expert: expertKey }} title="پرونده‌های من" onChanged={changed} version={rev} />
      <div className="crm-tab-panel">
        <DocumentsCalendar expert={expertKey} compact issuers={issuers} experts={experts} onChanged={changed} />
      </div>
      {modal && <ProformaFormModal proformaId={modal.id} issuers={issuers} experts={experts} onChanged={changed} onClose={() => setModal(null)} />}
    </div>
  );
}
