import { redirect } from 'next/navigation';

export default function DocumentsCalendarPage() {
  redirect('/documents?tab=calendar');
}
