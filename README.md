# Liar's Bar — Liar's Deck (Game API + Frontend)

A playable, integratable implementation of the **Liar's Deck** betting game:
bluff, challenge, and survive Russian roulette against RNG-driven bots — with a
**pluggable RNG** so you can run on a seeded **demo RNG today** and swap in a
**certified RNG later without touching game or API code**.

> ⚠️ The default RNG is a seeded demo generator. It is auditable but **not
> certified and not cryptographically secure**. Do not run real-money play until
> a certified RNG provider is registered. See [Swapping the RNG](#swapping-the-rng).

## Run it

```bash
node src/server.js        # or: npm start
```

Then open **http://localhost:3000**. No dependencies, no install step (Node ≥ 18).

```bash
npm run smoke             # headless end-to-end check of the game/betting/RNG stack
```

## What's included

| Layer | Location | Purpose |
|-------|----------|---------|
| RNG provider | `src/rng/` | `RngProvider` interface + seeded `demo` impl + registry/factory. Every random draw is logged for audit. |
| Game engine | `src/game/` | Full Liar's Deck state machine: deck, deal, claims, challenges, roulette, elimination, win — plus RNG-driven bots. |
| Betting | `src/betting/` | PvP pot + operator rake settlement, PvH "ladder" RTP model, in-memory wallet. |
| Integration | `src/integration/` | API-key auth + HMAC-signed outbound webhooks. |
| Orchestration | `src/store.js` | Wires RNG + engine + wallet + webhooks; holds match/ladder sessions. |
| HTTP API | `src/server.js` | Zero-dependency REST surface + static hosting. |
| Frontend (source) | `frontend/` | Vite + React + TypeScript SPA. |
| Frontend (built) | `public/` | Compiled static bundle the Node API serves (also synced to `dotnet/wwwroot`). |

## Frontend (Vite + React + TypeScript)

The UI source lives in `frontend/`. It builds to a static bundle that **both**
backends serve — no framework runtime needed on the server.

```bash
cd frontend
npm install
npm run dev      # hot-reload dev server on :5173, proxies /api to the backend
npm run build    # type-check + bundle, then sync into public/ and dotnet/wwwroot
```

- `npm run dev` proxies `/api` to `http://localhost:3000` by default
  (override with `VITE_API_TARGET`); run a backend alongside it.
- `npm run build` emits `frontend/dist/` and copies it into both web roots, so a
  plain `node src/server.js` (or `dotnet run`) serves the freshly built app.
- Set `VITE_API_KEY` to have the SPA send `x-api-key` on every request when the
  backend is locked down.

> The committed `public/` already contains a build, so the Node server is
> runnable without building the frontend first.

## Two betting modes

- **Liar's Deck (PvP + rake)** — the real game. Seats buy in, the operator takes
  a configurable rake, the winner takes the pot. Player decisions are skill;
  shuffles, deals, starting player, roulette chambers and bot moves are RNG.
- **Survival Ladder (PvH demo)** — an RNG casino game inspired by the design
  notes. Bet, survive rounds to climb a multiplier, cash out any time. The
  multipliers follow a fair-martingale schedule giving a **constant ~95% RTP /
  5% house edge** at every decision (configurable).

### In-gameplay bet types (PvP)

Placed from the Bet Slip while a hand is live, resolved server-side off the
event stream (Node backend):

- **Side bets** — one-shot wagers at fixed odds: next challenge catches a bluff
  / hits an honest play, next trigger pull survives / fires, next reveal
  contains a Joker.
- **Survival parlay** — your stake rides each round you survive at an escalating
  multiplier; cash out any time.
- **Roulette insurance** — premium that pays back a multiple if *you* are
  eliminated.
- **Perfect-game jackpot** — a progressive pot (seeded by a slice of each
  buy-in) paid for winning a match with **zero** trigger pulls.

Endpoints: `GET /api/jackpot`, `POST /api/matches/:id/bets`,
`POST /api/matches/:id/bets/:betId/cashout`; odds/jackpot are surfaced in
`GET /api/info`. **Note:** these bet types currently live in the Node backend
only — the ASP.NET backend has the base game but not yet the in-gameplay bets.

## Swapping the RNG

The engine only ever calls the `RngProvider` interface (`int`, `float`,
`chance`, `pick`, `shuffle`). To go from demo to certified:

1. Implement a class extending `RngProvider` (`src/rng/provider.js`) whose
   `_next()` returns floats in `[0,1)` sourced from your certified service.
2. Register it in `src/rng/index.js` (e.g. under the key `certified`).
3. Set `RNG_PROVIDER=certified`. **No engine or API changes required.**

Every match exposes its full draw sequence at `GET /api/matches/:id/audit`.

## Configuration (env vars)

| Var | Default | Meaning |
|-----|---------|---------|
| `PORT` / `HOST` | `3000` / `0.0.0.0` | HTTP bind |
| `RNG_PROVIDER` | `demo` | Active RNG provider |
| `RNG_SEED` | _(random)_ | Fixed seed for reproducible demos |
| `RAKE` | `0.05` | PvP operator commission |
| `CURRENCY` | `CR` | Display currency code |
| `LADDER_SURVIVE_PROB` | `0.78` | PvH per-round survive probability |
| `LADDER_MULTIPLIERS` | `1.22,1.56,2.00,2.57,3.29` | PvH multiplier ladder |
| `API_KEYS` | _(empty = open)_ | Comma-separated keys to lock down `/api/*` |
| `WEBHOOK_URL` / `WEBHOOK_SECRET` | _(none)_ | Outbound event webhook |

See **[INTEGRATION.md](INTEGRATION.md)** for the full REST reference and embedding guide.

## Regulatory note

Combining skill (bluffing) and chance (RNG + roulette) is regulated differently
across jurisdictions, and real-money operation typically requires a certified
RNG, auditable game logs, and licensing. This repository is a technical
demo/integration scaffold, not a compliance-ready product.
