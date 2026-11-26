import { redirect } from 'next/navigation';
import { getSessionUser } from '@/lib/auth.js';
import { WORKSPACES } from '@/lib/workspaces.js';
import Utils from '@/lib/utils.js';
import WorkspaceChooser from '@/components/layout/WorkspaceChooser.jsx';

export const dynamic = 'force-dynamic';

export default async function RootPage() {
  const user = await getSessionUser();
  if (!user) redirect('/login?expired=1');
  const allowed = WORKSPACES.filter((w) => Utils.hasAccess(user, w.key));
  if (allowed.length === 1) redirect(allowed[0].href);
  return <WorkspaceChooser allowed={allowed} username={user.username} displayName={user.displayName || user.username} />;
}
