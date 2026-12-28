import test from 'node:test';
import assert from 'node:assert/strict';
import { record, totals, type Usage } from '../src/usage';

test('usage rolls over at local midnight, retains a week and preserves lifetime by provider', () => {
  const book: Usage = {};
  for (let day = 1; day <= 12; day++) {
    const date = new Date(2026, 2, day, 23, 59);
    record(book, 'codex', { input: 101, output: 12, cached: 100 }, date);
    record(book, 'codex', 'summary', date);
  }
  const next = new Date(2026, 2, 13, 0, 1);
  assert.equal(totals(book.codex, 'week', next).calls, 6);
  assert.equal(totals(book.codex, 'today', next).calls, 0);
  record(book, 'codex', null, next);
  record(book, 'ollama', { input: 2, output: 2, cached: 0 }, next);
  assert.equal(totals(book.codex, 'today', next).missing, 1);
  assert.equal(totals(book.ollama, 'all', next).input, 2);
  assert.equal(totals(book.codex, 'all', next).input, 1212);
  assert.equal(totals(book.codex, 'all', next).summaries, 12);
  assert.equal(Object.keys(book.codex!.days).length, 7);
  assert.equal(totals(book.codex, 'week', new Date(2026, 4, 1)).input, 0);
});
