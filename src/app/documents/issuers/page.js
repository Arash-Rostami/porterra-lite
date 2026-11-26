import { redirect } from 'next/navigation';
import { getSessionUser, isElevated } from '@/lib/auth.js';
import { listIssuers } from '@/lib/documents/queries.js';
import IssuersPanel from '@/components/documents/IssuersPanel.jsx';

export default async function IssuersPage() {
  const user = await getSessionUser();
  if (!isElevated(user)) redirect('/documents');
  return <IssuersPanel initial={await listIssuers()} />;
}
