'use client';
import { useSyncExternalStore } from 'react';
import { OTHER_SOURCES_LABEL } from './filters.js';
export { WORKSPACES } from './workspaces.js';

const CALENDAR_KEY = 'crm_calendar_pref_v1';
function readCalendarPref() {
  if (typeof window === 'undefined') return 'gregorian';
  try { return localStorage.getItem(CALENDAR_KEY) === 'jalali' ? 'jalali' : 'gregorian'; } catch { return 'gregorian'; }
}

const FONT_SCALE_KEY = 'crm_font_scale_v1';
const FONT_SCALE_DEFAULT = 1.08; // slightly larger than the original 1.0 baseline
const FONT_SCALE_MIN = 0.85;
const FONT_SCALE_MAX = 1.3;
function readFontScalePref() {
  if (typeof window === 'undefined') return FONT_SCALE_DEFAULT;
  try {
    const v = parseFloat(localStorage.getItem(FONT_SCALE_KEY));
    return Number.isFinite(v) ? v : FONT_SCALE_DEFAULT;
  } catch { return FONT_SCALE_DEFAULT; }
}

const WORKSPACE_KEY = 'crm_workspace_v1';
export function readWorkspacePref(username) {
  if (typeof window === 'undefined' || !username) return null;
  try { return localStorage.getItem(`${WORKSPACE_KEY}:${username}`); } catch { return null; }
}
export function saveWorkspacePref(username, workspace) {
  if (typeof window === 'undefined' || !username) return;
  try { localStorage.setItem(`${WORKSPACE_KEY}:${username}`, workspace); } catch {}
}

export const DEFAULT_FILTERS = { q: '', coordinator: '', category: '', source: '', product: '', status: '', temp: '', dateFrom: '', dateTo: '' };

const URL_KEYS = { coordinator: 'agent', status: 'status', temp: 'temp', category: 'cat', source: 'source', product: 'product', dateFrom: 'from', dateTo: 'to', q: 'q' };
const SINGLE_KEYS = new Set(['q', 'dateFrom', 'dateTo']);

function mirrorFiltersToUrl(filters) {
  if (typeof window === 'undefined' || window.location.pathname !== '/leads') return;
  const params = new URLSearchParams();
  for (const [key, name] of Object.entries(URL_KEYS)) {
    const v = Array.isArray(filters[key]) ? filters[key].join(',') : filters[key];
    if (v) params.set(name, v);
  }
  const qs = params.toString();
  window.history.replaceState(null, '', window.location.pathname + (qs ? '?' + qs : ''));
}

let ui = {
  profileId: null,
  quickCallOnOpen: false,
  profileTab: 'form',
  agentProfile: null,
  addFormOpen: false,
  chartFilter: null,
  filters: { ...DEFAULT_FILTERS },
  calendar: 'gregorian',
  fontScale: FONT_SCALE_DEFAULT,
};
const SERVER_UI = { ...ui };
const listeners = new Set();
function emit() { for (const l of listeners) l(); }

let uiHydrated = false;
function hydrateUi() {
  if (uiHydrated || typeof window === 'undefined') return;
  uiHydrated = true;
  ui = { ...ui, calendar: readCalendarPref(), fontScale: readFontScalePref() };
}

export function useUiStore(selector) {
  return useSyncExternalStore(
    (cb) => { hydrateUi(); listeners.add(cb); return () => listeners.delete(cb); },
    () => selector(ui),
    () => selector(SERVER_UI),
  );
}

export function openProfile(id, quickCall = false, tab = 'form') { ui = { ...ui, profileId: id, quickCallOnOpen: quickCall, profileTab: tab }; emit(); }
export function closeProfile() { ui = { ...ui, profileId: null, quickCallOnOpen: false, profileTab: 'form' }; emit(); }
export function openAgentProfile(agent) { ui = { ...ui, agentProfile: agent }; emit(); }
export function closeAgentProfile() { ui = { ...ui, agentProfile: null }; emit(); }
export function setAddFormOpen(open) { ui = { ...ui, addFormOpen: open }; emit(); }
export function setFilters(filters) { ui = { ...ui, filters }; mirrorFiltersToUrl(filters); emit(); }
export function applyLeadFilter(partial) { ui = { ...ui, chartFilter: null }; setFilters({ ...DEFAULT_FILTERS, ...partial }); }
export function hydrateFiltersFromUrl() {
  if (typeof window === 'undefined' || !window.location.search) return;
  const params = new URLSearchParams(window.location.search);
  const next = { ...DEFAULT_FILTERS };
  for (const [key, name] of Object.entries(URL_KEYS)) {
    const v = params.get(name);
    if (v) next[key] = SINGLE_KEYS.has(key) ? v : v.split(',');
  }
  ui = { ...ui, chartFilter: null };
  setFilters(next);
}
export function setChartFilter(chartFilter) { ui = { ...ui, chartFilter }; emit(); }
export function clearChartFilter() { ui = { ...ui, chartFilter: null }; emit(); }
export function toggleCalendar() {
  const next = ui.calendar === 'jalali' ? 'gregorian' : 'jalali';
  try { localStorage.setItem(CALENDAR_KEY, next); } catch {}
  ui = { ...ui, calendar: next };
  emit();
}

function setFontScale(next) {
  const clamped = Math.min(FONT_SCALE_MAX, Math.max(FONT_SCALE_MIN, Math.round(next * 100) / 100));
  try { localStorage.setItem(FONT_SCALE_KEY, String(clamped)); } catch {}
  ui = { ...ui, fontScale: clamped };
  emit();
}
export function increaseFontScale() { setFontScale(ui.fontScale + 0.05); }
export function decreaseFontScale() { setFontScale(ui.fontScale - 0.05); }

// a chart drill-down owns exactly one filter dimension — each must clear the others or a stale filter silently ANDs with the new one and zeros the result set
export function applyCategoryFilter(category) {
  setChartFilter(null);
  setFilters({ ...ui.filters, coordinator: '', category, source: '', product: '', dateFrom: '', dateTo: '' });
}
export function applySourceFilter(source, top) {
  if (source === OTHER_SOURCES_LABEL) {
    const topSet = new Set(top.filter((t) => t[0] !== OTHER_SOURCES_LABEL).map((t) => t[0]));
    setChartFilter({ type: 'otherSource', label: `منبع سرنخ: ${OTHER_SOURCES_LABEL} (غیر از ${topSet.size} مورد پرتکرار)`, topSet });
    setFilters({ ...ui.filters, coordinator: '', category: '', source: '', product: '', dateFrom: '', dateTo: '' });
  } else {
    setChartFilter(null);
    setFilters({ ...ui.filters, coordinator: '', category: '', source, product: '', dateFrom: '', dateTo: '' });
  }
}
export function applyMonthFilter(dateFrom, dateTo, label) {
  setChartFilter({ type: 'month', dateFrom, dateTo, label: `ماه: ${label}` });
  setFilters({ ...ui.filters, coordinator: '', category: '', source: '', product: '', dateFrom: '', dateTo: '' });
}
export function applyDayFilter(date, agent, label) {
  setChartFilter({ type: 'day', date, agent, label });
  setFilters({ ...ui.filters, coordinator: '', category: '', source: '', product: '', dateFrom: '', dateTo: '' });
}
export function setCoordinatorFilter(coordinator) {
  setFilters({ ...ui.filters, coordinator });
}
