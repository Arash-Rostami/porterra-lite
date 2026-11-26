import { cache } from 'react';
import { cookies } from 'next/headers';
import { SESSION_COOKIE_NAME, createSessionToken, readSessionToken } from './crypto.js';
import { isConnError } from './db.js';
import { getUserById } from './queries.js';
import { rowToUser } from './mappers.js';
import Utils from './utils.js';

const loadActiveUser = cache(async (userId) => {
  const row = await getUserById(userId);
  if (!row || !row.active) return null;
  return rowToUser(row);
});

export async function getSessionUser() {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  const payload = readSessionToken(token);
  if (!payload) return null;
  try {
    return await loadActiveUser(payload.userId);
  } catch (err) {
    if (isConnError(err)) {
      return {
        id: payload.userId,
        username: payload.username,
        email: null,
        displayName: payload.displayName,
        agentCode: payload.agentCode ?? null,
        department: payload.department ?? null,
        role: payload.role,
        access: payload.access ?? 'crm',
      };
    }
    throw err;
  }
}

export async function requireUser(workspace = 'crm') {
  const user = await getSessionUser();
  if (!user) throw new Error('UNAUTHORIZED');
  if (!Utils.hasAccess(user, workspace)) throw Object.assign(new Error('VALIDATION: دسترسی شما به این میزکار فعال نیست'), { code: 'VALIDATION' });
  return user;
}

export async function requireAdmin() {
  const user = await requireUser();
  if (user.role !== 'admin') throw Object.assign(new Error('VALIDATION: این عملیات فقط برای مدیر مجاز است'), { code: 'VALIDATION' });
  return user;
}

export async function requireElevated() {
  const user = await requireUser();
  if (!isElevated(user)) throw Object.assign(new Error('VALIDATION: دسترسی شما برای این عملیات کافی نیست'), { code: 'VALIDATION' });
  return user;
}

export function isElevated(user) {
  return user?.role === 'admin' || user?.role === 'developer';
}

export async function createSession(user) {
  const { token, expiresAt } = createSessionToken(user);
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    expires: new Date(expiresAt),
  });
}

export async function deleteSession() {
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, '', { path: '/', maxAge: 0 });
}