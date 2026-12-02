import { redirect } from 'next/navigation';
import { getSessionUser } from '@/lib/auth.js';
import { getSummary, pageIssuers, listDocExperts } from '@/lib/documents/queries.js';
import Utils from '@/lib/utils.js';
import { FILTERS } from '@/lib/documents/ports.js';
import ShippingMap from '@/components/documents/ShippingMap.jsx';

const STATES = [...FILTERS.map((f) => f.key), 'late', 'unpaid', 'nobol'];

export default async function DocumentsMapPage({ searchParams }) {
  if (!Utils.hasAccess(await getSessionUser(), 'documents')) redirect('/');
  const { state } = await searchParams;
  const initialFilter = STATES.includes(state) ? state : 'all';
  const [initial, issuers, experts] = await Promise.all([getSummary({ view: 'shipments', size: 500 }), pageIssuers({ active: '1' }), listDocExperts()]);
  return <ShippingMap key={initialFilter} initial={initial} issuers={issuers.issuers.map(({ id, name }) => ({ id, name }))} experts={experts} initialFilter={initialFilter} />;
}
