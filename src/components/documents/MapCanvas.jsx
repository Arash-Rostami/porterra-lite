'use client';
import { useEffect, useRef, useState } from 'react';
import { usePalette, useTheme } from '../../lib/theme.js';
import { PORTS, arc, fitView, loadLand, merc, pick, project, quad, unmerc } from '../../lib/documents/ports.js';

const MIN_K = 2;
const MAX_K = 120;
const EMPTY_GEO = { ports: [], routes: [] };

function readColors(c) {
  const cs = getComputedStyle(c.closest('.crm-root') || document.documentElement);
  const v = (n) => cs.getPropertyValue(n).trim();
  return { ink: v('--ink'), muted: v('--muted'), accent: v('--accent'), surface: v('--surface'), good: v('--good'), info: v('--info'), warn: v('--warn'), rust: v('--rust'), font: cs.fontFamily };
}

function routeStyle(r, col) {
  if (r.items.every((i) => i.noBol)) return { color: col.muted, dash: [2, 5] };
  if (r.items.some((i) => i.state === 'transit')) return { color: col.info, dash: [], marker: true };
  if (r.items.some((i) => i.state === 'waiting')) return { color: col.warn, dash: [8, 6] };
  return { color: col.good, dash: [] };
}

function paint(c, st) {
  const { view, w, h, col, data } = st;
  const ctx = c.getContext('2d');
  ctx.setTransform(st.dpr, 0, 0, st.dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  if (!view || !col || !data) return;
  const { k } = view;
  const mc = merc(view.lat);
  if (st.land) {
    const r = Math.max(1.5, 0.6 * k);
    ctx.fillStyle = col.muted;
    ctx.globalAlpha = 0.22;
    const { x: lx, y: ly } = st.land;
    ctx.beginPath();
    for (let i = 0; i < lx.length; i++) {
      const x = w / 2 + (lx[i] - view.lon) * k;
      if (x < -r || x > w + r) continue;
      const y = h / 2 - (ly[i] - mc) * k;
      if (y < -r || y > h + r) continue;
      ctx.moveTo(x + r, y);
      ctx.arc(x, y, r, 0, Math.PI * 2);
    }
    ctx.fill();
    ctx.globalAlpha = 1;
  }
  const sel = data.selected;
  const geo = { ports: [], routes: [] };
  const at = {};
  for (const id of Object.keys(data.ports)) {
    at[id] = project(view, w, h, PORTS[id].lon, PORTS[id].lat);
    geo.ports.push({ id, p: at[id] });
  }
  const onRoute = (r) => !sel || (sel.type === 'route' ? sel.key === r.key : r.from === sel.key || r.to === sel.key);
  const onPort = (id) => !sel || (sel.type === 'port' ? sel.key === id : sel.key.split('>').includes(id));
  ctx.lineCap = 'round';
  for (const r of data.routes) {
    const a = at[r.from];
    const b = at[r.to];
    const c1 = arc(a, b);
    geo.routes.push({ key: r.key, a, c: c1, b });
    ctx.globalAlpha = onRoute(r) ? 1 : 0.25;
    const { color, dash, marker } = routeStyle(r, col);
    const width = 1.5 + Math.min(r.items.length, 6) * 0.4 + (sel?.key === r.key ? 1.5 : 0);
    ctx.beginPath();
    ctx.moveTo(a[0], a[1]);
    ctx.quadraticCurveTo(c1[0], c1[1], b[0], b[1]);
    if (r.items.some((i) => i.late || i.overdue)) {
      const base = ctx.globalAlpha;
      ctx.globalAlpha = base * 0.35;
      ctx.strokeStyle = col.rust;
      ctx.lineWidth = width + 4;
      ctx.stroke();
      ctx.globalAlpha = base;
    }
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = dash.length ? 'butt' : 'round';
    ctx.setLineDash(dash);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.lineCap = 'round';
    if (marker) {
      const t = quad(a, c1, b, 0.65);
      ctx.beginPath();
      ctx.arc(t[0], t[1], 5, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = col.surface;
      ctx.stroke();
    }
    const m = quad(a, c1, b, 0.5);
    const p0 = quad(a, c1, b, 0.47);
    const p1 = quad(a, c1, b, 0.53);
    const ang = Math.atan2(p1[1] - p0[1], p1[0] - p0[0]);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(m[0] + Math.cos(ang) * 6, m[1] + Math.sin(ang) * 6);
    ctx.lineTo(m[0] + Math.cos(ang + 2.5) * 6, m[1] + Math.sin(ang + 2.5) * 6);
    ctx.lineTo(m[0] + Math.cos(ang - 2.5) * 6, m[1] + Math.sin(ang - 2.5) * 6);
    ctx.closePath();
    ctx.fill();
  }
  ctx.font = `600 11px ${col.font}`;
  ctx.textAlign = 'center';
  ctx.lineJoin = 'round';
  const weight = (id) => data.ports[id].out.length + data.ports[id].inn.length;
  const isChosen = (id) => sel?.type === 'port' && sel.key === id;
  const placed = [];
  const free = (b) => placed.every((q) => b[0] + b[2] + 4 <= q[0] || q[0] + q[2] + 4 <= b[0] || b[1] + b[3] + 4 <= q[1] || q[1] + q[3] + 4 <= b[1]);
  const order = [...geo.ports].sort((x, y) => isChosen(y.id) - isChosen(x.id) || onPort(y.id) - onPort(x.id) || weight(y.id) - weight(x.id));
  for (const { id, p } of order) {
    const chosen = isChosen(id);
    ctx.globalAlpha = onPort(id) ? 1 : 0.35;
    ctx.beginPath();
    ctx.arc(p[0], p[1], chosen ? 7 : 5, 0, Math.PI * 2);
    ctx.fillStyle = chosen ? col.accent : col.surface;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = chosen ? col.surface : col.ink;
    ctx.stroke();
    const tw = ctx.measureText(PORTS[id].fa).width;
    const spots = [p[1] - 11, p[1] + 19];
    const y = spots.find((s) => free([p[0] - tw / 2, s - 11, tw, 13]));
    if (y === undefined) continue;
    placed.push([p[0] - tw / 2, y - 11, tw, 13]);
    ctx.lineWidth = 3;
    ctx.strokeStyle = col.surface;
    ctx.strokeText(PORTS[id].fa, p[0], y);
    ctx.fillStyle = col.ink;
    ctx.fillText(PORTS[id].fa, p[0], y);
  }
  ctx.globalAlpha = 1;
  st.geo = geo;
}

function schedule(c, st) {
  if (st.raf) return;
  st.raf = requestAnimationFrame(() => {
    st.raf = 0;
    paint(c, st);
  });
}

function fit(c, st) {
  st.needFit = false;
  st.view = fitView(st.ids, st.w, st.h);
  schedule(c, st);
}

function zoomAt(c, st, x, y, f) {
  const v = st.view;
  if (!v) return;
  const nk = Math.max(MIN_K, Math.min(MAX_K, v.k * f));
  const lon = v.lon + (x - st.w / 2) / v.k;
  const m = merc(v.lat) - (y - st.h / 2) / v.k;
  st.view = { lon: lon - (x - st.w / 2) / nk, lat: unmerc(m + (y - st.h / 2) / nk), k: nk };
  schedule(c, st);
}

export default function MapCanvas({ routes, ports, selected, onSelect, cmd }) {
  const { dark } = useTheme();
  const { palette } = usePalette();
  const wrap = useRef(null);
  const cv = useRef(null);
  const S = useRef({ view: null, w: 0, h: 0, dpr: 1, land: null, geo: EMPTY_GEO, raf: 0, needFit: true, ids: [], ptrs: new Map(), moved: false, pinch: 0, hoverKey: '' });
  const [hover, setHover] = useState(null);
  const [tip, setTip] = useState(false);
  const fitKey = Object.keys(ports).sort().join();

  useEffect(() => {
    const st = S.current;
    const c = cv.current;
    st.data = { routes, ports, selected };
    st.col = readColors(c);
    schedule(c, st);
  }, [routes, ports, selected, dark, palette]);

  useEffect(() => {
    const st = S.current;
    st.ids = fitKey ? fitKey.split(',') : [];
    st.needFit = true;
    if (st.w) fit(cv.current, st);
  }, [fitKey]);

  useEffect(() => {
    const st = S.current;
    const c = cv.current;
    const w = wrap.current;
    let live = true;
    loadLand().then((land) => {
      if (!live) return;
      st.land = land;
      schedule(c, st);
    }).catch(() => {});
    const ro = new ResizeObserver(() => {
      st.w = w.clientWidth;
      st.h = w.clientHeight;
      st.dpr = window.devicePixelRatio || 1;
      c.width = Math.round(st.w * st.dpr);
      c.height = Math.round(st.h * st.dpr);
      if (st.needFit || !st.view) fit(c, st);
      else schedule(c, st);
    });
    ro.observe(w);
    let timer = 0;
    const wheel = (e) => {
      if (!e.ctrlKey && !e.metaKey) {
        setTip(true);
        clearTimeout(timer);
        timer = setTimeout(() => setTip(false), 1200);
        return;
      }
      e.preventDefault();
      const [x, y] = local(e);
      zoomAt(c, st, x, y, Math.max(1 / 1.2, Math.min(1.2, Math.exp(-e.deltaY * (e.deltaMode === 0 ? 0.01 : 0.33)))));
    };
    c.addEventListener('wheel', wheel, { passive: false });
    return () => {
      live = false;
      clearTimeout(timer);
      ro.disconnect();
      c.removeEventListener('wheel', wheel);
      cancelAnimationFrame(st.raf);
      st.raf = 0;
    };
  }, []);

  useEffect(() => {
    if (!cmd) return;
    const st = S.current;
    const c = cv.current;
    if (cmd.k === 'fit') fit(c, st);
    else zoomAt(c, st, st.w / 2, st.h / 2, cmd.k === 'in' ? 1.4 : 1 / 1.4);
  }, [cmd]);

  const local = (e) => {
    const c = cv.current;
    const r = c.getBoundingClientRect();
    const kx = r.width ? c.clientWidth / r.width : 1;
    const ky = r.height ? c.clientHeight / r.height : 1;
    return [(e.clientX - r.left) * kx, (e.clientY - r.top) * ky];
  };

  function down(e) {
    const st = S.current;
    cv.current.setPointerCapture(e.pointerId);
    const [x, y] = local(e);
    if (!st.ptrs.size) st.moved = false;
    st.ptrs.set(e.pointerId, { x, y, x0: x, y0: y });
    if (st.ptrs.size === 2) {
      const [a, b] = [...st.ptrs.values()];
      st.pinch = Math.hypot(a.x - b.x, a.y - b.y);
      st.moved = true;
    }
    setHover(null);
    st.hoverKey = '';
  }

  function move(e) {
    const st = S.current;
    const c = cv.current;
    const [x, y] = local(e);
    const p = st.ptrs.get(e.pointerId);
    if (!p) {
      if (e.pointerType !== 'mouse') return;
      const hit = pick(st.geo, x, y);
      const key = hit ? `${hit.type}:${hit.key}` : '';
      if (key === st.hoverKey) return;
      st.hoverKey = key;
      if (!hit) return setHover(null);
      let at;
      let text;
      if (hit.type === 'port') {
        at = st.geo.ports.find((q) => q.id === hit.key).p;
        const d = st.data.ports[hit.key];
        text = `${PORTS[hit.key].fa} · ${(d.out.length + d.inn.length).toLocaleString('en-US')} مورد`;
      } else {
        const r = st.geo.routes.find((q) => q.key === hit.key);
        at = quad(r.a, r.c, r.b, 0.5);
        const [f, t] = hit.key.split('>');
        text = `${PORTS[f].fa} به ${PORTS[t].fa} · ${st.data.routes.find((q) => q.key === hit.key).items.length.toLocaleString('en-US')} مورد`;
      }
      return setHover({ x: Math.max(80, Math.min(st.w - 80, at[0])), y: at[1], text });
    }
    if (Math.hypot(x - p.x0, y - p.y0) > 5) st.moved = true;
    if (st.ptrs.size === 1) {
      const v = st.view;
      if (st.moved && v) {
        st.view = { lon: v.lon - (x - p.x) / v.k, lat: unmerc(merc(v.lat) + (y - p.y) / v.k), k: v.k };
        schedule(c, st);
      }
    } else if (st.ptrs.size === 2) {
      const o = [...st.ptrs.entries()].find(([id]) => id !== e.pointerId)[1];
      const d = Math.hypot(x - o.x, y - o.y);
      if (st.pinch) zoomAt(c, st, (x + o.x) / 2, (y + o.y) / 2, d / st.pinch);
      st.pinch = d;
    }
    p.x = x;
    p.y = y;
  }

  function up(e) {
    const st = S.current;
    const [x, y] = local(e);
    const was = st.ptrs.size === 1 && st.ptrs.has(e.pointerId) && !st.moved && e.type === 'pointerup';
    st.ptrs.delete(e.pointerId);
    st.pinch = 0;
    if (was) onSelect(pick(st.geo, x, y));
  }

  function leave() {
    S.current.hoverKey = '';
    setHover(null);
  }

  return (
    <div className="crm-map-wrap" ref={wrap}>
      <canvas ref={cv} className="crm-map-canvas" role="img" aria-label="نقشه مسیرهای حمل" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onLostPointerCapture={up} onPointerLeave={leave} />
      {tip && <div className="crm-map-pop" style={{ left: '50%', top: '50%' }}>برای بزرگ‌نمایی Ctrl را نگه دارید</div>}
      {hover && <div className="crm-map-pop" style={{ left: hover.x, top: hover.y }}>{hover.text}</div>}
    </div>
  );
}
