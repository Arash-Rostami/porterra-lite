import { redirect } from 'next/navigation';
import { getSessionUser } from '@/lib/auth.js';
import { getSummary, listDocExperts, pageIssuers } from '@/lib/documents/queries.js';
import Utils from '@/lib/utils.js';
import DocumentsDashboard from '@/components/documents/DocumentsDashboard.jsx';

export default async function DocumentsPage() {
  if (!Utils.hasAccess(await getSessionUser(), 'documents')) redirect('/');
  const [initial, experts, issuers] = await Promise.all([getSummary({ view: 'dashboard', page: 1 }), listDocExperts(), pageIssuers({ active: '1' })]);
  return <DocumentsDashboard initial={initial} experts={experts} issuers={issuers.issuers.map(({ id, name }) => ({ id, name }))} />;
}
