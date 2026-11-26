'use client';
import { useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import CalendarPanel from '../calendar/CalendarPanel.jsx';
import { toast } from '../ui/Toast.jsx';
import { addReminder, useStore } from '../../lib/store.js';
import { listProformasAction, summaryAction } from '../../lib/documents/api.js';
import { cleanErr, newId } from '../../lib/documents/format.js';
import { eventsOf } from '../../lib/documents/stats.js';
import { useSearchHits } from './hooks.js';

const ProformaFormModal = dynamic(() => import('./ProformaFormModal.jsx'), { ssr: false });

const NO_RECORDS = [];
const LEGEND = [
  { label: 'صدور پیش‌فاکتور', tone: '-none' },
  { label: 'رسیدن', tone: '-success' },
  { label: 'بارگیری', tone: '-progress' },
  { label: 'سررسید', tone: '-warn' },
  { label: 'سررسید گذشته', tone: '-fail' },
];
const findProformas = async (q) => (await listProformasAction({ q, size: 8 })).proformas;
const labelOf = (p) => [p.number, p.buyer].filter(Boolean).join(' — ');

export default function DocumentsCalendar({ issuers, experts }) {
  const currentUser = useStore((s) => s.currentUser);
  const allReminders = useStore((s) => s.reminders);
  const [rows, setRows] = useState(NO_RECORDS);
  const [modal, setModal] = useState(null);
  const [subject, setSubject] = useState('');
  const hits = useSearchHits(findProformas, subject, true);
  const seq = useRef(0);
  const range = useRef(null);
  const picked = useRef(null);

  const reminders = useMemo(() => allReminders.filter((r) => currentUser?.agentCode && r.forAgent === currentUser.agentCode), [allReminders, currentUser]);
  const extra = useMemo(() => eventsOf(rows), [rows]);
  const agentOptions = useMemo(() => experts.filter((e) => e.agent).map((e) => ({ value: e.key, label: e.name })), [experts]);

  const reminderSubject = useMemo(() => ({
    label: 'پیش‌فاکتور',
    placeholder: 'شماره پیش‌فاکتور یا نام خریدار را جستجو کنید',
    records: hits.map((p) => ({ company: labelOf(p) })),
    onChange: (v) => {
      setSubject(v);
      const hit = hits.find((p) => labelOf(p) === v);
      if (hit) picked.current = { label: v, id: hit.id };
    },
  }), [hits]);

  function submitReminder(form, { selected, agent }) {
    const company = form.company.trim();
    if (!company) { toast('پیش‌فاکتور یا موضوع یادآوری را وارد کنید'); return false; }
    const own = currentUser?.agentCode || null;
    const elevated = currentUser && (currentUser.role === 'admin' || currentUser.role === 'developer');
    const chosen = Array.isArray(agent) ? (agent.length === 1 ? agent[0] : '') : agent;
    const forAgent = elevated && chosen && agentOptions.some((o) => o.value === chosen) ? chosen : own;
    if (!forAgent) { toast('برای ثبت یادآوری، کد کارشناس لازم است'); return false; }
    const ref = picked.current && picked.current.label === company ? picked.current.id : null;
    if (!ref) { toast('پیش‌فاکتور را از فهرست پیشنهادی انتخاب کنید'); return false; }
    picked.current = null;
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
      const res = await summaryAction({ view: 'events', from, to });
      if (mine !== seq.current) return;
      setRows(res.events);
      if (res.truncated) toast('رویدادهای این بازه زیاد است و فقط بخشی نمایش داده می‌شود');
    } catch (err) {
      if (mine === seq.current) toast(cleanErr(err, 'بارگذاری رویدادها ناموفق بود'));
    }
  }

  return (
    <>
      <CalendarPanel records={NO_RECORDS} reminders={reminders} extraEvents={extra} onOpenExtra={(x) => setModal({ id: x.proformaId })} onRange={load} agentOptions={agentOptions} legend={LEGEND} reminderSubject={reminderSubject} onSubmitReminder={submitReminder} onOpenReminder={(rm) => { if (rm.ref) setModal({ id: rm.ref }); }} />
      {modal && <ProformaFormModal proformaId={modal.id} issuers={issuers} experts={experts} onChanged={() => range.current && load(...range.current)} onClose={() => setModal(null)} />}
    </>
  );
}
