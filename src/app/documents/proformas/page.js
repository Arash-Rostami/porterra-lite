import { redirect } from 'next/navigation';
import { getSessionUser } from '@/lib/auth.js';
import { listProformas, pageIssuers, listDocExperts } from '@/lib/documents/queries.js';
import Utils from '@/lib/utils.js';
import ProformasPanel from '@/components/documents/ProformasPanel.jsx';

export default async function ProformasPage() {
  if (!Utils.hasAccess(await getSessionUser(), 'documents')) redirect('/');
  const [initial, issuers, experts] = await Promise.all([listProformas({ page: 1, size: 20 }), pageIssuers({ active: '1' }), listDocExperts()]);
  return <ProformasPanel initial={initial} issuers={issuers.issuers.map(({ id, name }) => ({ id, name }))} experts={experts} />;
}
