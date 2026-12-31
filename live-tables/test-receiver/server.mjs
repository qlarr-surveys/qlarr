// Local e2e test tool for live tables: receives webhooks (verifies signatures,
// appends to webhooks.jsonl) and serves a GUI that calls the public API.
// Run: node live-tables/test-receiver/server.mjs
// Env: PORT (default 4000), QLARR_BASE_URL (default http://localhost:8080)
import { createServer } from 'node:http';
import { createHmac } from 'node:crypto';
import { appendFileSync, readFileSync } from 'node:fs';

const PORT = Number(process.env.PORT ?? 4000);
const BASE = (process.env.QLARR_BASE_URL ?? 'http://localhost:8080').replace(/\/$/, '');
const dir = new URL('.', import.meta.url);
const LOG = new URL('webhooks.jsonl', dir);

const events = [];
const secrets = {}; // hook tag -> signing secret
let replyStatus = 200; // what /hook answers: 200, 500 (retries) or 410 (unsubscribe)

const readBody = (req) =>
  new Promise((resolve) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks).toString()));
  });

const json = (res, status, data) => {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(data));
};

async function proxy(req, res, path, body) {
  const upstream = await fetch(`${BASE}/public-api/v1${path}`, {
    method: req.method,
    headers: {
      'x-api-key': req.headers['x-api-key'] ?? '',
      ...(body && { 'content-type': 'application/json' }),
    },
    body: body || undefined,
  });
  const text = await upstream.text();
  // Remember the secret of hooks we subscribed, to verify their deliveries.
  if (req.method === 'POST' && upstream.ok && /\/webhooks$/.test(path)) {
    const tag = JSON.parse(body).url.split('/hook/')[1];
    if (tag) secrets[tag] = JSON.parse(text).secret;
  }
  res.writeHead(upstream.status, { 'content-type': 'application/json' });
  res.end(text || 'null');
}

createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const body = await readBody(req);
  try {
    if (url.pathname === '/') {
      res.writeHead(200, { 'content-type': 'text/html' });
      return res.end(readFileSync(new URL('index.html', dir)));
    }
    if (url.pathname.startsWith('/api/')) {
      return await proxy(req, res, url.pathname.slice(4) + url.search, body);
    }
    if (url.pathname.startsWith('/hook/') && req.method === 'POST') {
      const tag = url.pathname.slice(6);
      const secret = secrets[tag];
      const signature = req.headers['x-qlarr-signature'];
      const verified = secret
        ? signature === `sha256=${createHmac('sha256', secret).update(body).digest('hex')}`
        : null;
      let payload;
      try { payload = JSON.parse(body); } catch { payload = body; }
      const entry = { receivedAt: new Date().toISOString(), tag, verified, replied: replyStatus, payload };
      events.unshift(entry);
      appendFileSync(LOG, JSON.stringify(entry) + '\n');
      console.log(`webhook ${tag} ${payload?.event ?? ''} verified=${verified} -> ${replyStatus}`);
      res.writeHead(replyStatus);
      return res.end();
    }
    if (url.pathname === '/events') {
      if (req.method === 'DELETE') events.length = 0;
      return json(res, 200, { events, replyStatus });
    }
    if (url.pathname === '/reply-status' && req.method === 'POST') {
      replyStatus = Number(JSON.parse(body).status);
      return json(res, 200, { replyStatus });
    }
    // For webhooks added in the survey settings: register their secret by tag.
    if (url.pathname === '/secrets' && req.method === 'POST') {
      const { tag, secret } = JSON.parse(body);
      secrets[tag] = secret;
      return json(res, 200, { ok: true });
    }
    json(res, 404, { error: 'not found' });
  } catch (err) {
    json(res, 500, { error: String(err) });
  }
}).listen(PORT, () => {
  console.log(`Test receiver on http://localhost:${PORT} (API: ${BASE}, log: ${LOG.pathname})`);
});
