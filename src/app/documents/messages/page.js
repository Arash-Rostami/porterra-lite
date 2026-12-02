import { redirect } from 'next/navigation';
import { getSessionUser } from '@/lib/auth.js';
import { listDocExperts } from '@/lib/documents/queries.js';
import Utils from '@/lib/utils.js';
import DocumentsMessenger from '@/components/documents/DocumentsMessenger.jsx';

export default async function DocumentsMessagesPage() {
  if (!Utils.hasAccess(await getSessionUser(), 'documents')) redirect('/');
  const experts = await listDocExperts();
  return (
    <div className="crm-tab-panel">
      <DocumentsMessenger experts={experts} />
    </div>
  );
}
