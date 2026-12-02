export async function req(method, url, body) {
  const opt = { method, credentials: 'same-origin', headers: {} };
  if (body instanceof FormData) {
    opt.body = body;
  } else if (body !== undefined) {
    opt.headers['Content-Type'] = 'application/json';
    opt.body = JSON.stringify(body);
  }
  const res = await fetch(url, opt);
  const text = await res.text();
  let data = null;
  if (text) {
    try { data = JSON.parse(text); } catch { data = null; }
  }
  if (res.status === 401) throw new Error('UNAUTHORIZED');
  if (res.status === 403) throw new Error('FORBIDDEN');
  if (!res.ok) throw new Error((data && data.error) || `HTTP ${res.status}`);
  return data;
}

const enc = encodeURIComponent;

export async function loadAllData(scope) {
  try {
    return await req('GET', scope ? `/api/data?scope=${scope}` : '/api/data');
  } catch (e) {
    if (e.message === 'UNAUTHORIZED') return { data: null, currentUser: null, unauthorized: true };
    throw e;
  }
}

export const login =(email, password) => req('POST', '/api/auth/login', { email, password });
export const logout = () => req('POST', '/api/auth/logout');

export const createLead = (rec) => req('POST', '/api/leads', { rec });
export const updateLead = (id, patch) => req('PATCH', `/api/leads/${enc(id)}`, { patch });
export const deleteLead = (payload) =>
  req('DELETE', `/api/leads/${enc(payload.id)}`, payload.changeLogEntry ? { changeLogEntry: payload.changeLogEntry } : undefined);
export const findLeadByCompany = (company) => req('GET', `/api/leads/by-company?company=${enc(company)}`);

export const addChangeLog = (p) => req('POST', '/api/activity', { ...p, type: 'change' });
export const addComment = (p) => req('POST', '/api/activity', { ...p, type: 'comment' });
export const getNotifications = (withReminders) => req('GET', withReminders ? '/api/notifications?reminders=1' : '/api/notifications');
export const getMessages =(since, channel) => req('GET', `/api/messages?since=${since}${channel === 'documents' ? '&channel=documents' : ''}`);
export const sendMessage = (text, ref, channel) => req('POST', '/api/messages', { text, ...(ref && { ref }), ...(channel && { channel }) });
export const updateActivity = (id, patch) => req('PATCH', `/api/activity/${enc(id)}`, { patch });
export const deleteActivity = (id) => req('DELETE', `/api/activity/${enc(id)}`);

export const addReminder = (r) => req('POST', '/api/reminders', r);
export const markReminderDone = (id) => req('POST', `/api/reminders/${enc(id)}/done`);
export const updateReminder = (id, patch) => req('PATCH', `/api/reminders/${enc(id)}`, { patch });
export const deleteReminder = (id) => req('DELETE', `/api/reminders/${enc(id)}`);
export const renameCompany = (company, rename, entry) => req('PATCH', '/api/companies', { company, rename, entry });
export const deleteCompany = (company) => req('DELETE', '/api/companies', { company });
export const markNotificationRead = (id) => req('POST', `/api/notifications/${enc(id)}/read`);
export const markAllNotificationsRead = (scope) => req('POST', `/api/notifications/all/read${scope ? `?scope=${scope}` : ''}`);

export const createProduct = (product) => req('POST', '/api/products', { product });
export const updateProductAction = (id, patch) => req('PATCH', `/api/products/${enc(id)}`, { patch });
export const deleteProductAction = (id) => req('DELETE', `/api/products/${enc(id)}`);
export const createCategory = (category) => req('POST', '/api/categories', { category });
export const updateCategoryAction = (id, patch) => req('PATCH', `/api/categories/${enc(id)}`, { patch });
export const deleteCategoryAction = (id) => req('DELETE', `/api/categories/${enc(id)}`);
export const announceQuotePrice = (id, price, priceType, terms) => req('PATCH', `/api/quotes/${enc(id)}`, { action: 'announce-price', price, priceType, terms });
export const resolveQuote = (id, result, failReason) => req('PATCH', `/api/quotes/${enc(id)}`, { action: 'resolve', result, failReason });

export const importRecords = (records) => req('POST', '/api/leads/import', { records });
export const syncNow = () => req('POST', '/api/sync');

export const listDepartmentsAction = () => req('GET', '/api/departments');

export const listUsersAction = () => req('GET', '/api/users');
export const listUsersWithPasswords = () => req('GET', '/api/users?raw=1');
export const createUserAction = (input) => req('POST', '/api/users', input);
export const updateUserAction = (id, patch) => req('PATCH', `/api/users/${enc(id)}`, { patch });
export const setUserActiveAction = (id, active) => req('PATCH', `/api/users/${enc(id)}/active`, { active });
export const deleteUserAction = (id) => req('DELETE', `/api/users/${enc(id)}`);