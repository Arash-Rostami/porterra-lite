function normDate(v) {
  if (v === null || v === undefined) return null;
  const m = String(v).match(/^(\d{2})\.(\d{2})\.(\d{2})$/);
  return m ? `${m[1]}.${m[2]}.20${m[3]}` : v;
}

const n = (v) => (v === undefined || v === null || v === '' ? null : v);

export function rowToLead(row) {
  return {
    id: row.id,
    converted: Boolean(row.converted),
    coordinator: row.coordinator,
    company: row.company,
    name: row.name,
    phone: row.phone,
    product: row.product,
    categoryId: row.category_id,
    source: row.source,
    date: row.date,
    price: row.price,
    result: row.result,
    priority: row.priority,
    notes: row.notes,
    deactivateReason: row.deactivate_reason,
    quotePrice: row.quote_price,
    quotePriceType: row.quote_price_type,
    quoteTerms: row.quote_terms,
    quotePriceDate: row.quote_price_date,
    quoteResult: row.quote_result,
    quoteResultDate: row.quote_result_date,
    quoteFailReason: row.quote_fail_reason,
    temperature: row.temperature,
  };
}

export function rowToProduct(row) {
  return {
    id: row.id,
    name: row.name,
    categoryId: row.category_id,
    unit: row.unit ?? null,
    hs: row.hs ?? null,
    isCustom: Boolean(row.is_custom),
    createdAt: Number(row.created_at),
  };
}

export function rowToCategory(row) {
  return {
    id: row.id,
    name: row.name,
    isCustom: Boolean(row.is_custom),
    createdAt: Number(row.created_at),
  };
}

export function rowToActivity(row) {
  return {
    id: row.id,
    companyKey: row.company_key,
    type: row.type,
    ts: Number(row.ts),
    author: row.author,
    text: row.text,
  };
}

export function rowToReminder(row) {
  return {
    id: row.id,
    custKey: row.cust_key,
    company: row.company,
    dueDate: row.due_date,
    dueTime: row.due_time,
    forAgent: row.for_agent,
    text: row.text,
    createdAt: row.created_at == null ? null : Number(row.created_at),
    done: Boolean(row.done),
    ref: row.ref ?? null,
  };
}

export function rowToNotification(row) {
  return {
    id: row.id,
    forAgent: row.for_agent,
    type: row.type,
    custKey: row.cust_key,
    company: row.company,
    text: row.text,
    createdAt: row.created_at == null ? null : Number(row.created_at),
    read: Boolean(row.is_read),
  };
}

export function rowsToCompanyMeta(rows) {
  const meta = {};
  for (const row of rows) {
    const key = row.company_key;
    if (!meta[key]) meta[key] = { comments: [], changeLog: [] };
    const item = { id: row.id, ts: Number(row.ts), text: row.text, author: row.author, type: row.type };
    if (row.type === 'comment') meta[key].comments.push(item);
    else meta[key].changeLog.push(item);
  }
  return meta;
}

export function leadToRow(c) {
  return {
    id: c.id,
    converted: c.converted ? 1 : 0,
    company: c.company,
    coordinator: n(c.coordinator),
    name: n(c.name),
    phone: n(c.phone),
    product: n(c.product),
    category_id: n(c.categoryId),
    source: n(c.source),
    date: normDate(n(c.date)),
    price: n(c.price),
    result: n(c.result),
    priority: n(c.priority),
    notes: n(c.notes),
    deactivate_reason: n(c.deactivateReason),
    quote_price: n(c.quotePrice),
    quote_price_type: n(c.quotePriceType),
    quote_terms: n(c.quoteTerms),
    quote_price_date: normDate(n(c.quotePriceDate)),
    quote_result: n(c.quoteResult),
    quote_result_date: normDate(n(c.quoteResultDate)),
    quote_fail_reason: n(c.quoteFailReason),
    temperature: n(c.temperature),
  };
}

export function productToRow(p) {
  return {
    id: p.id,
    name: p.name,
    category_id: n(p.categoryId),
    unit: n(p.unit),
    hs: n(p.hs),
    is_custom: p.isCustom ? 1 : 0,
    created_at: p.createdAt,
  };
}

export function categoryToRow(c) {
  return {
    id: c.id,
    name: c.name,
    is_custom: c.isCustom ? 1 : 0,
    created_at: c.createdAt,
  };
}

export function reminderToRow(r) {
  return {
    id: r.id,
    cust_key: n(r.custKey),
    company: n(r.company),
    due_date: n(r.dueDate),
    due_time: n(r.dueTime),
    for_agent: n(r.forAgent),
    text: n(r.text),
    created_at: r.createdAt == null ? null : r.createdAt,
    done: r.done ? 1 : 0,
    ref: n(r.ref),
  };
}

export function notificationToRow(notif) {
  return {
    id: notif.id,
    for_agent: notif.forAgent,
    type: notif.type,
    cust_key: n(notif.custKey),
    company: n(notif.company),
    text: n(notif.text),
    created_at: notif.createdAt == null ? null : notif.createdAt,
    is_read: notif.read ? 1 : 0,
  };
}

export function activityToRow(a) {
  return {
    id: a.id,
    company_key: a.companyKey,
    type: a.type,
    ts: a.ts,
    author: n(a.author),
    text: a.text,
  };
}

export function rowToUser(row) {
  return {
    id: row.id,
    username: row.username,
    email: row.email ?? null,
    displayName: row.display_name,
    agentCode: row.agent_code,
    department: row.department ?? null,
    role: row.role,
    access: row.access || 'crm',
    active: Boolean(row.active),
    lastLogin: row.last_login == null ? null : Number(row.last_login),
    createdAt: Number(row.created_at),
  };
}

export const LEAD_COLS = [
  'id', 'converted', 'company', 'coordinator', 'name', 'phone', 'product', 'category_id', 'source', 'date', 'price', 'result', 'priority', 'notes',
  'deactivate_reason', 'quote_price', 'quote_price_type', 'quote_terms', 'quote_price_date', 'quote_result', 'quote_result_date', 'quote_fail_reason', 'temperature',
];
export const REMINDER_COLS = ['id', 'cust_key', 'company', 'due_date', 'due_time', 'for_agent', 'text', 'created_at', 'done', 'ref'];
export const NOTIFICATION_COLS = ['id', 'for_agent', 'type', 'cust_key', 'company', 'text', 'created_at', 'is_read'];
export const ACTIVITY_COLS = ['id', 'company_key', 'type', 'ts', 'author', 'text'];
export const USER_COLS = ['id', 'username', 'email', 'display_name', 'agent_code', 'department', 'password_cipher', 'role', 'access', 'active', 'last_login', 'created_at'];
export const USER_SAFE_COLS = ['id', 'username', 'email', 'display_name', 'agent_code', 'department', 'role', 'access', 'active', 'last_login', 'created_at'];
export const PRODUCT_COLS = ['id', 'name', 'category_id', 'unit', 'hs', 'is_custom', 'created_at'];
export const CATEGORY_COLS = ['id', 'name', 'is_custom', 'created_at'];