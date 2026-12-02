import { redirect } from 'next/navigation';
import { getSessionUser } from '@/lib/auth.js';
import { getSummary, listDocExperts, listProformas, pageIssuers } from '@/lib/documents/queries.js';
import { canDecide } from '@/lib/documents/rules.js';
import { myUrgentParams } from '@/lib/documents/stats.js';
import Utils from '@/lib/utils.js';
import MyDashboard from '@/components/documents/MyDashboard.jsx';

export default async function MyDocumentsPage({ searchParams }) {
  const user = await getSessionUser();
  if (!Utils.hasAccess(user, 'documents')) redirect('/');
  const { expert } = await searchParams;
  const experts = await listDocExperts();
  const decider = canDecide(user);
  const own = Utils.recipientKey(user);
  const expertKey = decider && experts.some((e) => e.key === expert) ? expert : own;
  const [urgent, dash, proformas, issuers] = await Promise.all([
    getSummary(myUrgentParams(expertKey)),
    getSummary({ view: 'dashboard', expert: expertKey }),
    listProformas({ expert: expertKey, page: 1, size: 20 }),
    pageIssuers({ active: '1' }),
  ]);
  return (
    <MyDashboard
      key={expertKey}
      expertKey={expertKey}
      own={expertKey === own}
      noExpert={!experts.some((e) => e.key === expertKey)}
      decider={decider}
      experts={experts}
      issuers={issuers.issuers.map(({ id, name }) => ({ id, name }))}
      initialUrgent={urgent}
      initialDash={dash}
      initialProformas={proformas}
    />
  );
}
