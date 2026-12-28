import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';

async function withServer(fn) {
  const { server, db } = createApp({ token: 't', webhookSecret: 'secret' });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = (path, body, key) => fetch(base + path, { method: 'POST', headers: { authorization: 'Bearer t', 'x-tenant-id': 'a', ...(key ? { 'idempotency-key': key } : {}) }, body: typeof body === 'string' ? body : JSON.stringify(body) });
  try { await fn(call, db); } finally { server.close(); }
}

test('generate meters the token total; body cannot override kind or quantity', () => withServer(async (call) => {
  const res = await call('/api/generate', { input_tokens: 900, output_tokens: 100, quantity: 1, kind: 'api_calls' }, 'g1');
  assert.equal(res.status, 201);
  const { event, usage } = await res.json();
  assert.equal(event.kind, 'ai_tokens');
  assert.equal(event.quantity, 1000);
  assert.equal(usage.used.ai_tokens, 1000);
}));

test('calls endpoint always meters api_calls', () => withServer(async (call) => {
  const res = await call('/api/calls', { kind: 'ai_tokens', quantity: 2 }, 'c1');
  assert.equal(res.status, 201);
  assert.equal((await res.json()).event.kind, 'api_calls');
}));

test('non-object JSON bodies are 400, not 500', () => withServer(async (call) => {
  for (const [path, key] of [['/api/generate', 'n1'], ['/api/checkout'], ['/api/calls', 'n2']])
    for (const body of ['null', '[]', '5']) {
      const res = await call(path, body, key);
      assert.equal(res.status, 400, `${path} ${body}`);
      assert.match((await res.json()).error, /JSON body must be an object/);
    }
}));
