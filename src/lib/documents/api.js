import { req as rawReq } from '../apiClient.js';

const enc = encodeURIComponent;

async function req(...args) {
  try {
    return await rawReq(...args);
  } catch (err) {
    if (err && err.message === 'UNAUTHORIZED' && typeof window !== 'undefined') window.location.assign('/login?expired=1');
    throw err;
  }
}

export const listIssuersAction = () => req('GET', '/api/documents/issuers');
export const createIssuerAction = (issuer) => req('POST', '/api/documents/issuers', { issuer });
export const updateIssuerAction = (id, patch) => req('PATCH', `/api/documents/issuers/${enc(id)}`, { patch });
export const deleteIssuerAction = (id) => req('DELETE', `/api/documents/issuers/${enc(id)}`);

const qs = (params) => {
  const s = new URLSearchParams(Object.entries(params || {}).filter(([, v]) => v !== undefined && v !== null && v !== '')).toString();
  return s ? `?${s}` : '';
};
const base = (id) => `/api/documents/proformas/${enc(id)}`;

export const listProformasAction = (params) => req('GET', `/api/documents/proformas${qs(params)}`);
export const getProformaAction = (id, params) => req('GET', `${base(id)}${qs(params)}`);
export const createProformaAction = (proforma) => req('POST', '/api/documents/proformas', { proforma });
export const updateProformaAction = (id, patch) => req('PATCH', base(id), { patch });
export const deleteProformaAction = (id, reason) => req('DELETE', base(id), { reason });
export const decideProformaAction = (id, action, reason, expectedUpdatedAt) => req('POST', `${base(id)}/status`, { action, reason, expectedUpdatedAt });
export const addPaymentAction = (id, payment) => req('POST', `${base(id)}/payments`, { payment });
export const allocatePaymentAction = (id, paymentId, instalmentId) => req('PATCH', `${base(id)}/payments/${enc(paymentId)}`, { instalmentId: instalmentId || null });
export const deletePaymentAction = (id, paymentId, cancel = false) => req('DELETE', `${base(id)}/payments/${enc(paymentId)}${cancel ? '?cancel=1' : ''}`);
export const addBolAction = (id, bol) => req('POST', `${base(id)}/bols`, { bol });
export const updateBolAction = (id, bolId, change) => req('PATCH', `${base(id)}/bols/${enc(bolId)}`, change);
export const deleteBolAction = (id, bolId) => req('DELETE', `${base(id)}/bols/${enc(bolId)}`);

export const summaryAction = (params) => req('GET', `/api/documents/summary${qs(params)}`);

export const getSettingsAction = () => req('GET', '/api/documents/settings');
export const saveSettingsAction = (settings) => req('PUT', '/api/documents/settings', { settings }).then((res) => {
  settingsLoad = null;
  return res;
});

let settingsLoad = null;
export const loadDocSettings = () => {
  if (!settingsLoad) settingsLoad = getSettingsAction().then((res) => res.settings).catch((err) => {
    settingsLoad = null;
    throw err;
  });
  return settingsLoad;
};

export const listCommentsAction = (id) => req('GET', `${base(id)}/activity`);
export const addCommentAction = (id, comment) => req('POST', `${base(id)}/activity`, { comment });

export const listConsigneesAction = (params) => req('GET', `/api/documents/consignees${qs(params)}`);
export const createConsigneeAction = (consignee) => req('POST', '/api/documents/consignees', { consignee });
export const updateConsigneeAction = (id, patch) => req('PATCH', `/api/documents/consignees/${enc(id)}`, { patch });
export const deleteConsigneeAction = (id) => req('DELETE', `/api/documents/consignees/${enc(id)}`);

export const listProductsAction = (params) => req('GET', `/api/documents/products${qs(params)}`);
export const createProductAction = (product) => req('POST', '/api/documents/products', { product });
export const updateProductAction = (id, patch) => req('PATCH', `/api/documents/products/${enc(id)}`, { patch });
export const deleteProductAction = (id) => req('DELETE', `/api/documents/products/${enc(id)}`);
export const importProductsAction = (products) => req('POST', '/api/documents/products/import', { products });

export const uploadAttachment = (owner, ownerId, kind, file) => {
  const form = new FormData();
  form.append('owner', owner);
  form.append('ownerId', ownerId);
  form.append('kind', kind);
  form.append('file', file, file.name || 'file');
  return req('POST', '/api/documents/attachments', form);
};
export const deleteAttachmentAction = (id) => req('DELETE', `/api/documents/attachments/${enc(id)}`);
export const restoreAttachmentAction = (id) => req('PATCH', `/api/documents/attachments/${enc(id)}`, { restore: true });
export const saveCopyAction = (id, doc, bolId, blob, expectedUpdatedAt, docs) => {
  const form = new FormData();
  form.append('doc', doc);
  if (docs) form.append('docs', JSON.stringify(docs));
  if (bolId) form.append('bolId', bolId);
  if (expectedUpdatedAt !== undefined && expectedUpdatedAt !== null) form.append('expectedUpdatedAt', String(expectedUpdatedAt));
  form.append('file', blob, 'document.pdf');
  return req('POST', `${base(id)}/copies`, form).then((res) => res.copy);
};
export const listCopiesAction = (id) => req('GET', `${base(id)}/copies`);
export const listCopyViewsAction = (id, copyId) => req('GET', `${base(id)}/copies/${enc(copyId)}/views`);
export const copyUrl = (id, copyId, download = false) => `${base(id)}/copies/${enc(copyId)}${download ? '?download=1' : ''}`;
export const attachmentUrl = (id) => `/api/documents/attachments/${enc(id)}`;
