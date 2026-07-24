// End-to-end sanity check with no network: drives the store directly.
// Run: npm run smoke
import assert from 'node:assert';
import * as store from '../src/store.js';
import * as wallet from '../src/betting/wallet.js';

let passed = 0;
const ok = (label) => { console.log('  ✓ ' + label); passed++; };

// --- PvP match plays to completion deterministically from a seed ---
{
  wallet.resetWallet('you'); wallet.resetWallet('bot1'); wallet.resetWallet('bot2');
  let view = store.createMatch({ bots: 2, buyIn: 100, seed: 'smoke-seed-1' });
  assert.equal(view.players.length, 3, 'three seats');
  assert.equal(view.pot, 300, 'pot = buyIn * seats');
  ok('match created, buy-ins collected');

  // Auto-play the human with the first legal action until the match ends.
  let guard = 0;
  while (view.status === 'active' && guard++ < 500) {
    if (view.turnPlayerId !== 'you') { view = store.getMatch(view.id); continue; }
    const action = view.legalActions.includes('play')
      ? { type: 'play', cardIndices: [0] }
      : { type: 'challenge' };
    view = store.actOnMatch(view.id, 'you', action);
  }
  assert.equal(view.status, 'finished', 'match finishes');
  assert.ok(view.winnerId, 'has a winner');
  ok('match played to completion, winner = ' + view.winnerId);

  const s = store.matchSettlement(view.id);
  assert.equal(s.commission, 15, '5% rake on 300 pot');
  assert.equal(s.prize, 285, 'winner prize after rake');
  ok('settlement: pot 300, rake 15, prize 285');

  const audit = store.matchAudit(view.id);
  assert.ok(audit.draws.length > 0, 'rng draws recorded');
  ok('audit log present (' + audit.draws.length + ' rng draws)');

  // Determinism: same seed -> same winner.
  wallet.resetWallet('you'); wallet.resetWallet('bot1'); wallet.resetWallet('bot2');
  let v2 = store.createMatch({ bots: 2, buyIn: 0, seed: 'smoke-seed-1' });
  let g2 = 0;
  while (v2.status === 'active' && g2++ < 500) {
    if (v2.turnPlayerId !== 'you') { v2 = store.getMatch(v2.id); continue; }
    const a = v2.legalActions.includes('play') ? { type: 'play', cardIndices: [0] } : { type: 'challenge' };
    v2 = store.actOnMatch(v2.id, 'you', a);
  }
  assert.equal(v2.winnerId, view.winnerId, 'deterministic from seed');
  ok('same seed reproduces same outcome');
}

// --- Ladder cash-out path ---
{
  wallet.resetWallet('you', 1000);
  let l = store.createLadder({ account: 'you', bet: 100, seed: 'ladder-1' });
  assert.equal(wallet.getBalance('you'), 900, 'bet debited');
  l = store.ladderAdvance(l.id);
  if (l.status === 'active') {
    const cashed = store.cashOutLadder(l.id);
    assert.equal(cashed.status, 'cashed_out', 'cashed out');
    assert.ok(cashed.payout > 0, 'positive payout');
    ok('ladder advance + cashout works (payout ' + cashed.payout + ')');
  } else {
    ok('ladder busted on first round (valid outcome)');
  }
}

console.log(`\n${passed} checks passed ✅\n`);
