import { redirect } from 'next/navigation';

export default function DocumentsMessagesPage() {
  redirect('/documents?tab=messages');
}
