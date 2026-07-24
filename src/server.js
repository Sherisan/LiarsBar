import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from './config.js';
import { rngInfo } from './rng/index.js';
import { checkAuth, authEnabled } from './integration/auth.js';
import * as store from './store.js';
import * as wallet from './betting/wallet.js';
import { ladderRtp, LADDER } from './betting/settlement.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, '..', 'public');

// --- tiny helpers ----------------------------------------------------------
function send(res, status, body, headers = {}) {
  const data = typeof body === 'string' ? body : JSON.stringify(body);
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'access-control-allow-origin': '*', ...headers });
  res.end(data);
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (c) => { raw += c; if (raw.length > 1e6) req.destroy(); });
    req.on('end', () => {
      if (!raw) return resolve({});
      try { resolve(JSON.parse(raw)); } catch { reject(badRequest('Invalid JSON body.')); }
    });
    req.on('error', reject);
  });
}

function badRequest(m) { const e = new Error(m); e.statusCode = 400; return e; }

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' };

function serveStatic(req, res) {
  let rel = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (rel === '/') rel = '/index.html';
  const filePath = path.join(PUBLIC_DIR, path.normalize(rel));
  if (!filePath.startsWith(PUBLIC_DIR)) return send(res, 403, { error: 'Forbidden' });
  fs.readFile(filePath, (err, data) => {
    if (err) return send(res, 404, { error: 'Not found' });
    res.writeHead(200, { 'content-type': MIME[path.extname(filePath)] || 'application/octet-stream' });
    res.end(data);
  });
}

// --- routes ----------------------------------------------------------------
// Each handler: async (req, res, params) -> void. Throwing an Error with
// .statusCode produces a clean JSON error.
const routes = [];
function route(method, pattern, handler) {
  // pattern like '/api/matches/:id/act' -> regex with named groups
  const keys = [];
  const rx = new RegExp('^' + pattern.replace(/:[^/]+/g, (m) => { keys.push(m.slice(1)); return '([^/]+)'; }) + '$');
  routes.push({ method, rx, keys, handler });
}

route('GET', '/api/health', async (req, res) => {
  send(res, 200, { status: 'ok', rng: rngInfo(), authEnabled: authEnabled() });
});

route('GET', '/api/info', async (req, res) => {
  send(res, 200, {
    game: 'Liar\'s Deck',
    rng: rngInfo(),
    currency: config.betting.currency,
    rake: config.betting.rake,
    players: { min: config.game.minPlayers, max: config.game.maxPlayers },
    ladder: {
      surviveProb: LADDER.surviveProb,
      multipliers: LADDER.multipliers,
      rtpByLevel: LADDER.multipliers.map((_, i) => ladderRtp(i)),
    },
    ...store.jackpot(), // { jackpot, catalogue } — in-gameplay bet types
  });
});

route('GET', '/api/wallet/:account', async (req, res, p) => {
  send(res, 200, { account: p.account, balance: wallet.getBalance(p.account), currency: config.betting.currency });
});

route('POST', '/api/wallet/:account/reset', async (req, res, p) => {
  const body = await readJson(req);
  send(res, 200, { account: p.account, balance: wallet.resetWallet(p.account, body.amount) });
});

// --- PvP matches ---
route('POST', '/api/matches', async (req, res) => {
  const b = await readJson(req);
  const webhook = b.webhookUrl ? { url: b.webhookUrl, secret: b.webhookSecret } : undefined;
  const view = store.createMatch({
    controllerName: b.name, bots: b.bots ?? 2, buyIn: b.buyIn ?? 0, seed: b.seed, webhook,
  });
  send(res, 201, view);
});

route('GET', '/api/matches/:id', async (req, res, p) => {
  const viewer = new URL(req.url, 'http://x').searchParams.get('viewer');
  send(res, 200, store.getMatch(p.id, viewer));
});

route('POST', '/api/matches/:id/act', async (req, res, p) => {
  const b = await readJson(req);
  const playerId = b.playerId || 'you';
  send(res, 200, store.actOnMatch(p.id, playerId, b.action || { type: b.type, cardIndices: b.cardIndices }));
});

route('GET', '/api/matches/:id/settlement', async (req, res, p) => {
  send(res, 200, store.matchSettlement(p.id) || { settled: false });
});

route('GET', '/api/matches/:id/audit', async (req, res, p) => {
  send(res, 200, store.matchAudit(p.id));
});

// --- In-gameplay bets ---
route('GET', '/api/jackpot', async (req, res) => {
  send(res, 200, store.jackpot());
});

route('POST', '/api/matches/:id/bets', async (req, res, p) => {
  const b = await readJson(req);
  send(res, 201, store.placeMatchBet(p.id, { kind: b.kind, selection: b.selection, stake: b.stake }));
});

route('POST', '/api/matches/:id/bets/:betId/cashout', async (req, res, p) => {
  send(res, 200, store.cashoutMatchBet(p.id, p.betId));
});

// --- PvH ladder ---
route('POST', '/api/ladder', async (req, res) => {
  const b = await readJson(req);
  send(res, 201, store.createLadder({ accountId: b.account, bet: b.bet ?? 10, seed: b.seed }));
});

route('POST', '/api/ladder/:id/advance', async (req, res, p) => {
  send(res, 200, store.ladderAdvance(p.id));
});

route('POST', '/api/ladder/:id/cashout', async (req, res, p) => {
  send(res, 200, store.cashOutLadder(p.id));
});

// --- server ---------------------------------------------------------------
const server = http.createServer(async (req, res) => {
  try {
    if (req.method === 'OPTIONS') {
      return send(res, 204, '', {
        'access-control-allow-methods': 'GET,POST,OPTIONS',
        'access-control-allow-headers': 'content-type,x-api-key,authorization',
      });
    }

    const url = new URL(req.url, 'http://x');
    const isApi = url.pathname.startsWith('/api/');

    if (isApi) {
      const auth = checkAuth(req);
      if (!auth.ok) return send(res, 401, { error: 'Unauthorized', hint: 'Provide x-api-key or Authorization: Bearer <key>.' });

      for (const r of routes) {
        if (r.method !== req.method) continue;
        const m = url.pathname.match(r.rx);
        if (!m) continue;
        const params = {};
        r.keys.forEach((k, i) => (params[k] = decodeURIComponent(m[i + 1])));
        return await r.handler(req, res, params);
      }
      return send(res, 404, { error: 'No such endpoint', path: url.pathname });
    }

    return serveStatic(req, res);
  } catch (e) {
    const status = e.statusCode || 500;
    if (status >= 500) console.error(e);
    send(res, status, { error: e.message || 'Server error' });
  }
});

server.listen(config.port, config.host, () => {
  console.log(`\nLiar's Bar game API + frontend`);
  console.log(`  ▸ http://localhost:${config.port}      (web UI)`);
  console.log(`  ▸ http://localhost:${config.port}/api/info`);
  console.log(`  RNG provider: ${rngInfo().active}${rngInfo().certified ? '' : '  (DEMO — not for real-money play)'}`);
  console.log(`  Auth: ${authEnabled() ? 'API key required' : 'open (demo)'}\n`);
});

export default server;
