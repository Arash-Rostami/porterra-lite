import { redirect } from 'next/navigation';
import { getSessionUser } from '@/lib/auth.js';
import { getSummary, pageIssuers, listDocExperts } from '@/lib/documents/queries.js';
import Utils from '@/lib/utils.js';
import ShippingMap from '@/components/documents/ShippingMap.jsx';

export default async function DocumentsMapPage() {
  if (!Utils.hasAccess(await getSessionUser(), 'documents')) redirect('/');
  const [initial, issuers, experts] = await Promise.all([getSummary({ view: 'shipments', size: 500 }), pageIssuers({ active: '1' }), listDocExperts()]);
  return <ShippingMap initial={initial} issuers={issuers.issuers.map(({ id, name }) => ({ id, name }))} experts={experts} />;
}
