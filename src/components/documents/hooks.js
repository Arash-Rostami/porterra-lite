'use client';
import { useEffect, useMemo, useState } from 'react';
import { toast } from '../ui/Toast.jsx';
import Utils from '../../lib/utils.js';
import { cleanErr } from '../../lib/documents/format.js';
import { listConsigneesAction, listProformasAction, listProductsAction, loadDocSettings } from '../../lib/documents/api.js';

export const findProformas = async (q) => (await listProformasAction({ q, size: 8 })).proformas;

export const labelOf = (p) => [p.number, p.buyer].filter(Boolean).join(' — ');

export const findConsignees = async (q) => (await listConsigneesAction({ q, size: 8 })).consignees;

export const findProducts = async (q) => (await listProductsAction({ q, active: '1', size: 8 })).products;

export function useSearchHits(fetcher, text, enabled) {
  const [hits, setHits] = useState([]);
  const q = text.trim();
  useEffect(() => {
    if (!enabled || !q) return;
    let live = true;
    const timer = setTimeout(async () => {
      try {
        const list = await fetcher(q);
        if (live) setHits(list);
      } catch {
        if (live) setHits([]);
      }
    }, 250);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [fetcher, q, enabled]);
  return enabled && q ? hits : [];
}

export function useProformaPicker() {
  const [text, setText] = useState('');
  const [picked, setPicked] = useState(null);
  const hits = useSearchHits(findProformas, text, true);
  const records = useMemo(() => hits.map((p) => ({ company: labelOf(p) })), [hits]);
  const onChange = (v) => {
    setText(v);
    const hit = hits.find((p) => Utils.normSpace(labelOf(p)) === Utils.normSpace(v));
    if (hit) setPicked({ label: v, id: hit.id });
  };
  const idFor = (label) => (picked && picked.label === label ? picked.id : '');
  return { text, records, onChange, idFor, clear: () => setPicked(null) };
}

export function useDocSettings() {
  const [settings, setSettings] = useState(null);
  useEffect(() => {
    let live = true;
    loadDocSettings().then((s) => { if (live) setSettings(s); }).catch(() => {});
    return () => {
      live = false;
    };
  }, []);
  return settings;
}

export function useRemoteList(initial, fetcher, params) {
  const key = JSON.stringify(params);
  const [view, setView] = useState({ key, data: initial });
  const [failedKey, setFailedKey] = useState(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (key === view.key) return;
    let live = true;
    const timer = setTimeout(async () => {
      setFailedKey(null);
      try {
        const data = await fetcher(JSON.parse(key));
        if (live) {
          setFailedKey(null);
          setView({ key, data });
        }
      } catch (err) {
        if (live) {
          setFailedKey(key);
          toast(cleanErr(err, 'بارگذاری فهرست ناموفق بود'));
        }
      }
    }, 300);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [key, view.key, fetcher, attempt]);
  return {
    data: view.data,
    failed: failedKey === key && view.key !== key,
    stale: view.key !== key,
    retry: () => {
      setFailedKey(null);
      setAttempt((a) => a + 1);
    },
    refresh: () => setView((v) => ({ ...v, key: '' })),
  };
}
