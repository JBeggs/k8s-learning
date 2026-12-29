import http from 'node:http';
import os from 'node:os';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { createLogger } from './logger.js';
import { fetchBackendInfo, formatBackendForHtml, getApiBaseUrl } from './apiClient.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const templateHtml = readFileSync(join(__dirname, 'index.html'), 'utf8');

export function getRuntimeInfo(env = process.env) {
  const podName = env.POD_NAME || os.hostname();
  const secretMounted = Boolean(env.DEMO_API_KEY && env.DEMO_API_KEY.length > 0);
  return {
    podName,
    nodeName: env.NODE_NAME || '(not set — run in Kubernetes for NODE_NAME)',
    namespace: env.POD_NAMESPACE || '(not set — run in Kubernetes for POD_NAMESPACE)',
    appVersion: env.APP_VERSION || 'dev',
    bannerMessage: env.BANNER_MESSAGE || 'Welcome to the Kubernetes learning lab!',
    accentColor: env.ACCENT_COLOR || '#2563eb',
    secretMounted,
    logLevel: env.LOG_LEVEL || 'info',
    apiBaseUrl: getApiBaseUrl(env),
  };
}

export function createApp(options = {}) {
  const env = options.env ?? process.env;
  const info = getRuntimeInfo(env);
  const logger = options.logger ?? createLogger(info.logLevel);
  const fetchBackend = options.fetchBackend ?? (() => fetchBackendInfo(info.apiBaseUrl));
  const startedAt = options.startedAt ?? Date.now();
  let requestCount = 0;
  let isReady = options.initialReady ?? true;
  let lastBackendDisplay = formatBackendForHtml({ error: 'No backend call yet' }, info.apiBaseUrl);

  function renderPage(backendDisplay = lastBackendDisplay) {
    const uptimeSec = Math.floor((Date.now() - startedAt) / 1000);
    const secretStatus = info.secretMounted
      ? 'Secret env var DEMO_API_KEY is present (value hidden)'
      : 'No DEMO_API_KEY secret mounted';

    const backendErrorBlock = backendDisplay.detail
      ? `<p class="error-text">${escapeHtml(backendDisplay.detail)}</p>`
      : '';

    return templateHtml
      .replaceAll('{{ACCENT_COLOR}}', info.accentColor)
      .replaceAll('{{BANNER_MESSAGE}}', escapeHtml(info.bannerMessage))
      .replaceAll('{{POD_NAME}}', escapeHtml(info.podName))
      .replaceAll('{{NODE_NAME}}', escapeHtml(info.nodeName))
      .replaceAll('{{NAMESPACE}}', escapeHtml(info.namespace))
      .replaceAll('{{APP_VERSION}}', escapeHtml(info.appVersion))
      .replaceAll('{{SECRET_STATUS}}', escapeHtml(secretStatus))
      .replaceAll('{{REQUEST_COUNT}}', String(requestCount))
      .replaceAll('{{UPTIME_SEC}}', String(uptimeSec))
      .replaceAll('{{READY}}', isReady ? 'ready' : 'not ready')
      .replaceAll('{{API_BASE_URL}}', escapeHtml(backendDisplay.apiBaseUrl))
      .replaceAll('{{BACKEND_SUMMARY}}', escapeHtml(backendDisplay.summary))
      .replaceAll('{{BACKEND_POD_NAME}}', escapeHtml(backendDisplay.podName))
      .replaceAll('{{BACKEND_REQUEST_COUNT}}', escapeHtml(backendDisplay.requestCount))
      .replaceAll('{{BACKEND_MESSAGE}}', escapeHtml(backendDisplay.message))
      .replaceAll('{{BACKEND_ERROR_BLOCK}}', backendErrorBlock);
  }

  async function callBackend(loggerContext = {}) {
    logger.info('calling django api via service dns', {
      apiBaseUrl: info.apiBaseUrl,
      pod: info.podName,
      ...loggerContext,
    });
    const result = await fetchBackend();
    if (result.error) {
      logger.error('django api call failed', {
        error: result.error,
        apiBaseUrl: info.apiBaseUrl,
        pod: info.podName,
      });
    }
    lastBackendDisplay = formatBackendForHtml(result, info.apiBaseUrl);
    return result;
  }

  const server = http.createServer((req, res) => {
    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const { pathname } = url;
    const method = req.method || 'GET';

    if (method === 'GET' && pathname === '/healthz') {
      res.writeHead(200, { 'Content-Type': 'text/plain' });
      res.end('ok\n');
      return;
    }

    if (method === 'GET' && pathname === '/readyz') {
      if (isReady) {
        res.writeHead(200, { 'Content-Type': 'text/plain' });
        res.end('ready\n');
      } else {
        res.writeHead(503, { 'Content-Type': 'text/plain' });
        res.end('not ready\n');
      }
      return;
    }

    if (method === 'POST' && pathname === '/api/toggle-ready') {
      isReady = !isReady;
      logger.info('readiness toggled', { ready: isReady, pod: info.podName });
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ready: isReady }));
      return;
    }

    if (method === 'POST' && pathname === '/api/crash') {
      logger.warn('crash endpoint called — exiting process', { pod: info.podName });
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ message: 'exiting now' }));
      setImmediate(() => process.exit(1));
      return;
    }

    if (method === 'GET' && pathname === '/api/backend-info') {
      void (async () => {
        const result = await callBackend({ via: 'api/backend-info' });
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ apiBaseUrl: info.apiBaseUrl, ...result }));
      })().catch((err) => {
        logger.error('backend-info handler failed', { error: String(err) });
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: String(err) }));
      });
      return;
    }

    if (method === 'GET' && pathname === '/') {
      void (async () => {
        requestCount += 1;
        await callBackend({ via: 'page-load' });
        logger.info('request served', {
          path: '/',
          requestCount,
          pod: info.podName,
          ready: isReady,
          backendPod: lastBackendDisplay.podName,
        });
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(renderPage());
      })().catch((err) => {
        logger.error('page handler failed', { error: String(err) });
        res.writeHead(500, { 'Content-Type': 'text/plain' });
        res.end(`error: ${err}\n`);
      });
      return;
    }

    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('not found\n');
  });

  return {
    server,
    logger,
    getState: () => ({ requestCount, isReady, startedAt, lastBackendDisplay }),
    setReady: (value) => {
      isReady = value;
    },
    callBackend,
  };
}

function escapeHtml(str) {
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}