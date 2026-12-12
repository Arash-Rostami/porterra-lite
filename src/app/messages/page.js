import { redirect } from 'next/navigation';
import { getSessionUser } from '@/lib/auth.js';
import Utils from '@/lib/utils.js';

export default async function MessagesPage() {
    const user = await getSessionUser();
    redirect(user && !Utils.hasAccess(user, 'crm') ? '/documents?tab=messages' : '/dashboard?tab=messages');
}
