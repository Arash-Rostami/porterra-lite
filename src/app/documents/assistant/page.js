import { redirect } from 'next/navigation';
import { getSessionUser } from '@/lib/auth.js';
import { listDocExperts } from '@/lib/documents/queries.js';
import Utils from '@/lib/utils.js';
import AssistantPanel from '@/components/documents/AssistantPanel.jsx';

export default async function AssistantPage({ searchParams }) {
  if (!Utils.hasAccess(await getSessionUser(), 'documents')) redirect('/');
  const { q } = await searchParams;
  const initialQ = typeof q === 'string' ? q.trim().slice(0, 100) : '';
  return <AssistantPanel experts={await listDocExperts()} initialQ={initialQ} />;
}
