// Central configuration. Everything is overridable via environment variables so
// the service can be deployed/integrated without code changes.

function num(name, fallback) {
  const v = process.env[name];
  if (v === undefined || v === '') return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function str(name, fallback) {
  const v = process.env[name];
  return v === undefined || v === '' ? fallback : v;
}

function list(name, fallback) {
  const v = process.env[name];
  if (!v) return fallback;
  return v.split(',').map((s) => s.trim()).filter(Boolean);
}

export const config = {
  // --- HTTP ---
  port: num('PORT', 3000),
  host: str('HOST', '0.0.0.0'),

  // --- RNG ---
  // "demo" = deterministic, seeded, auditable PRNG (NOT for real-money play).
  // Swap to a certified provider later by registering it in src/rng/index.js.
  rng: {
    provider: str('RNG_PROVIDER', 'demo'),
    // Optional fixed seed for reproducible demos. Leave empty for a fresh random seed per match.
    seed: str('RNG_SEED', ''),
  },

  // --- Game ---
  game: {
    handSize: num('HAND_SIZE', 5),
    minPlayers: num('MIN_PLAYERS', 2),
    maxPlayers: num('MAX_PLAYERS', 4),
    rouletteChambers: num('ROULETTE_CHAMBERS', 6),
  },

  // --- Betting ---
  betting: {
    currency: str('CURRENCY', 'CR'),
    // Operator commission on PvP pots, as a fraction (0.05 = 5%).
    rake: num('RAKE', 0.05),
    // Starting balance for demo wallets.
    demoStartingBalance: num('DEMO_BALANCE', 1000),
    // PvH ladder multipliers per surviving round (index 0 = after round 1).
    // These follow a fair-martingale schedule mult[k] = (1-edge)*(1/p)^(k+1)
    // with p=0.78 (LADDER_SURVIVE_PROB) and edge=0.05, so the RTP is a constant
    // ~95% at EVERY cash-out decision — the house edge can't be beaten by
    // strategy. Recompute these if you change the survive probability.
    ladderMultipliers: list('LADDER_MULTIPLIERS', ['1.22', '1.56', '2.00', '2.57', '3.29']).map(Number),

    // --- In-gameplay bet types (PvP side action) ---
    // Fixed decimal odds for one-shot side bets resolved off the event stream.
    sideBetOdds: {
      challenge_succeeds: num('ODDS_CHALLENGE_SUCCEEDS', 1.85), // next challenge catches a bluff
      challenge_fails: num('ODDS_CHALLENGE_FAILS', 2.4),        // next challenge hits an honest play
      shooter_survives: num('ODDS_SHOOTER_SURVIVES', 1.2),      // next trigger pull does NOT fire
      shooter_dies: num('ODDS_SHOOTER_DIES', 3.8),              // next trigger pull fires
      joker_reveal: num('ODDS_JOKER_REVEAL', 2.6),              // next reveal contains a Joker
    },
    // Survival parlay: your stake rides each round you survive at this multiplier.
    parlayRoundMultiplier: num('PARLAY_MULT', 1.6),
    // Roulette insurance: premium pays this multiple back if YOU are eliminated.
    insurancePayout: num('INSURANCE_PAYOUT', 2.0),
    // Perfect-game progressive jackpot: pays for winning a match with zero pulls.
    jackpot: {
      seed: num('JACKPOT_SEED', 500),
      contribRate: num('JACKPOT_CONTRIB', 0.02), // fraction of each buy-in seat that feeds it
    },
  },

  // --- Integration ---
  integration: {
    // Comma-separated API keys allowed to call /api/*. Empty = auth disabled (demo/open).
    apiKeys: list('API_KEYS', []),
    // Default outbound webhook URL for game events (per-session override supported).
    webhookUrl: str('WEBHOOK_URL', ''),
    // Shared secret used to sign webhook payloads (HMAC-SHA256).
    webhookSecret: str('WEBHOOK_SECRET', 'demo-webhook-secret'),
  },
};

export default config;
