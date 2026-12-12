import { query, getPool } from '../src/lib/db.js';

const wanted = process.env.MYSQL_DATABASE || 'porterra-lite';
const squash = (s) => String(s).toLowerCase().replace(/\s+/g, '');

async function main() {
  const [{ db }] = await query('SELECT DATABASE() AS db');
  if (db !== wanted) throw new Error(`refusing to run: connected database differs from MYSQL_DATABASE (${wanted})`);
  const products = await query('SELECT id, name, hs FROM products ORDER BY name');
  const usage = new Map((await query('SELECT name, COUNT(*) AS n FROM proforma_items GROUP BY name')).map((r) => [r.name, Number(r.n)]));
  const used = (name) => usage.get(name) || 0;
  const count = { products: products.length, merge: 0, nohs: 0, dup: 0 };
  for (const p of products) {
    if (/ \/ | - /.test(p.name)) {
      count.merge++;
      console.log(`MERGE ${p.id} | ${p.name} | used=${used(p.name)}`);
    }
  }
  for (const p of products) {
    if (!p.hs || !String(p.hs).trim()) {
      count.nohs++;
      console.log(`NOHS ${p.id} | ${p.name}`);
    }
  }
  const groups = new Map();
  for (const p of products) groups.set(squash(p.name), [...(groups.get(squash(p.name)) || []), p]);
  for (const list of groups.values()) {
    if (list.length < 2) continue;
    count.dup++;
    console.log(`DUP ${list.map((p) => `${p.id}:${p.name}(used=${used(p.name)})`).join(' | ')}`);
  }
  console.log(`SUMMARY ${Object.entries(count).map(([k, v]) => `${k}=${v}`).join(' ')}`);
}

main()
  .catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  })
  .finally(() => getPool().end());
