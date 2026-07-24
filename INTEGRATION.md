# Integration Guide

The game runs as a standalone HTTP service. Any platform can embed it by calling
the REST API below — the bundled web UI uses these exact endpoints, so there is
no private surface. All requests/responses are JSON.

## Authentication

If `API_KEYS` is set (comma-separated), every `/api/*` request must present a key:

```
x-api-key: <key>
# or
Authorization: Bearer <key>
```

With `API_KEYS` empty the service runs open (demo mode). CORS is permissive
(`*`) for browser integration.

## Wallets

The demo ships an in-memory wallet keyed by account id. Replace `src/betting/wallet.js`
with calls into your own ledger to integrate real balances — the rest of the
system only needs `debit(account, amount)` / `credit(account, amount)`.

## Endpoints

### Service
| Method | Path | Notes |
|--------|------|-------|
| `GET` | `/api/health` | Liveness + RNG/auth status |
| `GET` | `/api/info` | Game params, rake, ladder odds + RTP-by-level |
| `GET` | `/api/wallet/:account` | Balance |
| `POST` | `/api/wallet/:account/reset` | `{ "amount": 1000 }` (demo helper) |

### PvP — Liar's Deck
| Method | Path | Body |
|--------|------|------|
| `POST` | `/api/matches` | `{ "bots":2, "buyIn":100, "seed":"opt", "webhookUrl":"opt" }` |
| `GET` | `/api/matches/:id?viewer=you` | Redacted state for a viewer |
| `POST` | `/api/matches/:id/act` | `{ "playerId":"you", "action": { "type":"play", "cardIndices":[0,2] } }` or `{ "action": { "type":"challenge" } }` |
| `GET` | `/api/matches/:id/settlement` | Pot/rake/prize breakdown (after match ends) |
| `GET` | `/api/matches/:id/audit` | RNG provider info + full draw sequence + event log |

`cardIndices` reference positions in your own hand (1–3 cards). The claim is
always the current `tableRank` — bluffing means playing cards that aren't it.
Opponent hands and face-down plays are never revealed until a challenge.

### PvH — Survival Ladder
| Method | Path | Body |
|--------|------|------|
| `POST` | `/api/ladder` | `{ "account":"you", "bet":20, "seed":"opt" }` |
| `POST` | `/api/ladder/:id/advance` | risk the next round |
| `POST` | `/api/ladder/:id/cashout` | bank `bet × multiplier` |

## Webhooks

Pass `webhookUrl` when creating a match (or set `WEBHOOK_URL` globally) to
receive events: `round_start`, `challenge`, `shoot`, `eliminated`, `match_end`,
`settlement`. Each POST is signed:

```
x-liarsbar-event: shoot
x-liarsbar-signature: sha256=<hmac of the raw body using WEBHOOK_SECRET>
```

Verify by recomputing `HMAC-SHA256(rawBody, WEBHOOK_SECRET)` and comparing.

## Example: play a full match with curl

```bash
# create a seeded match with a 100-chip buy-in
curl -s -XPOST localhost:3000/api/matches -d '{"bots":2,"buyIn":100,"seed":"demo"}'

# play the first two cards in your hand
curl -s -XPOST localhost:3000/api/matches/<id>/act \
  -d '{"action":{"type":"play","cardIndices":[0,1]}}'

# or call the previous player a liar
curl -s -XPOST localhost:3000/api/matches/<id>/act \
  -d '{"action":{"type":"challenge"}}'

# read the auditable RNG trail
curl -s localhost:3000/api/matches/<id>/audit
```

## Reproducibility & fairness

Pass a `seed` to make a match fully deterministic — identical seeds reproduce the
exact shuffle, deals, roulette outcomes and bot decisions. Combined with the
`/audit` draw log, this lets an integrator (or regulator) replay and verify any
match. When you register a certified RNG, keep emitting the same audit records so
that property is preserved.
