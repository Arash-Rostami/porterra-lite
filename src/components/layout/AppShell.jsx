'use client';
import { useEffect, useMemo, useRef } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import Sidebar from './Sidebar.jsx';
import Header from './Header.jsx';
import Footer from './Footer.jsx';
import BootLoader from './BootLoader.jsx';
import { Toast } from '../ui/Toast.jsx';
import LeadProfileModal from '../leads/LeadProfileModal.jsx';
import AgentProfileModal from '../agents/AgentProfileModal.jsx';
import ConfirmDialog from '../ui/ConfirmDialog.jsx';
import { useStore, loadAll, syncNow, markReminderDone } from '../../lib/store.js';
import { useUiStore, closeProfile, closeAgentProfile, openProfile, saveWorkspacePref } from '../../lib/uiStore.js';
import { useTheme } from '../../lib/theme.js';
import { summarize } from '../../lib/analytics.js';
import Utils from '../../lib/utils.js';

export default function AppShell({ children }) {
  const pathname = usePathname();
  const router = useRouter();
  const isAuth = pathname === '/login' || pathname === '/';
  const currentUser = useStore((s) => s.currentUser);
  const inDocs = Utils.inDocsView(pathname, currentUser);
  const shared = pathname.startsWith('/messages');
  const full = useStore((s) => s.full);
  const workspace = inDocs ? 'documents' : 'crm';
  const denied = !isAuth && !shared && !!currentUser && !Utils.hasAccess(currentUser, workspace);
  const records = useStore((s) => s.records);
  const companyMeta = useStore((s) => s.companyMeta);
  const reminders = useStore((s) => s.reminders);
  const loaded = useStore((s) => s.loaded);
  const offline = useStore((s) => s.offline);
  const queueCount = useStore((s) => s.queueCount);
  const profileId = useUiStore((u) => u.profileId);
  const profileTab = useUiStore((u) => u.profileTab);
  const agentProfile = useUiStore((u) => u.agentProfile);
  const fontScale = useUiStore((u) => u.fontScale);
  const { dark, toggleTheme } = useTheme();
  const offlineRef = useRef(offline);
  useEffect(() => { offlineRef.current = offline; }, [offline]);

  useEffect(() => { if (!isAuth) loadAll(inDocs ? 'identity' : undefined); }, [loaded, full, isAuth, inDocs]);

  useEffect(() => {
    if (denied) router.replace(inDocs ? '/dashboard' : '/documents');
    else if (currentUser && !isAuth && !shared) saveWorkspacePref(currentUser.username, workspace);
  }, [denied, inDocs, shared, isAuth, currentUser, workspace, router]);

  useEffect(() => {
    if (isAuth || inDocs || !offline) return;
    const retry = () => { if (offlineRef.current) syncNow(); };
    const id = setInterval(retry, 20000);
    const onOnline = () => retry();
    window.addEventListener('online', onOnline);
    return () => { clearInterval(id); window.removeEventListener('online', onOnline); };
  }, [offline, isAuth, inDocs]);

  const counts = useMemo(() => (loaded && !inDocs ? summarize(records) : null), [loaded, inDocs, records]);

  if (isAuth) {
    return <div className={`crm-root${dark ? ' -dark' : ''}`}>{pathname === '/' && <BootLoader />}{children}</div>;
  }

  const ready = loaded && !denied && (inDocs ? !!currentUser : full);

  return (
    <div className={`crm-root${dark ? ' -dark' : ''}`} id="crmRoot" style={{ zoom: String(fontScale) }}>
      <BootLoader />
      <Sidebar dark={dark} />
      <div className="crm-main">
        {offline && !inDocs && (
          <div className="crm-offline-banner">
            حالت آفلاین — {queueCount.toLocaleString('en-US')} تغییر در صف محلی — به‌محض برقراری اتصال، خودکار همگام‌سازی می‌شود
          </div>
        )}
        <Header counts={counts} dark={dark} onToggleTheme={toggleTheme} />
        {ready ? children : (
          <div className="crm-skeleton-page" aria-busy="true">
            <div className="crm-skeleton -sm" />
            <div className="crm-skeleton -lg" />
            <div className="crm-skeleton -lg" />
          </div>
        )}
        {ready && <Footer />}
      </div>

      {profileId && (
        <LeadProfileModal
          key={profileId + ':' + profileTab}
          recordId={profileId}
          records={records}
          companyMeta={companyMeta}
          reminders={reminders}
          onMarkReminderDone={markReminderDone}
          onClose={closeProfile}
          onOpenRecord={(id) => openProfile(id)}
        />
      )}
      {agentProfile && (
        <AgentProfileModal
          key={agentProfile}
          agent={agentProfile}
          records={records}
          onClose={closeAgentProfile}
          onOpenRecord={(id) => openProfile(id)}
        />
      )}
      <Toast />
      <ConfirmDialog />
    </div>
  );
}