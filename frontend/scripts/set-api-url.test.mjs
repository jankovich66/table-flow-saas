import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseApiUrl } from './set-api-url.mjs';

test('prihvata https domen i uklanja kosu crtu', () => {
  assert.equal(parseApiUrl(' https://api.example.com/ '), 'https://api.example.com');
  assert.equal(parseApiUrl('http://localhost:3000'), 'http://localhost:3000');
});

test('odbija praznu, nebezbednu i pogrešnu adresu', () => {
  for (const value of [
    undefined,
    ' ',
    'api.example.com',
    'http://api.example.com',
    'https://api.example.com/api',
    "https://api.example.com/?a='",
  ]) {
    assert.throws(() => parseApiUrl(value), /API_URL/);
  }
});
