'use client';
import { useState, useMemo } from 'react';
import { ReminderBanner, CommentBanner } from './ReminderBanner.jsx';
import RemindersList from './RemindersList.jsx';
import SuggestionsPanel from './SuggestionsPanel.jsx';
import { markReminderDone, useScopedData } from '../../lib/store.js';
import { computeSuggestions } from '../../lib/suggestions.js';
import { openProfile } from '../../lib/uiStore.js';
import { toast } from '../ui/Toast.jsx';

export default function SuggestionsView() {
    const { records, reminders, companyMeta } = useScopedData();
    const [showAll, setShowAll] = useState(false);
    const byAgent = useMemo(() => computeSuggestions(records), [records]);

    function handleMarkDone(id) {
        markReminderDone(id);
        toast('یادآوری به‌عنوان انجام‌شده علامت خورد');
    }

    return (
        <div className="crm-tab-panel" id="crmPanelSuggestions">
            <ReminderBanner byAgent={byAgent} />
            <CommentBanner companyMeta={companyMeta} records={records} onOpenProfile={openProfile} />
            <RemindersList reminders={reminders} records={records} onMarkDone={handleMarkDone} onOpenProfile={openProfile} />
            <SuggestionsPanel byAgent={byAgent} showAll={showAll} onToggleAll={() => setShowAll((v) => !v)} onOpenProfile={openProfile} />
        </div>
    );
}
