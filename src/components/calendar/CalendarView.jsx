'use client';
import CalendarPanel from './CalendarPanel.jsx';
import { useScopedData } from '../../lib/store.js';

export default function CalendarView() {
    const { records, reminders } = useScopedData();

    return (
        <div className="crm-tab-panel" id="crmPanelCalendar">
            <CalendarPanel records={records} reminders={reminders} />
        </div>
    );
}
