import { redirect } from 'next/navigation';
import { getSessionUser } from '@/lib/auth.js';
import { pageIssuers, listDocExperts } from '@/lib/documents/queries.js';
import Utils from '@/lib/utils.js';
import ProformaOpener from '@/components/documents/ProformaOpener.jsx';

const TABS = ['main', 'items', 'terms', 'payments', 'bols', 'comments', 'reminders'];

export default async function ProformaPage({ params, searchParams }) {
  if (!Utils.hasAccess(await getSessionUser(), 'documents')) redirect('/');
  const [{ id }, { tab }, issuers, experts] = await Promise.all([params, searchParams, pageIssuers({ active: '1' }), listDocExperts()]);
  return <ProformaOpener id={id} tab={TABS.includes(tab) ? tab : undefined} issuers={issuers.issuers.map(({ id: key, name }) => ({ id: key, name }))} experts={experts} />;
}
