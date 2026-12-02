import test from 'node:test';
import assert from 'node:assert/strict';

const { csvSafe } = await import('../src/lib/excel.js');

test('csvSafe prefixes formula starters on text cells', () => {
  const out = csvSafe([['=SUM(A1)', '+1', '-x', '@cmd']]);
  assert.deepEqual(out, [["'=SUM(A1)", "'+1", "'-x", "'@cmd"]]);
});

test('csvSafe handles leading whitespace and control characters', () => {
  const out = csvSafe([[' =1', '\t+1', '\n-a', '\u0001@b']]);
  assert.deepEqual(out, [["' =1", "'\t+1", "'\n-a", "'\u0001@b"]]);
});

test('csvSafe leaves numbers, booleans, nullish and normal text untouched', () => {
  const row = [-5, 3.2, 0, true, false, null, undefined, '', 'سلام', 'abc', 'a=b', 'نام - خانوادگی'];
  assert.deepEqual(csvSafe([row]), [row]);
});

test('csvSafe does not mutate its input', () => {
  const rows = [['=1', 'ok'], ['-2', 3]];
  const copy = structuredClone(rows);
  const out = csvSafe(rows);
  assert.deepEqual(rows, copy);
  assert.notEqual(out, rows);
  assert.notEqual(out[0], rows[0]);
});

test('csvSafe on empty input', () => {
  assert.deepEqual(csvSafe([]), []);
  assert.deepEqual(csvSafe([[]]), [[]]);
});
