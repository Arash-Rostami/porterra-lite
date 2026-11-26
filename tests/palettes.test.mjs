import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const css = readFileSync(root + 'src/app/globals.css', 'utf8');
const { PALETTES, DEFAULT_PALETTE, BASE_PALETTE, isPalette } = await import(pathToFileURL(root + 'src/lib/palettes.js').href);

const LIGHT = ['--custom-first', '--custom-second', '--custom-third', '--custom-fourth', '--custom-neutral', '--filament-dark', '--filament-dark-mid', '--google-fourth-light', '--google-fourth-dark', '--google-second-light'];
const DARK = ['--google-first-dark', '--google-second-dark', '--google-third-dark'];
const HEX = /^#[0-9A-F]{6}$/i;

const block = (selector) => {
  const start = css.indexOf(selector + ' {');
  if (start < 0) return null;
  return css.slice(start, css.indexOf('}', start));
};

describe('colour palettes', () => {
  test('the list is well formed and the default has no override block', () => {
    assert.ok(PALETTES.length >= 2);
    assert.equal(new Set(PALETTES.map((p) => p.key)).size, PALETTES.length);
    assert.ok(isPalette(DEFAULT_PALETTE));
    assert.equal(isPalette('nope'), false);
    for (const p of PALETTES) {
      assert.match(p.key, /^[a-z]+$/);
      assert.ok(p.label && /[؀-ۿ]/.test(p.label), `${p.key} needs a Persian label`);
      assert.match(p.dot, HEX);
      assert.match(p.dotDark, HEX);
    }
    assert.ok(isPalette(BASE_PALETTE));
    assert.equal(block(`html[data-theme="${BASE_PALETTE}"] .crm-root`), null);
  });

  test('every non-default palette overrides the full token set in light and dark', () => {
    for (const p of PALETTES.filter((x) => x.key !== BASE_PALETTE)) {
      const light = block(`html[data-theme="${p.key}"] .crm-root`);
      const dark = block(`html[data-theme="${p.key}"] .crm-root.-dark`);
      assert.ok(light, `${p.key}: light block missing`);
      assert.ok(dark, `${p.key}: dark block missing`);
      for (const token of LIGHT) assert.match(light, new RegExp(`${token}: #[0-9A-F]{6};`, 'i'), `${p.key} light ${token}`);
      for (const token of DARK) assert.match(dark, new RegExp(`${token}: #[0-9A-F]{6};`, 'i'), `${p.key} dark ${token}`);
    }
  });

  test('no stylesheet block exists for an unknown palette', () => {
    const keys = new Set(PALETTES.map((p) => p.key));
    for (const m of css.matchAll(/html\[data-theme="([a-z]+)"\] \.crm-root/g)) assert.ok(keys.has(m[1]), `unknown palette ${m[1]} in globals.css`);
  });

  test('translucent colour variants follow the base colours', () => {
    for (const name of ['second', 'third', 'fourth']) {
      assert.match(css, new RegExp(`--custom-${name}-mid: color-mix\\(in srgb, var\\(--custom-${name}\\) 70%, transparent\\);`));
      assert.match(css, new RegExp(`--custom-${name}-light: color-mix\\(in srgb, var\\(--custom-${name}\\) 40%, transparent\\);`));
    }
    assert.match(css, /--custom-neutral-light: color-mix\(in srgb, var\(--custom-neutral\) 40%, transparent\);/);
  });
});
