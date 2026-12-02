import Utils from '../utils.js';

export const PORTS = {
  ningbo: { fa: 'نینگبو / ژوشان', en: 'Ningbo', lat: 29.87, lon: 121.9 },
  shanghai: { fa: 'شانگهای', en: 'Shanghai', lat: 31.23, lon: 121.5 },
  qingdao: { fa: 'چینگدائو', en: 'Qingdao', lat: 36.07, lon: 120.32 },
  dalian: { fa: 'دالیان', en: 'Dalian', lat: 38.92, lon: 121.65 },
  ulsan: { fa: 'اولسان (کره)', en: 'Ulsan', lat: 35.5, lon: 129.38 },
  yeosu: { fa: 'یئوسو (کره)', en: 'Yeosu', lat: 34.74, lon: 127.74 },
  kaohsiung: { fa: 'کائوسیونگ', en: 'Kaohsiung', lat: 22.6, lon: 120.28 },
  yokohama: { fa: 'یوکوهاما', en: 'Yokohama', lat: 35.44, lon: 139.64 },
  jebelali: { fa: 'جبل‌علی', en: 'Jebel Ali', lat: 25.01, lon: 55.06 },
  bandarabbas: { fa: 'بندرعباس', en: 'Bandar Abbas', lat: 27.18, lon: 56.27 },
  anzali: { fa: 'بندر انزلی', en: 'Bandar Anzali', lat: 37.47, lon: 49.46 },
  tehran: { fa: 'تهران', en: 'Tehran', lat: 35.69, lon: 51.39 },
};

export const SUPPLIER_PORTS = {
  WANKAI: 'ningbo', LOTTE: 'ulsan', CHAMBROAD: 'qingdao', TAISHAN: 'qingdao', TIASHAN: 'qingdao', ZPC: 'ningbo',
  JUHESHAN: 'shanghai', LG: 'yeosu', WANHUA: 'qingdao', HUAWEI: 'jebelali', SANFON: 'shanghai', HENGYI: 'ningbo',
  FORMOSA: 'kaohsiung', SUMITOMO: 'yokohama', 'JILIN PETROCHEMICAL': 'dalian', PATHWEL: 'shanghai', SUNDOW: 'qingdao',
  SATELLITE: 'shanghai', LOMON: 'shanghai',
};

export const STATE_BADGES = { waiting: '-none', transit: '-progress', arrived: '-success' };

export const FILTERS = [
  { key: 'all', label: 'همه' },
  { key: 'waiting', label: 'در انتظار بارگیری' },
  { key: 'transit', label: 'در حال حمل' },
  { key: 'arrived', label: 'رسیده به مقصد' },
];

const DEFAULT_FIT = ['shanghai', 'ulsan', 'anzali', 'bandarabbas'];
const CLEARED = 'ترخیص شده';
const NO_BOL = 'بدون بارنامه';

export function portOfSupplier(sup) {
  const s = String(sup || '').toUpperCase().trim();
  if (!s) return '';
  if (SUPPLIER_PORTS[s]) return SUPPLIER_PORTS[s];
  const k = Object.keys(SUPPLIER_PORTS).find((x) => s.includes(x));
  return k ? SUPPLIER_PORTS[k] : '';
}

export function portOfPlace(place) {
  const s = String(place || '').toLowerCase();
  if (s.includes('anzali')) return 'anzali';
  if (s.includes('abbas')) return 'bandarabbas';
  if (s.includes('tehran')) return 'tehran';
  if (s.includes('jebel')) return 'jebelali';
  return '';
}

export function buildItems(rows, today) {
  const items = [];
  for (const r of rows) {
    const from = portOfSupplier(r.supplier);
    if (!from || r.bolStatus === CLEARED) continue;
    const to = portOfPlace(r.destination) || 'bandarabbas';
    const eta = String(r.arrival || '').slice(0, 10);
    const ship = String(r.shipped || '').slice(0, 10);
    const state = r.bolId ? (r.bolStatus === 'در حال حمل' ? 'transit' : r.bolStatus === 'رسیده به مقصد' ? 'arrived' : 'waiting') : 'waiting';
    items.push({
      key: `${r.proformaId}#${r.bolId || '-'}`,
      row: r,
      state,
      from,
      to,
      eta,
      ship,
      late: state !== 'arrived' && !!eta && eta < today,
      overdue: Number(r.usdOverdue) > 0.01,
      noBol: !r.bolId,
      label: r.bolId ? r.bolStatus || 'در انتظار بارگیری' : NO_BOL,
    });
  }
  return items;
}

export const unmappedCount = (rows) => new Set(rows.filter((r) => r.bolStatus !== CLEARED && !portOfSupplier(r.supplier)).map((r) => r.proformaId)).size;

export function visibleItems(items, filter, q) {
  const nq = Utils.normText(q);
  return items.filter((it) => {
    if (filter === 'late' ? !it.late : filter === 'unpaid' ? !it.overdue : filter === 'nobol' ? !it.noBol : filter !== 'all' && it.state !== filter) return false;
    if (!nq) return true;
    const r = it.row;
    return Utils.normText(`${r.number} ${r.buyer} ${r.goods} ${r.supplier} ${r.bolNumber || ''}`).includes(nq);
  });
}

export function routesOf(items) {
  const byKey = new Map();
  const ports = {};
  for (const it of items) {
    const k = `${it.from}>${it.to}`;
    if (!byKey.has(k)) byKey.set(k, { key: k, from: it.from, to: it.to, items: [] });
    byKey.get(k).items.push(it);
    ports[it.from] ||= { id: it.from, out: [], inn: [] };
    ports[it.to] ||= { id: it.to, out: [], inn: [] };
    ports[it.from].out.push(it);
    ports[it.to].inn.push(it);
  }
  return { routes: [...byKey.values()], ports };
}

export function needCards(items) {
  const count = (f) => items.filter(f).length;
  return [
    { key: 'late', label: 'دیرکرد ورود', value: count((i) => i.late), sub: 'موعد رسیدن گذشته', target: 'late' },
    { key: 'unpaid', label: 'معوق مالی', value: count((i) => i.overdue), sub: 'پرداخت سررسیدشده', target: 'unpaid' },
    { key: 'nobol', label: 'بدون بارنامه', value: count((i) => i.noBol), sub: 'بارنامه ثبت نشده', target: 'nobol' },
    { key: 'arrived', label: 'رسیده، منتظر ترخیص', value: count((i) => i.state === 'arrived'), sub: 'ترخیص نشده', target: 'arrived' },
  ];
}

export function merc(lat) {
  const r = (Math.max(-80, Math.min(80, lat)) * Math.PI) / 180;
  return (Math.log(Math.tan(Math.PI / 4 + r / 2)) * 180) / Math.PI;
}

export const unmerc = (m) => Math.max(-80, Math.min(80, (Math.atan(Math.sinh((m * Math.PI) / 180)) * 180) / Math.PI));

export function project(view, w, h, lon, lat) {
  return [w / 2 + (lon - view.lon) * view.k, h / 2 - (merc(lat) - merc(view.lat)) * view.k];
}

export function arc(a, b) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const d = Math.hypot(dx, dy) || 1;
  const off = Math.min(d * 0.22, 160);
  const sgn = dx / d < 0 ? 1 : -1;
  return [(a[0] + b[0]) / 2 + (-dy / d) * off * sgn, (a[1] + b[1]) / 2 + (dx / d) * off * sgn];
}

export function quad(a, c, b, t) {
  const u = 1 - t;
  return [u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], u * u * a[1] + 2 * u * t * c[1] + t * t * b[1]];
}

export function fitView(ids, w, h) {
  const pts = (ids.length ? ids : DEFAULT_FIT).map((id) => PORTS[id]);
  let lo = 999;
  let hi = -999;
  let la = 999;
  let lb = -999;
  for (const p of pts) {
    const m = merc(p.lat);
    lo = Math.min(lo, p.lon);
    hi = Math.max(hi, p.lon);
    la = Math.min(la, m);
    lb = Math.max(lb, m);
  }
  const padX = Math.max(6, (hi - lo) * 0.1);
  const padY = Math.max(4, (lb - la) * 0.25);
  const k = Math.max(2, Math.min(40, Math.min(Math.max(200, w - 40) / (hi - lo + 2 * padX), Math.max(200, h - 60) / (lb - la + 2 * padY))));
  return { lon: (lo + hi) / 2, lat: unmerc((la + lb) / 2), k };
}

export function pick(geo, x, y) {
  let best = null;
  let bd = 20;
  for (const p of geo.ports) {
    const d = Math.hypot(p.p[0] - x, p.p[1] - y);
    if (d < bd) {
      bd = d;
      best = { type: 'port', key: p.id };
    }
  }
  if (best) return best;
  bd = 16;
  for (const r of geo.routes) {
    let d = 1e9;
    for (let i = 0; i <= 24; i++) {
      const q = quad(r.a, r.c, r.b, i / 24);
      d = Math.min(d, Math.hypot(q[0] - x, q[1] - y));
    }
    if (d < bd) {
      bd = d;
      best = { type: 'route', key: r.key };
    }
  }
  return best;
}

let pending = null;

export function loadLand() {
  pending ||= fetch('/documents/land.json?v=1')
    .then((res) => {
      if (!res.ok) throw new Error('land');
      return res.json();
    })
    .then((a) => {
      const xs = [];
      const ys = [];
      for (let i = 0; i < a.length; i += 2) {
        if (Math.abs(a[i + 1]) > 800) continue;
        xs.push(a[i] / 10);
        ys.push(merc(a[i + 1] / 10));
      }
      return { x: Float32Array.from(xs), y: Float32Array.from(ys) };
    })
    .catch((err) => {
      pending = null;
      throw err;
    });
  return pending;
}
