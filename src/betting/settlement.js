import { config } from '../config.js';

// Pure betting math, kept separate from game logic so the economic model can be
// tuned or audited independently.

// PvP table: every seat buys in, the operator takes a rake, the winner takes
// the remaining pot. Returns a settlement breakdown (no side effects).
export function settlePvp({ buyIn, playerIds, winnerId, rake = config.betting.rake }) {
  const pot = buyIn * playerIds.length;
  const commission = round2(pot * rake);
  const prize = round2(pot - commission);
  return {
    currency: config.betting.currency,
    buyIn,
    seats: playerIds.length,
    pot,
    rake,
    commission,
    prize,
    winnerId,
    payouts: winnerId ? [{ accountId: winnerId, amount: prize }] : [],
  };
}

// PvH "ladder" mode: the demo casino game referenced in the design notes.
// Each survived round advances a multiplier; the player may cash out any time.
// Win probabilities are configurable so the house edge / RTP is explicit.
//
// Default demo odds below yield ~95% RTP (≈5% house edge). These are DEMO
// numbers — a certified build would lock and independently verify them.
export const LADDER = {
  // Probability the player survives each step (independent demo model).
  surviveProb: Number(process.env.LADDER_SURVIVE_PROB) || 0.78,
  multipliers: config.betting.ladderMultipliers,
};

export function ladderStep(level) {
  // level is 0-based: the multiplier you'd hold after surviving (level+1) rounds.
  const m = LADDER.multipliers[Math.min(level, LADDER.multipliers.length - 1)];
  return { level, multiplier: m, surviveProb: LADDER.surviveProb };
}

// Theoretical RTP of the ladder if a player always advances to a fixed target
// level — useful for surfacing the configured house edge in the API.
export function ladderRtp(targetLevel) {
  const t = Math.min(targetLevel, LADDER.multipliers.length - 1);
  const pReach = Math.pow(LADDER.surviveProb, t + 1);
  return round4(pReach * LADDER.multipliers[t]);
}

function round2(n) { return Math.round(n * 100) / 100; }
function round4(n) { return Math.round(n * 10000) / 10000; }

export default { settlePvp, ladderStep, ladderRtp, LADDER };
