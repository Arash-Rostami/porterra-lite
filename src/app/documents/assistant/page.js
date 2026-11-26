import { redirect } from 'next/navigation';
import { getSessionUser } from '@/lib/auth.js';
import Utils from '@/lib/utils.js';
import AssistantPanel from '@/components/documents/AssistantPanel.jsx';

export default async function AssistantPage() {
  if (!Utils.hasAccess(await getSessionUser(), 'documents')) redirect('/');
  return <AssistantPanel />;
}
