import { NextResponse } from 'next/server';
import { handle, queryOf } from '@/lib/apiHandler.js';
import { requireUser } from '@/lib/auth.js';
import { parseOrThrow, ConsigneeCreate, ConsigneeListQuery } from '@/lib/models.js';
import { listConsignees, createConsignee, getConsigneeById } from '@/lib/documents/queries.js';

export const GET = handle(async (req) => {
  await requireUser('documents');
  return NextResponse.json(await listConsignees(parseOrThrow(ConsigneeListQuery, queryOf(req))));
});

export const POST = handle(async (req) => {
  await requireUser('documents');
  const body = await req.json();
  const consignee = parseOrThrow(ConsigneeCreate, body.consignee);
  await createConsignee({ ...consignee, createdAt: Date.now() });
  return NextResponse.json({ consignee: await getConsigneeById(consignee.id) });
});
