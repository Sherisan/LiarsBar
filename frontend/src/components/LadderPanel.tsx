import { useState } from 'react';
import { api } from '../api';
import type { GameInfo, LadderView } from '../types';

interface Props {
  info: GameInfo | null;
  currency: string;
  onWalletChange: () => void;
}

export function LadderPanel({ info, currency, onWalletChange }: Props) {
  const [bet, setBet] = useState(20);
  const [seed, setSeed] = useState('');
  const [ladder, setLadder] = useState<LadderView | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const over = ladder ? ladder.status !== 'active' : true;

  async function guard(fn: () => Promise<void>) {
    setBusy(true); setError(null);
    try { await fn(); } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }

  const start = () => guard(async () => {
    const l = await api.createLadder({ bet, seed: seed || undefined });
    setLadder(l); onWalletChange();
  });
  const advance = () => guard(async () => {
    if (!ladder) return;
    setLadder(await api.ladderAdvance(ladder.id)); onWalletChange();
  });
  const cashout = () => guard(async () => {
    if (!ladder) return;
    setLadder(await api.ladderCashout(ladder.id)); onWalletChange();
  });

  return (
    <section className="panel">
      <div className="controls">
        <label>Bet
          <input type="number" min={1} value={bet} onChange={(e) => setBet(Number(e.target.value))} />
        </label>
        <label>Seed
          <input type="text" placeholder="(random)" value={seed} onChange={(e) => setSeed(e.target.value)} />
        </label>
        <button className="primary" onClick={start} disabled={busy}>Place bet</button>
      </div>

      {info && (
        <p className="muted small">
          Demo house edge: each round survives with {Math.round(info.ladder.surviveProb * 100)}% chance ·
          constant RTP ≈ {Math.round((info.ladder.rtpByLevel[0] ?? 0) * 100)}% at every cash-out.
        </p>
      )}
      {error && <div className="inline-error">{error}</div>}

      {ladder && (
        <div className="ladderbox">
          <div className="ladder-rungs">
            {(info?.ladder.multipliers ?? []).map((m, i) => {
              const reached = ladder.level >= i;
              const current = ladder.level === i;
              return (
                <div key={i} className={`rung${reached ? ' reached' : ''}${current ? ' current' : ''}`}>
                  <span className="rung-lvl">L{i + 1}</span>
                  <span className="rung-mult">{m.toFixed(2)}×</span>
                </div>
              );
            })}
          </div>

          <div className="ladder-stats">
            <Stat label="Level" value={ladder.level < 0 ? '0' : String(ladder.level + 1)} />
            <Stat label="Multiplier" value={`${ladder.multiplier.toFixed(2)}×`} />
            <Stat label="Cash-out value" value={(ladder.bet * ladder.multiplier).toFixed(2)} />
            <Stat label="RTP if cash now" value={ladder.rtpIfCashNow != null ? `${(ladder.rtpIfCashNow * 100).toFixed(1)}%` : '—'} />
          </div>

          <div className="actions">
            <button className="primary" onClick={advance} disabled={over || busy}>Risk next round</button>
            <button className="warn" onClick={cashout} disabled={over || busy || ladder.level < 0}>Cash out</button>
          </div>

          <p className="lresult">
            {ladder.status === 'busted' && '💥 Busted — bet lost.'}
            {ladder.status === 'cashed_out' && `💰 Cashed out for ${ladder.payout} ${currency}.`}
            {ladder.status === 'active' && ladder.nextLevel &&
              `Next round pays ${ladder.nextLevel.multiplier.toFixed(2)}× if you survive (${Math.round(ladder.surviveProb * 100)}% chance).`}
          </p>
        </div>
      )}
    </section>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="ladder-stat">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}
