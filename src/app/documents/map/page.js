import { redirect } from 'next/navigation';
import { getSessionUser, isElevated } from '@/lib/auth.js';
import { getSummary, pageIssuers, listDocExperts } from '@/lib/documents/queries.js';
import { addDays, canDecide, todayIso } from '@/lib/documents/rules.js';
import Utils from '@/lib/utils.js';
import { FILTERS } from '@/lib/documents/ports.js';
import ShippingMap from '@/components/documents/ShippingMap.jsx';
import MapAttention from '@/components/documents/MapAttention.jsx';

const STATES = [...FILTERS.map((f) => f.key), 'late', 'unpaid', 'nobol'];

export default async function DocumentsMapPage({ searchParams }) {
  const user = await getSessionUser();
  if (!Utils.hasAccess(user, 'documents')) redirect('/');
  const { state, expert } = await searchParams;
  const initialFilter = STATES.includes(state) ? state : 'all';
  const experts = await listDocExperts();
  const decider = canDecide(user);
  const own = Utils.recipientKey(user);
  const elevated = isElevated(user);
  const expertKey = !decider ? own : expert === 'none' ? 'none' : experts.some((e) => e.key === expert) ? expert : expert === 'all' || elevated ? '' : own;
  const today = todayIso();
  const [initial, issuers, tasks, events, customers] = await Promise.all([
    getSummary({ view: 'shipments', size: 500 }),
    pageIssuers({ active: '1' }),
    getSummary({ view: 'tasks', expert: expertKey }),
    getSummary({ view: 'events', from: today, to: addDays(today, 7) }),
    getSummary({ view: 'customers', size: 5, sort: 'usdRem', dir: 'desc' }),
  ]);
  return (
    <>
      <MapAttention admin={elevated} tasks={tasks} events={events} customers={customers} myHref={decider && expertKey ? `/documents?tab=my&expert=${encodeURIComponent(expertKey)}` : '/documents?tab=my'} />
      <ShippingMap key={initialFilter} initial={initial} issuers={issuers.issuers.map(({ id, name }) => ({ id, name }))} experts={experts} initialFilter={initialFilter} />
    </>
  );
}
