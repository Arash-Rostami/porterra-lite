'use client';
import { useSyncExternalStore, useCallback } from 'react';
import { DEFAULT_PALETTE, PALETTE_STORAGE_KEY, isPalette } from './palettes.js';

const THEME_STORAGE_KEY = 'crm_theme_pref_v1';
const DEFAULT_DARK = true;

export function chartGridColor(dark) {
  return dark ? 'rgba(255,255,255,0.08)' : 'rgba(18,35,46,0.08)';
}
export function chartTextColor(dark) {
  return dark ? '#B9C7C2' : '#5C6B66';
}

let darkState = DEFAULT_DARK;
let hydrated = false;
const listeners = new Set();

function hydrate() {
  if (hydrated || typeof window === 'undefined') return;
  hydrated = true;
  try {
    const stored = localStorage.getItem(THEME_STORAGE_KEY);
    if (stored === 'light' || stored === 'dark') darkState = stored === 'dark';
  } catch {}
}

function subscribe(cb) {
  hydrate();
  listeners.add(cb);
  return () => { listeners.delete(cb); };
}
function getSnapshot() { return darkState; }
function getServerSnapshot() { return DEFAULT_DARK; }

function applyTheme(next) {
  darkState = next;
  try { localStorage.setItem(THEME_STORAGE_KEY, next ? 'dark' : 'light'); } catch {}
  listeners.forEach((l) => l());
}

export function useTheme() {
  const dark = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const toggleTheme = useCallback(() => applyTheme(!darkState), []);
  return { dark, toggleTheme };
}

let paletteState = DEFAULT_PALETTE;
let paletteHydrated = false;
const paletteListeners = new Set();

function showPalette(key) {
  paletteState = key;
  if (typeof document !== 'undefined') document.documentElement.dataset.theme = key;
  paletteListeners.forEach((l) => l());
}

function hydratePalette() {
  if (paletteHydrated || typeof window === 'undefined') return;
  paletteHydrated = true;
  try {
    const stored = localStorage.getItem(PALETTE_STORAGE_KEY);
    if (isPalette(stored)) paletteState = stored;
  } catch {}
  document.documentElement.dataset.theme = paletteState;
  window.addEventListener('storage', (e) => {
    if (e.key === PALETTE_STORAGE_KEY && isPalette(e.newValue) && e.newValue !== paletteState) showPalette(e.newValue);
  });
}

function subscribePalette(cb) {
  hydratePalette();
  paletteListeners.add(cb);
  return () => { paletteListeners.delete(cb); };
}
function getPaletteSnapshot() { return paletteState; }
function getServerPalette() { return DEFAULT_PALETTE; }

export function usePalette() {
  const palette = useSyncExternalStore(subscribePalette, getPaletteSnapshot, getServerPalette);
  const setPalette = useCallback((key) => {
    const safe = isPalette(key) ? key : DEFAULT_PALETTE;
    try { localStorage.setItem(PALETTE_STORAGE_KEY, safe); } catch {}
    showPalette(safe);
  }, []);
  return { palette, setPalette };
}