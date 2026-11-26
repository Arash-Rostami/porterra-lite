import { redirect } from 'next/navigation';
import { getSessionUser } from '@/lib/auth.js';
import { pageIssuers, listDocExperts } from '@/lib/documents/queries.js';
import Utils from '@/lib/utils.js';
import DocumentsCalendar from '@/components/documents/DocumentsCalendar.jsx';

export default async function DocumentsCalendarPage() {
  if (!Utils.hasAccess(await getSessionUser(), 'documents')) redirect('/');
  const [issuers, experts] = await Promise.all([pageIssuers({ active: '1' }), listDocExperts()]);
  return (
    <div className="crm-tab-panel">
      <DocumentsCalendar issuers={issuers.issuers.map(({ id, name }) => ({ id, name }))} experts={experts} />
    </div>
  );
}
