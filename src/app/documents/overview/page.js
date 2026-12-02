import { redirect } from 'next/navigation';
import { getSessionUser } from '@/lib/auth.js';
import { customerSummary, getSummary, listDocExperts, pageIssuers } from '@/lib/documents/queries.js';
import Utils from '@/lib/utils.js';
import DocumentsOverview from '@/components/documents/DocumentsOverview.jsx';

export default async function DocumentsOverviewPage() {
  if (!Utils.hasAccess(await getSessionUser(), 'documents')) redirect('/');
  const [dashboard, shipments, customers, issuers, experts] = await Promise.all([
    getSummary({ view: 'dashboard' }),
    getSummary({ view: 'shipments', size: 500 }),
    customerSummary({ page: 1, size: 5, sort: 'usdRem', dir: 'desc' }),
    pageIssuers({ active: '1' }),
    listDocExperts(),
  ]);
  return <DocumentsOverview dashboard={dashboard} shipments={shipments} customers={customers} issuers={issuers.issuers.map(({ id, name }) => ({ id, name }))} experts={experts} />;
}
