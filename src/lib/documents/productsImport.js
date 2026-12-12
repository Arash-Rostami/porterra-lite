import Utils from '../utils.js';

const COLUMNS = {
  hs: /(^|\s)h ?s(\s|$)|hs ?code|تعرفه/,
  name: /name|product|item|goods|grade|نام|محصول|کالا|گرید/,
  unit: /unit|واحد/,
  manufacturer: /manufactur|producer|maker|brand|تولید|سازنده/,
  origin: /origin|country|مبدا|مبدأ|کشور/,
};

const MAX_HEADER_ROWS = 20;

const label = (v) => Utils.normText(String(v ?? '')).replace(/[._\-/]+/g, ' ').replace(/\s+/g, ' ').trim();

export function detectColumns(grid) {
  for (let r = 0; r < Math.min(grid.length, MAX_HEADER_ROWS); r++) {
    const used = new Set();
    const cols = {};
    const heads = (grid[r] || []).map(label);
    for (const key of ['hs', 'name', 'unit', 'manufacturer', 'origin']) {
      const at = heads.findIndex((h, i) => h && !used.has(i) && COLUMNS[key].test(h));
      if (at >= 0) {
        cols[key] = at;
        used.add(at);
      }
    }
    if (cols.name !== undefined) return { row: r, cols };
  }
  return null;
}

const text = (v, max) => {
  const s = String(v ?? '').replace(/\s+/g, ' ').trim();
  return s.length > max ? '' : s;
};

const fractionalHs = (v) => {
  const s = String(v ?? '').trim();
  return /^\d+(\.\d+)?e[+-]?\d+$/i.test(s) || (/^\d+\.\d+$/.test(s) && s.length % 2 === 0);
};

export function productsFromGrid(grid) {
  const found = detectColumns(grid);
  if (!found) return null;
  const { row, cols } = found;
  const byName = new Map();
  const warnings = [];
  let skipped = 0;
  for (const [i, line] of grid.slice(row + 1).entries()) {
    const name = text(line && line[cols.name], 150);
    if (!name) {
      skipped++;
      continue;
    }
    if (cols.hs !== undefined && fractionalHs(line[cols.hs])) warnings.push(`کد HS ردیف ${row + i + 2} اعشاری است؛ ستون HS را در اکسل به‌صورت متن (Text) درآورید`);
    const item = {
      name,
      hs: cols.hs === undefined ? '' : text(line[cols.hs], 40).replace(/[\s.\-]/g, '').slice(0, 16),
      unit: cols.unit === undefined ? '' : text(line[cols.unit], 10),
      manufacturer: cols.manufacturer === undefined ? '' : text(line[cols.manufacturer], 150),
      origin: cols.origin === undefined ? '' : text(line[cols.origin], 64),
    };
    const key = Utils.normSpace(name).toLowerCase();
    const prev = byName.get(key);
    if (!prev) byName.set(key, item);
    else {
      for (const f of Object.keys(item)) prev[f] = prev[f] || item[f];
      skipped++;
    }
  }
  return { products: [...byName.values()], skipped, ...(warnings.length ? { warnings } : {}) };
}

export async function parseProductsFile(file) {
  const XLSX = await import('xlsx');
  const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' });
  for (const sheet of wb.SheetNames) {
    const grid = XLSX.utils.sheet_to_json(wb.Sheets[sheet], { header: 1, defval: '', raw: false });
    const out = productsFromGrid(grid);
    if (out && out.products.length) return out;
  }
  return null;
}
