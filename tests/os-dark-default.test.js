// UI audit #9: the navigation preference store agrees with appearance-boot.js on a first visit.
import assert from 'node:assert/strict';
import test from 'node:test';
import { preferenceStore, systemTheme } from '../src/domain/app-navigation.js';

const memoryStorage = (initial = null) => { let value = initial; return { getItem: () => value, setItem: (_key, next) => { value = next; }, get value() { return value; } }; };

test('a first visit takes the device theme and saves it; a saved theme is kept', () => {
  const fresh = memoryStorage();
  assert.equal(preferenceStore(() => fresh, () => 'dark').read().theme, 'dark');
  assert.equal(JSON.parse(fresh.value).theme, 'dark', 'saved, so later visits match');
  const saved = memoryStorage(JSON.stringify({ version: 1, theme: 'light' }));
  assert.equal(preferenceStore(() => saved, () => 'dark').read().theme, 'light');
});

test('blocked storage still follows the device; no media query means light', () => {
  assert.equal(preferenceStore(() => { throw new Error('blocked'); }, () => 'dark').read().theme, 'dark');
  assert.equal(systemTheme(() => undefined), 'light');
  assert.equal(systemTheme(() => () => { throw new Error('x'); }), 'light');
  assert.equal(systemTheme(() => (q) => ({ matches: q === '(prefers-color-scheme: dark)' })), 'dark');
});
