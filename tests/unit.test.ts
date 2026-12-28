import test from 'node:test';
import assert from 'node:assert/strict';
import { defaults, keyFor } from '../src/shared';

test('cache is scoped to provider, language and local model', () => {
  const k = (language: string, s = defaults) => keyFor('aaaaaaaaaaa', language, s);
  assert.notEqual(k('en'), k('ja'));
  assert.notEqual(k('en'), k('en', { ...defaults, provider: 'claude' }));
  assert.notEqual(
    k('en', { ...defaults, provider: 'ollama', model: 'a' }),
    k('en', { ...defaults, provider: 'ollama', model: 'b' }),
  );
});
