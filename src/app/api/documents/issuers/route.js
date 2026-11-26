import { NextResponse } from 'next/server';
import { handle, queryOf } from '@/lib/apiHandler.js';
import { requireUser, requireElevated } from '@/lib/auth.js';
import { parseOrThrow, IssuerCreate, IssuerListQuery } from '@/lib/models.js';
import { pageIssuers, createIssuer, getIssuerById } from '@/lib/documents/queries.js';
import { refusal } from '@/lib/documents/rules.js';

export const GET = handle(async (req) => {
  await requireUser('documents');
  return NextResponse.json(await pageIssuers(parseOrThrow(IssuerListQuery, queryOf(req))));
});

export const POST = handle(async (req) => {
  await requireElevated();
  const body = await req.json();
  const issuer = parseOrThrow(IssuerCreate, body.issuer);
  try {
    await createIssuer({ ...issuer, createdAt: Date.now() });
  } catch (err) {
    if (err && err.code === 'ER_DUP_ENTRY') {
      const existing = await getIssuerById(issuer.id);
      if (existing && existing.name === issuer.name) return NextResponse.json({ issuer: existing });
      throw refusal('این صادرکننده قبلاً ثبت شده');
    }
    throw err;
  }
  return NextResponse.json({ issuer: await getIssuerById(issuer.id) });
});
