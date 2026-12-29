import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createApp, getRuntimeInfo } from '../src/app.js';

function listen(app) {
  return new Promise((resolve, reject) => {
    app.server.listen(0, '127.0.0.1', () => {
      const addr = app.server.address();
      resolve({ app, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
    app.server.on('error', reject);
  });
}

function closeServer(server) {
  return new Promise((resolve, reject) => {
    server.close((err) => (err ? reject(err) : resolve()));
  });
}

describe('getRuntimeInfo', () => {
  it('reads env and detects secret presence without exposing value', () => {
    const info = getRuntimeInfo({
      POD_NAME: 'test-pod',
      NODE_NAME: 'node-1',
      POD_NAMESPACE: 'k8s-learning',
      APP_VERSION: 'v2',
      BANNER_MESSAGE: 'Hello',
      ACCENT_COLOR: '#ff0000',
      DEMO_API_KEY: 'super-secret',
    });
    assert.equal(info.podName, 'test-pod');
    assert.equal(info.secretMounted, true);
    assert.equal(info.appVersion, 'v2');
  });

  it('secretMounted is false when DEMO_API_KEY missing', () => {
    const info = getRuntimeInfo({});
    assert.equal(info.secretMounted, false);
  });
});

describe('HTTP routes', () => {
  /** @type {import('node:http').Server} */
  let server;
  /** @type {string} */
  let baseUrl;
  /** @type {ReturnType<typeof createApp>} */
  let app;

  before(async () => {
    app = createApp({
      env: {
        POD_NAME: 'test-pod-abc',
        APP_VERSION: 'test-1',
        BANNER_MESSAGE: 'Test banner',
        ACCENT_COLOR: '#00aa00',
        API_BASE_URL: 'http://django-api:8000',
      },
      fetchBackend: async () => ({
        data: {
          pod_name: 'django-mock-pod',
          request_count: 7,
          message: 'mock api message',
        },
      }),
      logger: { info() {}, warn() {}, error() {}, debug() {} },
    });
    ({ baseUrl, app } = await listen(app));
    server = app.server;
  });

  after(async () => {
    await closeServer(server);
  });

  it('GET / returns 200 and shows pod name', async () => {
    const res = await fetch(`${baseUrl}/`);
    assert.equal(res.status, 200);
    const body = await res.text();
    assert.match(body, /test-pod-abc/);
    assert.match(body, /test-1/);
    assert.doesNotMatch(body, /super-secret/);
    assert.match(body, /django-mock-pod/);
    assert.match(body, /pod-to-pod via Service DNS/i);
  });

  it('GET /api/backend-info returns proxied django payload', async () => {
    const res = await fetch(`${baseUrl}/api/backend-info`);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.data.pod_name, 'django-mock-pod');
    assert.equal(data.apiBaseUrl, 'http://django-api:8000');
  });

  it('GET /healthz returns 200', async () => {
    const res = await fetch(`${baseUrl}/healthz`);
    assert.equal(res.status, 200);
    assert.equal(await res.text(), 'ok\n');
  });

  it('GET /readyz returns 200 when ready', async () => {
    app.setReady(true);
    const res = await fetch(`${baseUrl}/readyz`);
    assert.equal(res.status, 200);
    assert.equal(await res.text(), 'ready\n');
  });

  it('POST /api/toggle-ready flips readiness and /readyz returns 503', async () => {
    app.setReady(true);
    const toggle = await fetch(`${baseUrl}/api/toggle-ready`, { method: 'POST' });
    assert.equal(toggle.status, 200);
    const data = await toggle.json();
    assert.equal(data.ready, false);
    const ready = await fetch(`${baseUrl}/readyz`);
    assert.equal(ready.status, 503);
  });

  it('POST /api/crash does not hang the test suite', async () => {
    const crashApp = createApp({
      env: { POD_NAME: 'crash-pod' },
      logger: { info() {}, warn() {}, error() {}, debug() {} },
    });
    const { baseUrl: crashUrl, app: crashInstance } = await listen(crashApp);
    const originalExit = process.exit;
    /** @type {number | undefined} */
    let exitCode;
    process.exit = (code) => {
      exitCode = code;
    };
    try {
      const res = await fetch(`${crashUrl}/api/crash`, { method: 'POST' });
      assert.equal(res.status, 200);
      await new Promise((r) => setImmediate(r));
      assert.equal(exitCode, 1);
    } finally {
      process.exit = originalExit;
      await closeServer(crashInstance.server);
    }
  });
});