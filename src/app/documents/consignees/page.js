import { redirect } from 'next/navigation';
import { getSessionUser } from '@/lib/auth.js';
import { listConsignees } from '@/lib/documents/queries.js';
import Utils from '@/lib/utils.js';
import ConsigneesPanel from '@/components/documents/ConsigneesPanel.jsx';

export default async function ConsigneesPage() {
  if (!Utils.hasAccess(await getSessionUser(), 'documents')) redirect('/');
  return <ConsigneesPanel initial={await listConsignees({ page: 1, size: 20, sort: 'created', dir: 'desc' })} />;
}
