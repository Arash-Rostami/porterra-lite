'use client';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import MessengerPanel from '../../components/messages/MessengerPanel.jsx';
import { useScopedData, useStore } from '../../lib/store.js';
import Utils from '../../lib/utils.js';

export default function MessagesPage() {
    const { records } = useScopedData();
    const router = useRouter();
    const currentUser = useStore((s) => s.currentUser);
    const docsOnly = !!currentUser && !Utils.hasAccess(currentUser, 'crm');

    useEffect(() => {
        if (docsOnly) router.replace('/documents/messages');
    }, [docsOnly, router]);

    if (docsOnly) return null;

    return (
        <div className="crm-tab-panel" id="crmPanelMessages">
            <MessengerPanel records={records} />
        </div>
    );
}
