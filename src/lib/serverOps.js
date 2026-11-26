import { withTransaction, isConnError } from './db.js';
import {
  applyOp,
  loadAllFromDb,
  findUserByEmail,
  createUser,
  updateUserLastLogin,
  listAgentCodesByDepartment,
  listRemindersFor,
} from './queries.js';
import {mkdir, readdir, readFile, rename, unlink, writeFile} from 'fs/promises';
import path from 'path';
import { parseOrThrow, LeadCreate, LoginInput } from './models.js';
import { encryptString, decryptString } from './crypto.js';
import { rowToUser } from './mappers.js';
import { companyKey } from './companies.js';
import { isElevated } from './auth.js';
import Utils from './utils.js';

export async function resolveScope(user) {
    if (isElevated(user)) return { type: 'all' };
    if (user.role === 'manager') {
        if (!user.department) return { type: 'department', agentCodes: [] };
        try {
            const agentCodes = await listAgentCodesByDepartment(user.department);
            return { type: 'department', agentCodes };
        } catch {
            return { type: 'department', agentCodes: [] };
        }
    }
    return { type: 'own', agentCode: user.agentCode || null };
}

// Shared by every route that patches a `contacts` row (leads PATCH/DELETE, quotes PATCH) —
// a non-elevated user may only touch a lead whose coordinator is within their resolved scope.
export async function checkLeadScope(user, existingLead, nextCoordinator) {
    if (isElevated(user)) return;
    const scope = await resolveScope(user);
    const covers = (code) => (scope.type === 'own' ? scope.agentCode != null && code === scope.agentCode : scope.agentCodes.includes(code));
    if ((existingLead && !covers(existingLead.coordinator)) || (nextCoordinator !== undefined && !covers(nextCoordinator))) {
      throw Object.assign(new Error('VALIDATION: این سرنخ متعلق به کارشناس دیگری است'), { code: 'VALIDATION' });
    }
}

export async function checkReminderScope(user, reminder, requireOwner = false) {
    if (!reminder || isElevated(user)) return;
    if (!reminder.forAgent) {
      if (requireOwner) throw Object.assign(new Error('VALIDATION: کارشناس مربوط به یادآوری مشخص نیست'), { code: 'VALIDATION' });
      return;
    }
    const scope = Utils.hasAccess(user, 'crm') ? await resolveScope(user) : { type: 'own', agentCode: user.agentCode || null };
    const covers = scope.type === 'own' ? scope.agentCode != null && reminder.forAgent === scope.agentCode : scope.agentCodes.includes(reminder.forAgent);
    if (!covers) throw Object.assign(new Error('VALIDATION: این یادآوری متعلق به کارشناس دیگری است'), { code: 'VALIDATION' });
}

function scopeBootData(data, scope, user) {
    const mine = Utils.recipientKey(user);
    const docs = Utils.hasAccess(user, 'documents');
    const ownNotifications = (data.notifications || []).filter((n) => n.forAgent === mine && (docs || n.type !== 'proforma'));
    if (!scope || scope.type === 'all') return { ...data, notifications: ownNotifications };
    const matchAgent = scope.type === 'own'
        ? (code) => scope.agentCode != null && code === scope.agentCode
        : (code) => scope.agentCodes.includes(code);
    const owned = data.records.filter((r) => matchAgent(r.coordinator));
    const ownedCompanyKeys = new Set(owned.map((r) => companyKey(r.company)).filter(Boolean));
    const records = data.records.filter((r) => matchAgent(r.coordinator) || ownedCompanyKeys.has(companyKey(r.company)));
    const reminders = data.reminders.filter((rm) => matchAgent(rm.forAgent) || (rm.custKey && ownedCompanyKeys.has(rm.custKey)));
    const notifications = ownNotifications;
    const companyKeys = new Set(records.map((r) => companyKey(r.company)).filter(Boolean));
    const companyMeta = {};
    for (const key of Object.keys(data.companyMeta || {})) {
        if (companyKeys.has(key)) companyMeta[key] = data.companyMeta[key];
    }
    return { ...data, records, reminders, notifications, companyMeta };
}

const OFFLINE_DIR = path.join(process.cwd(), '.porterra');
const QUEUE_FILE = path.join(OFFLINE_DIR, 'queue.json');
const SNAPSHOT_FILE = path.join(OFFLINE_DIR, 'snapshot.json');

let queueChain = Promise.resolve();

async function ensureDir() {
    await mkdir(OFFLINE_DIR, {recursive: true});
    // Sweep stale temp files left by a crash mid-write.
    for (const name of await readdir(OFFLINE_DIR).catch(() => [])) {
        if (name.endsWith('.tmp')) await unlink(path.join(OFFLINE_DIR, name)).catch(() => {});
    }
}

async function writeJson(file, data) {
    await ensureDir();
    const tmp = `${file}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 6)}.tmp`;
    await writeFile(tmp, JSON.stringify(data));
    await rename(tmp, file);
}

async function readJson(file) {
    try {
        return JSON.parse(await readFile(file, 'utf8'));
    } catch {
        return null;
    }
}

function readQueue() {
    return readJson(QUEUE_FILE).then((q) => (Array.isArray(q) ? q : []));
}

function appendOp(op, payload) {
    queueChain = queueChain.catch(() => {}).then(async () => {
        const q = await readQueue();
        q.push({id: `${op}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, op, payload, ts: Date.now()});
        await writeJson(QUEUE_FILE, q);
        return q.length;
    });
    return queueChain;
}

function clearQueue() {
    return unlink(QUEUE_FILE).catch(() => {});
}

function getQueueCount() {
    return readQueue().then((q) => q.length);
}

function readSnapshot() {
    return readJson(SNAPSHOT_FILE);
}

function writeSnapshot(data) {
    return writeJson(SNAPSHOT_FILE, data);
}

export async function tryOp(op, payload) {
  try {
    await applyOp(op, payload);
    return { ok: true };
  } catch (err) {
    if (isConnError(err)) {
      const queueCount = await appendOp(op, payload);
      return { ok: false, queued: true, queueCount };
    }
    throw err;
  }
}

async function withDocReminders(data, user) {
  if (!data || !user.agentCode || !Utils.hasAccess(user, 'documents')) return data;
  try {
    const own = (await listRemindersFor(user.agentCode)).filter((r) => r.ref);
    return own.length ? { ...data, reminders: [...data.reminders, ...own] } : data;
  } catch {
    return data;
  }
}

export async function loadBootData(user) {
  const scope = await resolveScope(user);
  let data;
  try {
    data = await loadAllFromDb();
  } catch {
    const snap = await readSnapshot();
    const fallback = snap || { records: [], companyMeta: {}, reminders: [], notifications: [], products: [], agents: [], categories: [] };
    return { data: scopeBootData(fallback, scope, user), offline: true, queueCount: await getQueueCount() };
  }
  writeSnapshot(data).catch(() => {});
  return { data: await withDocReminders(scopeBootData(data, scope, user), user), offline: false, queueCount: await getQueueCount() };
}

export async function syncData(user) {
  const queue = await readQueue();
  try {
    let applied = 0;
    for (const entry of queue) {
      if (entry.op === 'markNotificationRead' && entry.payload.forAgent === undefined) continue;
      try {
        await withTransaction((conn) => applyOp(entry.op, entry.payload, conn));
        applied++;
      } catch (err) {
        if (isConnError(err)) throw err;
        console.error('dropping an unreplayable queued op:', entry.op, err && err.message);
      }
    }
    const data = await loadAllFromDb();
    await writeSnapshot(data);
    if (queue.length > 0) await clearQueue();
    const scope = await resolveScope(user);
    return { data: await withDocReminders(scopeBootData(data, scope, user), user), synced: applied, remaining: 0 };
  } catch (err) {
    return { error: 'sync-failed', message: err && err.message ? err.message : 'sync failed', remaining: await getQueueCount() };
  }
}

export async function importLeads(records) {
  const valid = records.map((r) => parseOrThrow(LeadCreate, r));
  try {
    await applyOp('importRecords', { records: valid });
    return { ok: true, count: valid.length };
  } catch (err) {
    if (isConnError(err)) {
      let queueCount = await getQueueCount();
      for (const r of valid) queueCount = await appendOp('createLead', { rec: r });
      return { ok: false, queued: true, queueCount };
    }
    throw err;
  }
}

export async function authenticateUser(email, password) {
  const input = parseOrThrow(LoginInput, { email, password });
  const row = await findUserByEmail(input.email);
  if (!row) return { error: 'invalid' };
  if (!row.active) return { error: 'inactive' };
  const raw = decryptString(row.password_cipher);
  if (raw === null || raw !== input.password) return { error: 'invalid' };
  const user = rowToUser(row);
  await updateUserLastLogin(user.id, Date.now());
  return { user };
}