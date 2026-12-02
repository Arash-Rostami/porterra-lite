import { redirect } from 'next/navigation';
import { getSessionUser } from '@/lib/auth.js';
import { listProformas, pageIssuers, listDocExperts } from '@/lib/documents/queries.js';
import Utils from '@/lib/utils.js';
import ProformasPanel from '@/components/documents/ProformasPanel.jsx';

const STATUSES = ['approved', 'pending', 'rejected', 'cancelled'];

export default async function ProformasPage({ searchParams }) {
  if (!Utils.hasAccess(await getSessionUser(), 'documents')) redirect('/');
  const { status } = await searchParams;
  const initialStatus = STATUSES.includes(status) ? status : '';
  const [initial, issuers, experts] = await Promise.all([listProformas({ page: 1, size: 20, ...(initialStatus && { status: initialStatus }) }), pageIssuers({ active: '1' }), listDocExperts()]);
  return <ProformasPanel key={initialStatus || 'all'} initial={initial} issuers={issuers.issuers.map(({ id, name }) => ({ id, name }))} experts={experts} initialFilters={initialStatus ? { status: [initialStatus] } : undefined} />;
}
