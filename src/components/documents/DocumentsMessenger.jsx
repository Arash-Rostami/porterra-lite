'use client';
import { useMemo } from 'react';
import MessengerPanel from '../messages/MessengerPanel.jsx';
import { useProformaPicker } from './hooks.js';
import usePreviews from './EntityPreview.jsx';

export default function DocumentsMessenger({ experts }) {
  const picker = useProformaPicker();
  const people = useMemo(() => experts.map(({ name }) => ({ name })), [experts]);
  const subject = {
    placeholder: 'شماره پیش‌فاکتور یا نام خریدار (اختیاری)',
    records: picker.records,
    value: picker.text,
    refId: picker.idFor(picker.text),
    onChange: picker.onChange,
  };

  return <MessengerPanel channel="documents" people={people} subject={subject} usePreviews={usePreviews} />;
}
