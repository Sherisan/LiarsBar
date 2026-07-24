import { config } from '../config.js';
import * as wallet from './wallet.js';

// In-gameplay betting subsystem for PvP matches. All bets are placed by the
// human seat ("you") and resolved server-side off the match event stream, so
// outcomes are authoritative and auditable. Four bet families:
//
//   side      one-shot wager on the next challenge / shot / reveal (fixed odds)
//   parlay    your stake rides each round you survive (escalating multiplier)
//   insurance premium that pays back if YOU are eliminated by a trigger pull
//   jackpot   progressive pot, paid for winning a match with zero pulls
//
// Stakes are debited on placement; winnings (incl. stake) credited on resolution.

const ACCOUNT = 'you';
const B = () => config.betting;

const books = new Map(); // matchId -> bet[]
let jackpot = B().jackpot.seed;

// --- catalogue surfaced to the UI / API ---
export function betCatalogue() {
  const o = B().sideBetOdds;
  return {
    side: [
      { selection: 'challenge_succeeds', label: 'Next challenge catches a bluff', odds: o.challenge_succeeds },
      { selection: 'challenge_fails', label: 'Next challenge hits an honest play', odds: o.challenge_fails },
      { selection: 'shooter_survives', label: 'Next trigger pull survives', odds: o.shooter_survives },
      { selection: 'shooter_dies', label: 'Next trigger pull fires', odds: o.shooter_dies },
      { selection: 'joker_reveal', label: 'Next reveal contains a Joker', odds: o.joker_reveal },
    ],
    parlay: { roundMultiplier: B().parlayRoundMultiplier, label: 'Survive rounds — cash out anytime' },
    insurance: { payout: B().insurancePayout, label: 'Refund if you are eliminated' },
    jackpot: { label: 'Win a match with zero trigger pulls' },
  };
}

export function jackpotValue() { return round2(jackpot); }
export function contributeJackpot(amount) { if (amount > 0) jackpot += amount; }

function ensure(matchId) {
  if (!books.has(matchId)) books.set(matchId, []);
  return books.get(matchId);
}

export function publicBook(matchId) {
  return (books.get(matchId) || []).map(toPublic);
}

function toPublic(b) {
  return {
    id: b.id, kind: b.kind, selection: b.selection, label: b.label,
    stake: b.stake, odds: round2(b.odds), status: b.status, payout: b.payout,
    potential: b.status === 'open' ? round2(b.stake * currentOdds(b)) : null,
    placedRound: b.placedRound,
  };
}

function currentOdds(b) {
  if (b.kind === 'parlay') return Math.pow(B().parlayRoundMultiplier, Math.max(0, b._roundsSurvived));
  return b.odds;
}

// --- placement -------------------------------------------------------------
export function placeBet(matchId, state, { kind, selection, stake }) {
  stake = Number(stake);
  if (!(stake > 0)) throw badRequest('Stake must be positive.');
  if (state.status !== 'active') throw badRequest('Match is over.');
  const you = state.players.find((p) => p.id === ACCOUNT);
  if (!you || !you.alive) throw badRequest('You are not in the hand.');

  const book = ensure(matchId);
  let bet;
  if (kind === 'side') {
    const meta = betCatalogue().side.find((s) => s.selection === selection);
    if (!meta) throw badRequest('Unknown side-bet selection.');
    bet = mk(matchId, kind, selection, stake, meta.odds, meta.label);
  } else if (kind === 'parlay') {
    if (book.some((b) => b.kind === 'parlay' && b.status === 'open')) throw badRequest('You already have an open parlay.');
    bet = mk(matchId, kind, 'survival', stake, B().parlayRoundMultiplier, 'Survival parlay');
    bet.placedRound = state.round;
    bet._roundsSurvived = 0;
  } else if (kind === 'insurance') {
    if (book.some((b) => b.kind === 'insurance' && b.status === 'open')) throw badRequest('Insurance already active.');
    bet = mk(matchId, kind, 'self', stake, B().insurancePayout, 'Roulette insurance');
  } else {
    throw badRequest('Unknown bet kind.');
  }

  wallet.debit(ACCOUNT, stake); // stake taken now
  book.push(bet);
  return toPublic(bet);
}

function mk(matchId, kind, selection, stake, odds, label) {
  return {
    id: 'b_' + Math.random().toString(36).slice(2, 9),
    matchId, kind, selection, stake, odds, label,
    status: 'open', payout: 0, placedRound: null, _roundsSurvived: 0,
  };
}

// --- manual parlay cash-out ------------------------------------------------
export function cashoutBet(matchId, betId, state) {
  const book = ensure(matchId);
  const b = book.find((x) => x.id === betId);
  if (!b) throw notFound('Bet not found.');
  if (b.kind !== 'parlay' || b.status !== 'open') throw badRequest('Bet cannot be cashed out.');
  if (b._roundsSurvived < 1) throw badRequest('Survive at least one round before cashing out.');
  win(b, b.stake * currentOdds(b));
  return toPublic(b);
}

// --- resolution off the event stream --------------------------------------
// Called after each batch of match events. Resolves open one-shot bets against
// the first matching event, updates parlays, and returns the settled bets.
export function settle(matchId, events, state) {
  const book = ensure(matchId);
  const settled = [];

  for (const ev of events) {
    if (ev.type === 'round_end') {
      for (const b of book) if (b.kind === 'parlay' && b.status === 'open') b._roundsSurvived += 1;
    }
    for (const b of book) {
      if (b.status !== 'open') continue;
      if (b.kind === 'side') resolveSide(b, ev, settled);
      else if (b.kind === 'insurance' && ev.type === 'shoot' && ev.shooterId === ACCOUNT) {
        if (ev.fired) win(b, b.stake * b.odds); else lose(b);
        settled.push(b);
      } else if (b.kind === 'parlay' && ev.type === 'eliminated' && ev.playerId === ACCOUNT) {
        lose(b); settled.push(b);
      }
    }
  }

  if (state.status === 'finished') onMatchEnd(matchId, state, settled);
  return settled;
}

function resolveSide(b, ev, settled) {
  let won = null;
  if (ev.type === 'reveal' && b.selection === 'challenge_succeeds') won = ev.truthful === false;
  else if (ev.type === 'reveal' && b.selection === 'challenge_fails') won = ev.truthful === true;
  else if (ev.type === 'reveal' && b.selection === 'joker_reveal') won = (ev.cards || []).includes('Joker');
  else if (ev.type === 'shoot' && b.selection === 'shooter_survives') won = ev.fired === false;
  else if (ev.type === 'shoot' && b.selection === 'shooter_dies') won = ev.fired === true;
  if (won === null) return;
  if (won) win(b, b.stake * b.odds); else lose(b);
  settled.push(b);
}

function onMatchEnd(matchId, state, settled) {
  const book = ensure(matchId);
  for (const b of book) {
    if (b.status !== 'open') continue;
    if (b.kind === 'parlay') {
      if (state.winnerId === ACCOUNT) win(b, b.stake * currentOdds(b));
      else lose(b);
    } else if (b.kind === 'insurance') {
      // Never triggered (you weren't shot) -> premium kept by house.
      lose(b);
    } else {
      // Side bet whose trigger never occurred -> void & refund stake.
      b.status = 'void'; b.payout = b.stake; wallet.credit(ACCOUNT, b.stake);
    }
    settled.push(b);
  }
}

// --- progressive jackpot ---------------------------------------------------
// Award if "you" win without ever pulling the trigger. Returns an event or null.
export function resolveJackpot(state) {
  if (state.winnerId !== ACCOUNT) return null;
  const you = state.players.find((p) => p.id === ACCOUNT);
  if (!you || you.revolver.pulls > 0) return null;
  const amount = round2(jackpot);
  wallet.credit(ACCOUNT, amount);
  jackpot = B().jackpot.seed;
  return { type: 'jackpot_win', playerId: ACCOUNT, amount };
}

export function disposeMatch(matchId) { books.delete(matchId); }

function win(b, amount) { b.status = 'won'; b.payout = round2(amount); wallet.credit(ACCOUNT, b.payout); }
function lose(b) { b.status = 'lost'; b.payout = 0; }
function round2(n) { return Math.round(n * 100) / 100; }
function badRequest(m) { const e = new Error(m); e.statusCode = 400; return e; }
function notFound(m) { const e = new Error(m); e.statusCode = 404; return e; }
