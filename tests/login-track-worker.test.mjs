import test from 'node:test';
import assert from 'node:assert/strict';

import worker from '../hosting/worker.js';

const url = (path) => `https://neon-dodge.test${path}`;
const req = (path, init = {}) => new Request(url(path), init);

const env = {
  CORS_ORIGINS: '*',
  DB: new Proxy(
    {},
    {
      get() {
        throw new Error('Retired daily bonus route must not touch the database');
      },
    },
  ),
  ASSETS: {
    async fetch() {
      return new Response('asset', { status: 200 });
    },
  },
};

const RETIRED = ['/api/daily-bonus', '/api/daily-bonus/claim', '/api/daily-bonus/status', '/api/daily/claim', '/api/daily/bonus'];

for (const path of RETIRED) {
  test(`retired daily bonus route refuses without paying: POST ${path}`, async () => {
    for (const method of ['POST', 'GET', 'PUT']) {
      const response = await worker.fetch(req(path, { method, headers: { 'content-type': 'application/json' }, body: method === 'GET' ? undefined : '{}' }), env);
      assert.equal(response.status, 410, `${method} ${path} must be gone`);
      const body = await response.json();
      assert.equal(body.ok, false);
      assert.equal(body.error, 'daily_bonus_retired');
      assert.match(body.message, /retired/i);
      assert.equal(body.sparks ?? 0, 0);
      assert.equal(body.reward ?? 0, 0);
    }
  });
}

test('retired daily bonus route accepts trailing slash and subpaths are still closed', async () => {
  const slash = await worker.fetch(req('/api/daily-bonus/claim/'), env);
  assert.equal(slash.status, 410);
  assert.equal((await slash.json()).error, 'daily_bonus_retired');

  const other = await worker.fetch(req('/api/daily-bonus/something'), env);
  assert.equal(other.status, 404);
  assert.equal((await other.json()).error, 'not_found');
});

test('the login track is client-only; worker never pays a daily login route', async () => {
  const response = await worker.fetch(req('/api/login-track/claim', { method: 'POST', body: '{}' }), env);
  assert.equal(response.status, 404);
  assert.equal((await response.json()).error, 'not_found');
});
