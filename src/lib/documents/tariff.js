import Utils from '../utils.js';

const VERSION = '2026-10-25';
let pending = null;

export function formatCode(code) {
  const c = String(code);
  if (c.length >= 8) return `${c.slice(0, 4)}.${c.slice(4, 6)}.${c.slice(6)}`;
  return c.length > 4 ? `${c.slice(0, 4)}.${c.slice(4)}` : c;
}

export function chainOf(db, r) {
  const out = [];
  let p = r[3];
  let guard = 0;
  while (p && db.nodes[p] && guard++ < 10) {
    const n = db.nodes[p];
    out.unshift([p, n[0], n[1]]);
    p = n[2];
  }
  return out;
}

export function hasInfo(db, r) {
  return !!(r[4] || db.regs[r[0]]);
}

function build(d) {
  const db = { ...d, byCode: new Map(d.rows.map((r) => [r[0], r])) };
  db.idx = d.rows.map((r) => ({
    own: Utils.normText(`${r[1]} ${r[2]}`),
    fq: Utils.normText((d.freq[r[0]] || []).map((x) => x[0]).join(' ')),
    path: Utils.normText(chainOf(db, r).map((n) => `${n[1]} ${n[2]}`).join(' ')),
  }));
  return db;
}

export function loadTariff() {
  pending ||= fetch(`/documents/hs.json?v=${VERSION}`)
    .then((res) => {
      if (!res.ok) throw new Error('tariff');
      return res.json();
    })
    .then(build)
    .catch((err) => {
      pending = null;
      throw err;
    });
  return pending;
}

export function findTariff(db, query, { onlyInfo, prio } = {}) {
  const nq = Utils.normText(query);
  const digits = nq.replace(/[\s.\-_]/g, '');
  let res = [];
  if (/^\d{2,8}$/.test(digits)) {
    res = db.rows.filter((r) => r[0].startsWith(digits)).map((r) => ({ r, s: 0 }));
  } else if (nq) {
    const toks = nq.replace(/[؟?!.,،:؛()]/g, ' ').split(/\s+/).filter((t) => t.length >= 2);
    db.rows.forEach((r, i) => {
      const x = db.idx[i];
      let sc = 0;
      let ok = true;
      let hits = 0;
      for (const t of toks) {
        let s = 0;
        const tt = t.length > 3 && t.endsWith('s') && !/[؀-ۿ]/.test(t) ? t.slice(0, -1) : t;
        if (x.own.includes(tt)) s = 6 + (x.own.split(' ').includes(tt) ? 2 : 0);
        else if (x.fq.includes(tt)) s = 4;
        if (x.path.includes(tt)) s += s ? 3 : 2;
        if (!s) {
          ok = false;
          continue;
        }
        sc += s * Math.min(t.length, 8);
        hits++;
      }
      if (toks.length && (ok || (hits > 0 && hits >= Math.ceil(toks.length / 2)))) res.push({ r, s: sc + (ok ? 100 : 0) });
    });
    res.sort((a, b) => b.s - a.s || Number(hasInfo(db, b.r)) - Number(hasInfo(db, a.r)) || a.r[0].localeCompare(b.r[0]));
  } else if (prio) {
    res = db.rows.map((r) => ({ r, s: 0 }));
  }
  if (onlyInfo) res = res.filter((x) => hasInfo(db, x.r));
  if (prio) res = res.filter((x) => x.r[11] === prio);
  return res.map((x) => x.r);
}
