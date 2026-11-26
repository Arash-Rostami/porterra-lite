import { NextResponse } from 'next/server';
import { handle } from '@/lib/apiHandler.js';
import { requireUser } from '@/lib/auth.js';
import { parseOrThrow, DocSettings } from '@/lib/models.js';
import { getDocSettings, saveDocSettings } from '@/lib/documents/queries.js';

export const GET = handle(async () => {
  await requireUser('documents');
  return NextResponse.json({ settings: await getDocSettings() });
});

export const PUT = handle(async (req) => {
  const user = await requireUser('documents');
  const body = await req.json();
  return NextResponse.json({ settings: await saveDocSettings(user, parseOrThrow(DocSettings, body.settings)) });
});
