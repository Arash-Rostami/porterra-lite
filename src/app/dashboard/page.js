import DashboardTabs, { CRM_TABS } from '@/components/documents/DashboardTabs.jsx';
import DashboardGeneral from '@/components/dashboard/DashboardGeneral.jsx';
import SuggestionsView from '@/components/suggestions/SuggestionsView.jsx';
import MessagesView from '@/components/messages/MessagesView.jsx';
import CalendarView from '@/components/calendar/CalendarView.jsx';

const VIEWS = { suggestions: SuggestionsView, messages: MessagesView, calendar: CalendarView };

export default async function DashboardPage({ searchParams }) {
    const { tab } = await searchParams;
    const active = typeof tab === 'string' && Object.hasOwn(VIEWS, tab) ? tab : 'main';
    const View = VIEWS[active] || DashboardGeneral;
    return (
        <>
            <DashboardTabs tabs={CRM_TABS} active={active} />
            <View />
        </>
    );
}
