'use client';
import { useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import CalendarPanel from '../calendar/CalendarPanel.jsx';
import Utils from '../../lib/utils.js';
import { toast } from '../ui/Toast.jsx';
import { addReminder, useStore } from '../../lib/store.js';
import { summaryAction } from '../../lib/documents/api.js';
import { cleanErr, newId } from '../../lib/documents/format.js';
import { eventsOf } from '../../lib/documents/stats.js';
import { useProformaPicker } from './hooks.js';

const ProformaFormModal = dynamic(() => import('./ProformaFormModal.jsx'), { ssr: false });

const NO_RECORDS = [];
const LEGEND = [
  { label: 'صدور پیش‌فاکتور', tone: '-none' },
  { label: 'رسیدن', tone: '-success' },
  { label: 'بارگیری', tone: '-progress' },
  { label: 'سررسید', tone: '-warn' },
  { label: 'سررسید گذشته', tone: '-fail' },
];

export default function DocumentsCalendar({ issuers, experts, expert, compact, onChanged }) {
  const currentUser = useStore((s) => s.currentUser);
  const allReminders = useStore((s) => s.reminders);
  const [rows, setRows] = useState(NO_RECORDS);
  const [modal, setModal] = useState(null);
  const picker = useProformaPicker();
  const seq = useRef(0);
  const range = useRef(null);

  const showOwn = !expert || (currentUser && expert === Utils.recipientKey(currentUser));
  const reminders = useMemo(() => showOwn ? allReminders.filter((r) => Boolean(r.ref) && currentUser?.agentCode && r.forAgent === currentUser.agentCode) : NO_RECORDS, [allReminders, currentUser, showOwn]);
  const extra = useMemo(() => eventsOf(rows), [rows]);
  const agentOptions = useMemo(() => experts.filter((e) => e.agent).map((e) => ({ value: e.key, label: e.name })), [experts]);

  const reminderSubject = {
    label: 'پیش‌فاکتور',
    placeholder: 'شماره پیش‌فاکتور یا نام خریدار را جستجو کنید',
    records: picker.records,
    onChange: picker.onChange,
  };

  function submitReminder(form, { selected, agent }) {
    const company = form.company.trim();
    if (!company) { toast('پیش‌فاکتور یا موضوع یادآوری را وارد کنید'); return false; }
    const own = currentUser?.agentCode || null;
    const elevated = currentUser && (currentUser.role === 'admin' || currentUser.role === 'developer');
    const chosen = Array.isArray(agent) ? (agent.length === 1 ? agent[0] : '') : agent;
    const forAgent = elevated && chosen && agentOptions.some((o) => o.value === chosen) ? chosen : own;
    if (!forAgent) { toast('برای ثبت یادآوری، کد کارشناس لازم است'); return false; }
    const ref = picker.idFor(company);
    if (!ref) { toast('پیش‌فاکتور را از فهرست پیشنهادی انتخاب کنید'); return false; }
    picker.clear();
    addReminder({
      id: newId('REM'),
      ref, custKey: null, company, dueDate: form.date || selected, dueTime: form.time || null,
      forAgent, text: form.text.trim() || null, createdAt: Date.now(), done: false,
    });
    toast('یادآوری ثبت شد');
    return true;
  }

  async function load(from, to) {
    const mine = ++seq.current;
    range.current = [from, to];
    try {
      const res = await summaryAction({ view: 'events', from, to, ...(expert && { expert }) });
      if (mine !== seq.current) return;
      setRows(res.events);
      if (res.truncated) toast('رویدادهای این بازه زیاد است و فقط بخشی نمایش داده می‌شود');
    } catch (err) {
      if (mine === seq.current) toast(cleanErr(err, 'بارگذاری رویدادها ناموفق بود'));
    }
  }

  return (
    <>
      <CalendarPanel records={NO_RECORDS} reminders={reminders} extraEvents={extra} onOpenExtra={(x) => setModal({ id: x.proformaId })} onRange={load} agentOptions={agentOptions} legend={LEGEND} initialView={compact ? 'week' : 'month'} reminderForm={!compact} reminderSubject={reminderSubject} onSubmitReminder={submitReminder} onOpenReminder={(rm) => { if (rm.ref) setModal({ id: rm.ref }); }} />
      {modal && <ProformaFormModal proformaId={modal.id} issuers={issuers} experts={experts} onChanged={() => { if (range.current) load(...range.current); onChanged?.(); }} onClose={() => setModal(null)} />}
    </>
  );
}
