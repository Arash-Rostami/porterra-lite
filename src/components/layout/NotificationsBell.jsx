'use client';
import { useState, useRef, useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { getDueReminders, markReminderDone, refreshNotifications, markNotificationRead, markAllNotificationsRead, inWorkspace, findLatestComment, custKey, useScopedData, useStore } from '../../lib/store.js';
import { openProfile } from '../../lib/uiStore.js';
import { coordLabel } from '../../lib/filters.js';
import { BellIcon, CheckIcon } from '../ui/Icon.jsx';
import { toast } from '../ui/Toast.jsx';
import Utils from '../../lib/utils.js';
import { useUiStore } from '../../lib/uiStore.js';
import { formatDisplayDate } from '../../lib/calendar.js';
import Pagination, { paginate } from '../ui/Pagination.jsx';

const PER_PAGE = 6;

// surfaces due reminders + latest comment on every tab, not just Suggestions
export default function NotificationsBell() {
  const router = useRouter();
  const { records, reminders: crmReminders, notifications, companyMeta, currentUser } = useScopedData();
  const allReminders = useStore((s) => s.reminders);
  const inDocs = Utils.inDocsView(usePathname(), currentUser);
  const reminders = inDocs ? allReminders.filter((rm) => rm.ref) : crmReminders;
  const wasDocs = useRef(false);
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [notifPage, setNotifPage] = useState(1);
  const rootRef = useRef(null);
  const calendar = useUiStore((u) => u.calendar);

  function toggleOpen() {
    if (inDocs && !open) refreshNotifications(true);
    setOpen((o) => !o);
    setPage(1);
    setNotifPage(1);
  }

  useEffect(() => {
    function onDocClick(e) {
      if (rootRef.current && !rootRef.current.contains(e.target)) setOpen(false);
    }
    document.addEventListener('click', onDocClick);
    return () => document.removeEventListener('click', onDocClick);
  }, []);

  useEffect(() => {
    if (inDocs) {
      wasDocs.current = true;
      return undefined;
    }
    if (wasDocs.current) {
      wasDocs.current = false;
      refreshNotifications();
    }
    const tick = () => { if (!document.hidden) refreshNotifications(); };
    const id = setInterval(tick, 60000);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [inDocs]);

  const due = getDueReminders(inDocs ? reminders.filter((rm) => !!currentUser?.agentCode && rm.forAgent === currentUser.agentCode) : reminders);
  const duePaged = paginate(due, page, PER_PAGE);
  const unread = notifications.filter((n) => !n.read && inWorkspace(n, inDocs ? 'documents' : 'crm')).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  const unreadPaged = paginate(unread, notifPage, PER_PAGE);
  const latestComment = inDocs ? null : findLatestComment(companyMeta, records);

  function goTo(id, tab, sub) {
    if (id === '#documents') router.push('/documents?tab=messages');
    else if (id === null) router.push('/messages');
    else if (tab === 'proforma') router.push('/documents/proformas/' + encodeURIComponent(id) + (sub ? '?tab=' + sub : ''));
    else openProfile(id, false, tab);
    setOpen(false);
  }

  return (
    <div className="crm-notif-wrap" ref={rootRef}>
      <button type="button" className="crm-theme-toggle crm-notif-bell" onClick={toggleOpen} title="اعلان‌ها">
        <BellIcon />
        {(due.length + unread.length) > 0 && <span className="crm-notif-badge">{(due.length + unread.length) > 9 ? '9+' : (due.length + unread.length)}</span>}
      </button>

      {open && (
        <div className="crm-notif-dropdown">
          {!!unread.length && (
            <>
              <div className="crm-notif-dropdown-title">اعلان‌ها <button type="button" className="crm-btn-ghost" onClick={() => markAllNotificationsRead(inDocs ? 'documents' : 'crm')}><CheckIcon />همه خوانده شد</button></div>
              {unreadPaged.pageItems.map((n) => {
                const rec = records.find((r) => custKey(r.company) === n.custKey);
                return (
                  <div className="crm-notif-item" key={n.id}>
                    <div className="crm-notif-item-main" onClick={() => (n.type === 'mention' ? goTo(n.custKey === '#documents' ? '#documents' : null) : n.type === 'proforma' && n.custKey ? goTo(n.custKey, 'proforma', String(n.text || '').includes('در مکاتبات پیش‌فاکتور') ? 'comments' : undefined) : rec && goTo(rec.id, n.type === 'comment' ? 'correspondence' : 'form'))}>
                      <div className="crm-notif-item-company">{n.type === 'mention' ? 'پیام‌رسان' : (n.company || '-')}</div>
                      <div className="crm-notif-item-text">{n.text}</div>
                      <div className="crm-notif-item-meta">{Utils.formatTs(n.createdAt, calendar)}</div>
                    </div>
                    <button type="button" className="crm-notif-done-btn" title="خوانده شد" onClick={(e) => { e.stopPropagation(); markNotificationRead(n.id); }}>
                      <CheckIcon />
                    </button>
                  </div>
                );
              })}
              <Pagination safePage={unreadPaged.safePage} totalPages={unreadPaged.totalPages} onPage={setNotifPage} />
            </>
          )}
          <div className="crm-notif-dropdown-title">یادآوری‌های سررسیدشده</div>
          {!due.length ? (
            <div className="crm-notif-empty">{inDocs ? 'یادآوری سررسیدشده‌ای نیست' : '🎉 پیشنهاد تماسی نیست — همه پیگیری‌ها به‌روزن'}</div>
          ) : duePaged.pageItems.map((rm) => {
            const rec = records.find((r) => custKey(r.company) === rm.custKey);
            return (
              <div className="crm-notif-item" key={rm.id}>
                <div className="crm-notif-item-main" onClick={() => (rm.ref ? goTo(rm.ref, 'proforma', 'reminders') : rec && goTo(rec.id))}>
                  <div className="crm-notif-item-company">{rm.company}{rm.forAgent ? ' — ' + coordLabel(rm.forAgent) : ''}</div>
                  {rm.text && <div className="crm-notif-item-text">{rm.text}</div>}
                  <div className="crm-notif-item-meta">{formatDisplayDate(Utils.fromISODate(rm.dueDate), calendar)}{rm.dueTime ? ' — ' + rm.dueTime : ''}</div>
                </div>
                <button type="button" className="crm-notif-done-btn" title="انجام شد" onClick={(e) => { e.stopPropagation(); markReminderDone(rm.id); toast('یادآوری به‌عنوان انجام‌شده علامت خورد'); }}>
                  <CheckIcon />
                </button>
              </div>
            );
          })}
          <Pagination safePage={duePaged.safePage} totalPages={duePaged.totalPages} onPage={setPage} />

          {latestComment && (
            <>
              <div className="crm-notif-dropdown-title">آخرین مکاتبه</div>
              <div className="crm-notif-item">
                <div className="crm-notif-item-main" onClick={() => latestComment.record && goTo(latestComment.record.id, 'correspondence')}>
                  <div className="crm-notif-item-company">{latestComment.companyLabel}</div>
                  <div className="crm-notif-item-text">{latestComment.comment.author ? `${latestComment.comment.author}: ` : ''}{latestComment.comment.text}</div>
                  <div className="crm-notif-item-meta">{Utils.formatTs(latestComment.comment.ts, calendar)}</div>
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
