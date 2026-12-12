'use client';
import { useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import KpiCards from '../dashboard/KpiCards.jsx';
import Dropdown from '../ui/Dropdown.jsx';
import { toast } from '../ui/Toast.jsx';
import * as Icons from '../ui/Icon.jsx';
import { markReminderDone, updateReminder, useStore } from '../../lib/store.js';
import { useUiStore } from '../../lib/uiStore.js';
import { todayIso } from '../../lib/documents/rules.js';
import { summaryAction } from '../../lib/documents/api.js';
import { TASK_KINDS, TASK_TONES, isoDisplay } from '../../lib/documents/format.js';
import { NO_REMINDERS, count, dueReminders, myKpiItems, postponeDate, taskList, taskSummary } from '../../lib/documents/stats.js';
import { useRemoteList } from './hooks.js';
import ProformasPanel from './ProformasPanel.jsx';
import Collapsible from './Collapsible.jsx';

const ProformaFormModal = dynamic(() => import('./ProformaFormModal.jsx'), { ssr: false });
const TASK_PAGE = 50;
const RECEIPT_PAGE = 20;
const MyBoard = dynamic(() => import('./MyBoard.jsx'), { ssr: false });
const PickModal = dynamic(() => import('./MyBoard.jsx').then((m) => m.PickModal), { ssr: false });

function TaskRow({ task, onAct, onOpen }) {
  const spec = TASK_KINDS[task.kind];
  const tone = TASK_TONES[task.severity];
  const reminder = task.reminder;
  const Glyph = spec && Icons[spec.icon];

  function done() {
    markReminderDone(reminder?.id);
    toast('یادآوری انجام شد');
  }

  function postpone() {
    updateReminder(reminder?.id, { dueDate: postponeDate(reminder?.dueDate) });
    toast('یادآوری به روز بعد منتقل شد');
  }

  return (
    <div className="crm-history-item">
      <div className="crm-history-item-top">
        <span><b className="crm-mono" dir="ltr">{task.number}</b> {task.buyer}</span>
        <span className={`crm-status-badge ${tone.className}`}>{tone.text}</span>
      </div>
      <div className="crm-history-item-notes">{reminder ? reminder.text || 'یادآوری' : spec.text(task)}</div>
      <div className="crm-table-actions">
        {reminder ? (
          <>
            <button type="button" className="crm-btn-primary" onClick={done}><Icons.CheckIcon />انجام شد</button>
            <button type="button" className="crm-btn-ghost" onClick={postpone}><Icons.CalendarIcon />تعویق</button>
          </>
        ) : (
          <button type="button" className="crm-btn-primary" onClick={() => onAct(task)}><Glyph />{spec.action}</button>
        )}
        {task.proformaId && <button type="button" className="crm-btn-ghost" onClick={() => onOpen(task.proformaId)}><Icons.DocumentIcon />باز کردن پرونده</button>}
      </div>
    </div>
  );
}

export default function MyDashboard({ expertKey, own, decider, admin, experts, issuers, initialTasks, initialDash, initialProformas }) {
  const router = useRouter();
  const currentUser = useStore((s) => s.currentUser);
  const reminders = useStore((s) => s.reminders);
  const calendar = useUiStore((u) => u.calendar);
  const [modal, setModal] = useState(null);
  const [pick, setPick] = useState(null);
  const [rev, setRev] = useState(0);
  const [dirty, setDirty] = useState(false);
  const [limit, setLimit] = useState(TASK_PAGE);
  const [receiptLimit, setReceiptLimit] = useState(RECEIPT_PAGE);
  const today = todayIso();
  const options = useMemo(() => [{ value: 'all', label: 'همه پرونده‌ها' }, { value: 'none', label: 'بدون کارشناس' }, ...experts.map((e) => ({ value: e.key, label: e.name }))], [experts]);
  const dash = useRemoteList(initialDash, summaryAction, { view: 'dashboard', expert: expertKey });
  const tasks = useRemoteList(initialTasks, summaryAction, { view: 'tasks', expert: expertKey });
  const dueList = useMemo(() => (own ? dueReminders(reminders, currentUser, today) : NO_REMINDERS), [own, reminders, currentUser, today]);
  const list = useMemo(() => taskList(tasks.data.tasks, dueList, admin, today), [tasks.data, dueList, admin, today]);
  const kpis = useMemo(() => myKpiItems(dash.data, expertKey), [dash.data, expertKey]);
  const shown = useMemo(() => {
    let receipts = 0;
    const kept = list.filter((t) => t.kind !== 'noReceipt' || ++receipts <= receiptLimit);
    return { rows: kept.slice(0, limit), more: kept.length > limit, hiddenReceipts: receipts - Math.min(receipts, receiptLimit) };
  }, [list, limit, receiptLimit]);
  const changed = () => {
    dash.refresh();
    tasks.refresh();
    setRev((v) => v + 1);
  };
  const closeModal = () => {
    setModal(null);
    if (dirty) {
      setDirty(false);
      changed();
    }
  };
  const open = (id) => setModal({ id });
  const proformasTitle = expertKey ? (expertKey === 'none' ? 'پرونده‌های بدون کارشناس' : own ? 'پرونده‌های من' : 'پرونده‌ها') : 'همه پرونده‌ها';

  return (
    <div className="crm-overview">
      <div className="crm-tab-panel">
        <div className="crm-section">
          <div className="crm-section-title-row">
            <div>
              <div className="crm-section-title">سلام{currentUser ? `، ${currentUser.displayName || currentUser.username}` : ''}</div>
              <div className="crm-history-item-notes">{isoDisplay(today, calendar)} · {taskSummary(list, dash.data.totals.open)}</div>
            </div>
            <div className="crm-table-actions">
              <button type="button" className="crm-btn-primary" onClick={() => open(null)}><Icons.PlusIcon />پیش‌فاکتور جدید</button>
              <button type="button" className="crm-btn-ghost" onClick={() => setPick('payments')}><Icons.PlusIcon />ثبت پرداخت</button>
              <button type="button" className="crm-btn-ghost" onClick={() => setPick('bols')}><Icons.PlusIcon />ثبت بارنامه</button>
              <Link href="/documents/reports" className="crm-btn-ghost"><Icons.DocumentIcon />گزارش من</Link>
              <Link href="/documents/calendar" className="crm-btn-ghost"><Icons.CalendarIcon />تقویم</Link>
            </div>
          </div>
          {decider && (
            <div className="crm-toolbar">
              <Dropdown value={expertKey || 'all'} onChange={(v) => router.push(`/documents?tab=my&expert=${encodeURIComponent(v)}`)} options={options} placeholder="کارشناس" />
            </div>
          )}
        </div>
        <KpiCards items={kpis} onSelectKpi={(t) => router.push(t)} />
        <Collapsible title="کارهای امروز و فوری" badge={`${list.length.toLocaleString('en-US')} کار`}>
          <div className="crm-history-list -flat">
            {tasks.failed && <div className="crm-empty">بارگذاری کارها ناموفق بود <button type="button" className="crm-btn-ghost" onClick={tasks.retry}>تلاش دوباره</button></div>}
            {shown.rows.length ? shown.rows.map((t) => <TaskRow key={t.key} task={t} onAct={(x) => setModal({ id: x.proformaId, tab: TASK_KINDS[x.kind].tab })} onOpen={open} />) : !tasks.failed && <div className="crm-empty">کار فوری‌ای وجود ندارد</div>}
            {shown.more && <button type="button" className="crm-btn-ghost" onClick={() => setLimit((n) => n + TASK_PAGE)}>نمایش بیشتر</button>}
            {shown.hiddenReceipts > 0 && <button type="button" className="crm-btn-ghost" onClick={() => setReceiptLimit((n) => n + RECEIPT_PAGE)}>نمایش بیشتر پرداخت‌های بدون فیش ({count(shown.hiddenReceipts)})</button>}
            {tasks.data.truncated && <div className="crm-history-item-notes">فقط بخشی از کارها نمایش داده می‌شود</div>}
          </div>
        </Collapsible>
      </div>
      <MyBoard experts={experts} expertKey={expertKey} decider={decider} own={own} version={rev} onOpen={open} onChanged={changed} />
      <Collapsible title={proformasTitle}>
        <ProformasPanel initial={initialProformas} issuers={issuers} experts={experts} scope={expertKey ? { expert: expertKey } : undefined} title={proformasTitle} onChanged={changed} version={rev} />
      </Collapsible>
      {pick && <PickModal kind={pick} onPick={(id) => { setModal({ id, tab: pick }); setPick(null); }} onClose={() => setPick(null)} />}
      {modal && <ProformaFormModal proformaId={modal.id} initialTab={modal.tab} issuers={issuers} experts={experts} onChanged={() => setDirty(true)} onClose={closeModal} />}
    </div>
  );
}
