import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import type { BetCatalogue, Bet, MatchView } from '../types';

interface Props {
  match: MatchView;
  catalogue: BetCatalogue | null;
  busy: boolean;
  onPlace: (kind: string, stake: number, selection?: string) => void;
  onCashout: (betId: string) => void;
}

export function BetSlip({ match, catalogue, busy, onPlace, onCashout }: Props) {
  const [stake, setStake] = useState(20);
  const active = match.status === 'active';
  const openParlay = match.bets.find((b) => b.kind === 'parlay' && b.status === 'open');
  const openInsurance = match.bets.find((b) => b.kind === 'insurance' && b.status === 'open');

  const place = (kind: string, selection?: string) => onPlace(kind, stake, selection);

  return (
    <aside className="betslip">
      <div className="betslip-head">
        <h3>Bet Slip</h3>
        <div className="stake-row">
          <span>Stake</span>
          <div className="stepper">
            <button onClick={() => setStake((s) => Math.max(1, s - 10))}>–</button>
            <input type="number" min={1} value={stake} onChange={(e) => setStake(Math.max(1, Number(e.target.value)))} />
            <button onClick={() => setStake((s) => s + 10)}>+</button>
          </div>
        </div>
        <div className="quick-stakes">
          {[10, 25, 50, 100].map((v) => (
            <button key={v} className={stake === v ? 'chip on' : 'chip'} onClick={() => setStake(v)}>{v}</button>
          ))}
        </div>
      </div>

      <div className="bet-section">
        <div className="bet-section-title">Side bets <span className="muted">· resolve next event</span></div>
        <div className="sidebet-grid">
          {catalogue?.side.map((s) => (
            <button key={s.selection} className="sidebet" disabled={!active || busy} onClick={() => place('side', s.selection)}>
              <span className="sb-label">{s.label}</span>
              <span className="sb-odds">{s.odds.toFixed(2)}×</span>
            </button>
          ))}
        </div>
      </div>

      <div className="bet-section">
        <div className="bet-section-title">Survival parlay</div>
        {openParlay ? (
          <div className="parlay-live">
            <div>
              Riding · <strong>{openParlay.potential?.toFixed(2)}</strong>
              <span className="muted"> potential</span>
            </div>
            <button className="cashout" disabled={busy} onClick={() => onCashout(openParlay.id)}>Cash out</button>
          </div>
        ) : (
          <button className="wide-bet" disabled={!active || busy} onClick={() => place('parlay')}>
            Stake you survive — <strong>{catalogue?.parlay.roundMultiplier}×</strong> / round
          </button>
        )}
      </div>

      <div className="bet-section">
        <div className="bet-section-title">Roulette insurance</div>
        <button className="wide-bet" disabled={!active || busy || !!openInsurance} onClick={() => place('insurance')}>
          {openInsurance ? 'Insured ✓' : <>Pay premium — refund <strong>{catalogue?.insurance.payout}×</strong> if you're out</>}
        </button>
      </div>

      <div className="bet-section open-bets">
        <div className="bet-section-title">Your bets</div>
        {match.bets.length === 0 && <div className="muted small">No bets yet — pick one above.</div>}
        <AnimatePresence initial={false}>
          {match.bets.slice().reverse().map((b) => (
            <motion.div
              key={b.id}
              className={`slip slip-${b.status}`}
              initial={{ opacity: 0, x: 30 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0 }}
              layout
            >
              <div className="slip-main">
                <span className="slip-label">{betLabel(b)}</span>
                <span className={`slip-status ${b.status}`}>{statusText(b)}</span>
              </div>
              <div className="slip-meta">
                <span>{b.stake} @ {b.odds.toFixed(2)}×</span>
                <span>{b.status === 'open' ? `→ ${b.potential?.toFixed(2)}` : b.status === 'won' || b.status === 'void' ? `+${b.payout}` : '—'}</span>
              </div>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </aside>
  );
}

function betLabel(b: Bet) {
  if (b.kind === 'parlay') return 'Survival parlay';
  if (b.kind === 'insurance') return 'Roulette insurance';
  return b.label;
}
function statusText(b: Bet) {
  return { open: 'live', won: 'won', lost: 'lost', void: 'void' }[b.status];
}
