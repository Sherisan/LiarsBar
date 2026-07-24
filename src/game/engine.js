import { RANKS, buildDeck, satisfies } from './cards.js';
import { newRevolver, pullTrigger } from './roulette.js';
import { config } from '../config.js';

// ---------------------------------------------------------------------------
// Liar's Deck engine — a turn-based state machine.
//
// All randomness flows through the injected `rng` (an RngProvider), so a match
// is fully reproducible from its seed and every draw is auditable.
//
// State shape (see createMatch): players[], tableRank, turnIndex, lastPlay, ...
// The engine is transport-agnostic: the HTTP layer calls act()/view() only.
// ---------------------------------------------------------------------------

export function createMatch(rng, { players, buyIn = 0 }) {
  const ps = players.map((p, i) => ({
    id: p.id,
    name: p.name || `Player ${i + 1}`,
    isBot: Boolean(p.isBot),
    alive: true,
    hand: [],
    revolver: newRevolver(rng, config.game.rouletteChambers),
    eliminatedAt: null,
  }));

  const state = {
    id: 'm_' + Math.random().toString(36).slice(2, 10),
    seed: rng.seed,
    status: 'active', // 'active' | 'finished'
    round: 0,
    tableRank: null,
    turnIndex: 0,
    lastPlay: null, // { playerIndex, cards:[...], count, claimRank }
    players: ps,
    winnerId: null,
    buyIn,
    pot: 0,
    log: [],
  };

  startRound(state, rng);
  return state;
}

function aliveIndices(state) {
  return state.players.map((p, i) => (p.alive ? i : -1)).filter((i) => i >= 0);
}

function nextAlive(state, fromIndex) {
  const n = state.players.length;
  for (let step = 1; step <= n; step++) {
    const idx = (fromIndex + step) % n;
    if (state.players[idx].alive) return idx;
  }
  return fromIndex;
}

export function startRound(state, rng, startIndex = null) {
  state.round += 1;
  state.tableRank = rng.pick(RANKS);
  state.lastPlay = null;

  // Fresh shuffled deck, deal to living players only.
  const deck = rng.shuffle(buildDeck());
  for (const p of state.players) p.hand = [];
  const living = aliveIndices(state);
  for (let n = 0; n < config.game.handSize; n++) {
    for (const idx of living) {
      if (deck.length) state.players[idx].hand.push(deck.pop());
    }
  }

  state.turnIndex = startIndex != null && state.players[startIndex].alive
    ? startIndex
    : living[0];

  state.log.push({
    type: 'round_start',
    round: state.round,
    tableRank: state.tableRank,
    startingPlayer: state.players[state.turnIndex].id,
  });
}

// What can the player whose turn it is legally do right now?
export function legalActions(state) {
  if (state.status !== 'active') return [];
  const p = state.players[state.turnIndex];
  const actions = [];
  if (p.hand.length > 0) actions.push('play');
  if (state.lastPlay && state.lastPlay.playerIndex !== state.turnIndex) actions.push('challenge');
  // If you have no cards you are forced to challenge the previous play.
  if (actions.length === 0 && state.lastPlay) actions.push('challenge');
  return actions;
}

// Apply a single action by `playerId`. Returns a list of events.
// action = { type: 'play', cardIndices: number[] } | { type: 'challenge' }
export function act(state, rng, playerId, action) {
  if (state.status !== 'active') throw badRequest('Match is already finished.');
  const idx = state.players.findIndex((p) => p.id === playerId);
  if (idx < 0) throw badRequest('Unknown player.');
  if (idx !== state.turnIndex) throw badRequest('It is not your turn.');

  const legal = legalActions(state);
  if (!legal.includes(action.type)) {
    throw badRequest(`Illegal action "${action.type}". Legal: ${legal.join(', ') || 'none'}.`);
  }

  if (action.type === 'play') return doPlay(state, rng, idx, action);
  if (action.type === 'challenge') return doChallenge(state, rng, idx);
  throw badRequest('Unknown action type.');
}

function doPlay(state, rng, idx, action) {
  const player = state.players[idx];
  const indices = Array.isArray(action.cardIndices) ? action.cardIndices : [];
  if (indices.length < 1 || indices.length > 3) {
    throw badRequest('You must play between 1 and 3 cards.');
  }
  const uniq = new Set(indices);
  if (uniq.size !== indices.length) throw badRequest('Duplicate card indices.');
  for (const i of indices) {
    if (!Number.isInteger(i) || i < 0 || i >= player.hand.length) {
      throw badRequest(`Card index ${i} out of range.`);
    }
  }

  // Remove the chosen cards (claim is implicitly the table rank).
  const sorted = [...indices].sort((a, b) => b - a);
  const cards = sorted.map((i) => player.hand.splice(i, 1)[0]).reverse();

  state.lastPlay = {
    playerIndex: idx,
    cards,
    count: cards.length,
    claimRank: state.tableRank,
  };
  const events = [{
    type: 'play',
    playerId: player.id,
    count: cards.length,
    claimRank: state.tableRank,
    remaining: player.hand.length,
  }];
  state.log.push(events[0]);

  state.turnIndex = nextAlive(state, idx);
  return events;
}

function doChallenge(state, rng, challengerIdx) {
  const lp = state.lastPlay;
  const challenger = state.players[challengerIdx];
  const accused = state.players[lp.playerIndex];

  const truthful = lp.cards.every((c) => satisfies(c, lp.claimRank));
  const events = [{
    type: 'challenge',
    challengerId: challenger.id,
    accusedId: accused.id,
  }, {
    type: 'reveal',
    accusedId: accused.id,
    cards: lp.cards,
    claimRank: lp.claimRank,
    truthful,
  }];

  // Liar shoots if the play was a bluff; otherwise the challenger shoots.
  const shooterIdx = truthful ? challengerIdx : lp.playerIndex;
  const shooter = state.players[shooterIdx];
  const { fired, chance } = pullTrigger(shooter.revolver);

  const shootEvent = {
    type: 'shoot',
    shooterId: shooter.id,
    reason: truthful ? 'false_accusation' : 'caught_bluffing',
    chance: round4(chance),
    pulls: shooter.revolver.pulls,
    fired,
  };
  events.push(shootEvent);
  state.log.push(...events);

  if (fired) {
    shooter.alive = false;
    shooter.eliminatedAt = state.round;
    events.push({ type: 'eliminated', playerId: shooter.id });
    state.log.push(events[events.length - 1]);
  }

  // Resolve round outcome.
  const survivors = aliveIndices(state);
  if (survivors.length <= 1) {
    state.status = 'finished';
    state.winnerId = survivors.length === 1 ? state.players[survivors[0]].id : null;
    events.push({ type: 'match_end', winnerId: state.winnerId });
    state.log.push(events[events.length - 1]);
    return events;
  }

  events.push({ type: 'round_end', round: state.round });
  state.log.push(events[events.length - 1]);

  // Next round starts with the duel survivor (or the next living player).
  const nextStarter = shooter.alive ? shooterIdx : nextAlive(state, shooterIdx);
  startRound(state, rng, nextStarter);
  return events;
}

// --- Bots ------------------------------------------------------------------
// Simple, fully RNG-driven heuristic opponents so a single human can play a
// complete match in the demo. All randomness uses the audited rng stream.

export function botAction(state, rng) {
  const idx = state.turnIndex;
  const bot = state.players[idx];
  const legal = legalActions(state);

  // Forced challenge (no cards left to play).
  if (!legal.includes('play')) return { type: 'challenge' };

  if (legal.includes('challenge')) {
    const lp = state.lastPlay;
    // Heuristic suspicion: bigger claims are likelier to be bluffs; holding many
    // of the table rank yourself makes the opponent's claim less credible.
    const myMatches = bot.hand.filter((c) => satisfies(c, state.tableRank)).length;
    let suspicion = 0.18 + 0.12 * (lp.count - 1) + 0.05 * Math.max(0, myMatches - 1);
    // Get more trigger-shy as your own revolver fills up.
    suspicion -= 0.04 * bot.revolver.pulls;
    suspicion = Math.max(0.04, Math.min(0.85, suspicion));
    if (rng.chance(suspicion)) return { type: 'challenge' };
  }

  // Otherwise play. Prefer truthful cards; bluff when short on matches.
  const matchIdx = [];
  const offIdx = [];
  bot.hand.forEach((c, i) => (satisfies(c, state.tableRank) ? matchIdx : offIdx).push(i));

  let pool = matchIdx.length > 0 ? matchIdx : offIdx; // bluff only if forced
  // Occasionally bluff even when holding matches, to stay unpredictable.
  if (matchIdx.length > 0 && offIdx.length > 0 && rng.chance(0.2)) pool = offIdx;

  const maxPlay = Math.min(3, pool.length);
  const count = rng.int(1, maxPlay);
  const cardIndices = rng.shuffle([...pool]).slice(0, count);
  return { type: 'play', cardIndices };
}

// Drive the match forward while it's a bot's turn. Returns accumulated events.
export function advanceBots(state, rng, max = 200) {
  const events = [];
  let guard = 0;
  while (state.status === 'active' && state.players[state.turnIndex].isBot && guard++ < max) {
    const action = botAction(state, rng);
    events.push(...act(state, rng, state.players[state.turnIndex].id, action));
  }
  return events;
}

// --- Views -----------------------------------------------------------------
// Redacted state for a given viewer. Face-down plays and opponents' hands are
// never exposed until a challenge reveals them.
export function view(state, viewerId = null) {
  return {
    id: state.id,
    status: state.status,
    round: state.round,
    tableRank: state.tableRank,
    turnPlayerId: state.status === 'active' ? state.players[state.turnIndex].id : null,
    legalActions: state.status === 'active' ? legalActions(state) : [],
    winnerId: state.winnerId,
    pot: state.pot,
    buyIn: state.buyIn,
    lastPlay: state.lastPlay
      ? { playerId: state.players[state.lastPlay.playerIndex].id, count: state.lastPlay.count, claimRank: state.lastPlay.claimRank }
      : null,
    players: state.players.map((p) => ({
      id: p.id,
      name: p.name,
      isBot: p.isBot,
      alive: p.alive,
      cardCount: p.hand.length,
      pulls: p.revolver.pulls,
      // Reveal a hand only to its owner.
      hand: viewerId && p.id === viewerId ? p.hand : undefined,
    })),
    recent: state.log.slice(-12),
  };
}

function badRequest(message) {
  const e = new Error(message);
  e.statusCode = 400;
  return e;
}

function round4(n) {
  return Math.round(n * 10000) / 10000;
}

export default { createMatch, act, advanceBots, view, legalActions, botAction, startRound };
