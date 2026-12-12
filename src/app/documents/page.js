import { redirect } from 'next/navigation';
import { getSessionUser, isElevated } from '@/lib/auth.js';
import { customerSummary, getSummary, listDocExperts, listProformas, pageIssuers } from '@/lib/documents/queries.js';
import { canDecide } from '@/lib/documents/rules.js';
import Utils from '@/lib/utils.js';
import DocumentsDashboard from '@/components/documents/DocumentsDashboard.jsx';
import DashboardTabs from '@/components/documents/DashboardTabs.jsx';
import MyDashboard from '@/components/documents/MyDashboard.jsx';
import DocumentsOverview from '@/components/documents/DocumentsOverview.jsx';
import DocumentsCalendar from '@/components/documents/DocumentsCalendar.jsx';
import AssistantPanel from '@/components/documents/AssistantPanel.jsx';
import DocumentsMessenger from '@/components/documents/DocumentsMessenger.jsx';

export default async function DocumentsPage({ searchParams }) {
  const user = await getSessionUser();
  if (!Utils.hasAccess(user, 'documents')) redirect('/');
  const { tab, expert, q } = await searchParams;
  if (tab === 'assistant') {
    const initialQ = typeof q === 'string' ? q.trim().slice(0, 100) : '';
    return (
      <>
        <DashboardTabs active="assistant" />
        <AssistantPanel experts={await listDocExperts()} initialQ={initialQ} />
      </>
    );
  }
  if (tab === 'messages') {
    return (
      <>
        <DashboardTabs active="messages" />
        <div className="crm-tab-panel">
          <DocumentsMessenger experts={await listDocExperts()} />
        </div>
      </>
    );
  }
  if (tab === 'my') {
    const experts = await listDocExperts();
    const decider = canDecide(user);
    const own = Utils.recipientKey(user);
    const elevated = isElevated(user);
    const expertKey = !decider ? own : expert === 'none' ? 'none' : experts.some((e) => e.key === expert) ? expert : expert === 'all' || elevated ? '' : own;
    const [tasks, dash, proformas, issuers] = await Promise.all([
      getSummary({ view: 'tasks', expert: expertKey }),
      getSummary({ view: 'dashboard', expert: expertKey }),
      listProformas({ expert: expertKey, page: 1, size: 20 }),
      pageIssuers({ active: '1' }),
    ]);
    return (
      <>
        <DashboardTabs active="my" />
        <MyDashboard
          key={expertKey || 'all'}
          expertKey={expertKey}
          own={expertKey === own || expertKey === ''}
          decider={decider}
          admin={elevated}
          experts={experts}
          issuers={issuers.issuers.map(({ id, name }) => ({ id, name }))}
          initialTasks={tasks}
          initialDash={dash}
          initialProformas={proformas}
        />
      </>
    );
  }
  if (tab === 'calendar') {
    const [issuers, experts] = await Promise.all([pageIssuers({ active: '1' }), listDocExperts()]);
    return (
      <>
        <DashboardTabs active="calendar" />
        <div className="crm-tab-panel">
          <DocumentsCalendar issuers={issuers.issuers.map(({ id, name }) => ({ id, name }))} experts={experts} />
        </div>
      </>
    );
  }
  if (tab === 'overview') {
    const [dashboard, shipments, customers, issuers, experts] = await Promise.all([
      getSummary({ view: 'dashboard' }),
      getSummary({ view: 'shipments', size: 500 }),
      customerSummary({ page: 1, size: 5, sort: 'usdRem', dir: 'desc' }),
      pageIssuers({ active: '1' }),
      listDocExperts(),
    ]);
    return (
      <>
        <DashboardTabs active="overview" />
        <DocumentsOverview dashboard={dashboard} shipments={shipments} customers={customers} issuers={issuers.issuers.map(({ id, name }) => ({ id, name }))} experts={experts} />
      </>
    );
  }
  const [initial, experts, issuers] = await Promise.all([getSummary({ view: 'dashboard', page: 1 }), listDocExperts(), pageIssuers({ active: '1' })]);
  return (
    <>
      <DashboardTabs active="main" />
      <DocumentsDashboard initial={initial} experts={experts} issuers={issuers.issuers.map(({ id, name }) => ({ id, name }))} />
    </>
  );
}
