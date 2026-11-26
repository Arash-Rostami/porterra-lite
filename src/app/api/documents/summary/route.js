import { NextResponse } from 'next/server';
import { handle, queryOf } from '@/lib/apiHandler.js';
import { requireUser } from '@/lib/auth.js';
import { parseOrThrow, SummaryQuery } from '@/lib/models.js';
import { getSummary } from '@/lib/documents/queries.js';

export const GET = handle(async (req) => {
  await requireUser('documents');
  const q = parseOrThrow(SummaryQuery, queryOf(req));
  return NextResponse.json(await getSummary(q));
});
