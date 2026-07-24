import { createRng } from './rng/index.js';
import * as engine from './game/engine.js';
import * as wallet from './betting/wallet.js';
import { settlePvp, ladderStep, ladderRtp, LADDER } from './betting/settlement.js';
import * as bets from './betting/bets.js';
import { dispatch } from './integration/webhooks.js';
import { config } from './config.js';

// In-memory orchestration of matches and ladder sessions. Ties together the
// engine, the RNG provider, the wallet, and outbound webhooks. A production
// deployment would back this with a database; the interface stays the same.

const matches = new Map(); // id -> { state, rng, controllerId, webhook, settled }
const ladders = new Map(); // id -> { rng, accountId, bet, level, status, ... }

// ---------------------------------------------------------------------------
// PvP match (the real Liar's Deck game) vs RNG-driven bots.
// ---------------------------------------------------------------------------
export function createMatch({ controllerName = 'You', bots = 2, buyIn = 0, seed, webhook } = {}) {
  bots = clamp(bots, config.game.minPlayers - 1, config.game.maxPlayers - 1);

  const players = [{ id: 'you', name: controllerName, isBot: false }];
  for (let i = 0; i < bots; i++) {
    players.push({ id: `bot${i + 1}`, name: botName(i), isBot: true });
  }

  // Take buy-ins from every seat (bots use auto-created demo accounts).
  if (buyIn > 0) {
    for (const p of players) wallet.debit(p.id, buyIn);
    // A slice of each buy-in seeds the progressive perfect-game jackpot.
    bets.contributeJackpot(buyIn * players.length * config.betting.jackpot.contribRate);
  }

  const rng = createRng(seed);
  const state = engine.createMatch(rng, { players, buyIn });
  state.pot = buyIn * players.length;

  const record = { state, rng, controllerId: 'you', webhook, settled: false };
  matches.set(state.id, record);

  // Run any leading bot turns until it's the human's move.
  const events = engine.advanceBots(state, rng);
  afterTurn(record, events);

  return viewWithBets(record);
}

export function getMatch(id, viewerId) {
  const rec = matches.get(id);
  if (!rec) throw notFound('Match not found.');
  return viewWithBets(rec, viewerId);
}

export function actOnMatch(id, playerId, action) {
  const rec = matches.get(id);
  if (!rec) throw notFound('Match not found.');
  const events = engine.act(rec.state, rec.rng, playerId, action);
  events.push(...engine.advanceBots(rec.state, rec.rng));
  afterTurn(rec, events);
  return viewWithBets(rec);
}

// PvP match view augmented with the live bet book and current jackpot.
function viewWithBets(rec, viewerId) {
  return {
    ...engine.view(rec.state, viewerId || rec.controllerId),
    bets: bets.publicBook(rec.state.id),
    jackpot: bets.jackpotValue(),
  };
}

// --- In-gameplay bets ---
export function placeMatchBet(id, bet) {
  const rec = matches.get(id);
  if (!rec) throw notFound('Match not found.');
  return bets.placeBet(rec.state.id, rec.state, bet);
}
export function cashoutMatchBet(id, betId) {
  const rec = matches.get(id);
  if (!rec) throw notFound('Match not found.');
  return bets.cashoutBet(rec.state.id, betId, rec.state);
}
export function jackpot() { return { jackpot: bets.jackpotValue(), catalogue: bets.betCatalogue() }; }

function afterTurn(rec, events) {
  // Resolve in-gameplay bets against this batch of events.
  bets.settle(rec.state.id, events, rec.state);

  // Settle the pot + jackpot once when the match finishes.
  if (rec.state.status === 'finished' && !rec.settled) {
    rec.settled = true;
    const playerIds = rec.state.players.map((p) => p.id);
    const settlement = settlePvp({
      buyIn: rec.state.buyIn,
      playerIds,
      winnerId: rec.state.winnerId,
    });
    if (rec.state.buyIn > 0 && rec.state.winnerId) {
      wallet.credit(rec.state.winnerId, settlement.prize);
    }
    rec.settlement = settlement;
    events.push({ type: 'settlement', ...settlement });

    const jp = bets.resolveJackpot(rec.state);
    if (jp) events.push(jp);
  }
  // Fan out events to the webhook (if configured), best-effort.
  fireWebhooks(rec, events);
}

function fireWebhooks(rec, events) {
  const target = rec.webhook;
  for (const ev of events) {
    // Only emit the meaningful, externally-interesting events.
    if (['round_start', 'challenge', 'shoot', 'eliminated', 'match_end', 'settlement'].includes(ev.type)) {
      dispatch({ matchId: rec.state.id, type: ev.type, data: ev }, target || {});
    }
  }
}

export function matchSettlement(id) {
  const rec = matches.get(id);
  if (!rec) throw notFound('Match not found.');
  return rec.settlement || null;
}

export function matchAudit(id) {
  const rec = matches.get(id);
  if (!rec) throw notFound('Match not found.');
  return { rng: rec.rng.describe(), draws: rec.rng.audit, log: rec.state.log };
}

// ---------------------------------------------------------------------------
// PvH ladder (the demo RNG casino game). Bet, survive rounds to climb a
// multiplier, cash out any time. House edge is explicit via settlement config.
// ---------------------------------------------------------------------------
export function createLadder({ accountId = 'you', bet = 10, seed } = {}) {
  if (bet <= 0) throw badRequest('Bet must be positive.');
  wallet.debit(accountId, bet);
  const rng = createRng(seed);
  const id = 'l_' + Math.random().toString(36).slice(2, 10);
  const session = {
    id, rng, accountId, bet,
    level: -1, // not yet advanced
    status: 'active', // 'active' | 'busted' | 'cashed_out'
    payout: 0,
    history: [],
  };
  ladders.set(id, session);
  return ladderView(session);
}

export function ladderAdvance(id) {
  const s = ladders.get(id);
  if (!s) throw notFound('Ladder session not found.');
  if (s.status !== 'active') throw badRequest('Session is over.');

  const survived = s.rng.chance(LADDER.surviveProb);
  if (!survived) {
    s.status = 'busted';
    s.payout = 0;
    s.history.push({ action: 'advance', survived: false });
    return ladderView(s);
  }
  s.level += 1;
  s.history.push({ action: 'advance', survived: true, ...ladderStep(s.level) });
  // Auto-resolve if the top of the ladder is reached.
  if (s.level >= LADDER.multipliers.length - 1) return cashOutLadder(id);
  return ladderView(s);
}

export function cashOutLadder(id) {
  const s = ladders.get(id);
  if (!s) throw notFound('Ladder session not found.');
  if (s.status !== 'active') throw badRequest('Session is over.');
  if (s.level < 0) throw badRequest('Advance at least one round before cashing out.');
  const { multiplier } = ladderStep(s.level);
  s.payout = round2(s.bet * multiplier);
  s.status = 'cashed_out';
  wallet.credit(s.accountId, s.payout);
  s.history.push({ action: 'cash_out', multiplier, payout: s.payout });
  return ladderView(s);
}

function ladderView(s) {
  const step = s.level >= 0 ? ladderStep(s.level) : { level: -1, multiplier: 0, surviveProb: LADDER.surviveProb };
  return {
    id: s.id,
    status: s.status,
    bet: s.bet,
    currency: config.betting.currency,
    level: s.level,
    multiplier: step.multiplier,
    nextLevel: s.level + 1 < LADDER.multipliers.length ? ladderStep(s.level + 1) : null,
    surviveProb: LADDER.surviveProb,
    rtpIfCashNow: s.level >= 0 ? ladderRtp(s.level) : null,
    payout: s.payout,
    balance: wallet.getBalance(s.accountId),
    history: s.history,
  };
}

// --- helpers ---------------------------------------------------------------
function botName(i) {
  return ['Vince', 'Marla', 'Knox', 'Dice', 'Sly'][i] || `Bot ${i + 1}`;
}
function clamp(n, lo, hi) { return Math.max(lo, Math.min(hi, n)); }
function round2(n) { return Math.round(n * 100) / 100; }
function notFound(m) { const e = new Error(m); e.statusCode = 404; return e; }
function badRequest(m) { const e = new Error(m); e.statusCode = 400; return e; }

export default {
  createMatch, getMatch, actOnMatch, matchSettlement, matchAudit,
  createLadder, ladderAdvance, cashOutLadder,
};
