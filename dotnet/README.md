# Liar's Bar — ASP.NET Core API

A C# / ASP.NET Core (.NET 8, Minimal APIs) port of the Liar's Deck betting game.
It exposes the **exact same REST contract** as the Node implementation in `../`,
so the same frontend (bundled in `wwwroot/`) and any integrator work against
either backend unchanged.

## Run

```bash
cd dotnet
dotnet run            # serves UI + API on http://localhost:5080
```

Open **http://localhost:5080**. Build only: `dotnet build`.

## Architecture (same layering as the Node build)

| Layer | Location | Purpose |
|-------|----------|---------|
| RNG | `Rng/` | `IRngProvider` interface + `RngProviderBase` + seeded `DemoRng` (mulberry32) + `RngFactory`. Every draw audited. |
| Game | `Game/` | `Cards`, `Roulette`, `GameModels`, `GameEngine` (state machine + RNG-driven bots). |
| Betting | `Betting/` | `Wallet` (in-memory), `Settlement` (PvP rake + PvH ladder RTP). |
| Integration | `Integration/` | `ApiKeyMiddleware`, `WebhookDispatcher` (HMAC-SHA256 signed). |
| Orchestration | `Store/GameStore.cs` | Wires RNG + engine + wallet + webhooks; holds sessions. |
| HTTP | `Program.cs` | Minimal-API endpoints + static hosting + DI. |

## Swapping the RNG (demo → certified)

The engine only depends on `IRngProvider`. To go certified:

1. Implement `IRngProvider` (extend `RngProviderBase`) sourcing `Next()` from
   your certified service.
2. Add a branch in `RngFactory.Create` under a key, e.g. `"certified"`.
3. Set `LiarsBar:Rng:Provider=certified`. No engine/API changes.

The demo PRNG uses the **same mulberry32 + xmur3 algorithm as the Node build**,
so a given seed reproduces identical shuffles/deals/outcomes across both stacks.

## Configuration

Edit `appsettings.json` (`LiarsBar` section) or override via environment using
the `__` separator, e.g.:

```bash
LiarsBar__Rng__Provider=certified
LiarsBar__Betting__Rake=0.1
LiarsBar__Integration__ApiKeys__0=my-secret-key
ASPNETCORE_URLS=http://0.0.0.0:8080
```

## API

Identical to [`../INTEGRATION.md`](../INTEGRATION.md): `/api/health`, `/api/info`,
`/api/wallet/{account}`, `/api/matches` (+ `/{id}`, `/act`, `/settlement`,
`/audit`), `/api/ladder` (+ `/advance`, `/cashout`). Same request/response JSON.

> The default RNG is a seeded demo generator — auditable but **not certified and
> not cryptographically secure**. Register a certified provider before any
> real-money operation.
