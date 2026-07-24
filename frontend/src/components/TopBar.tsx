import { CountUp } from './CountUp';
import { soundSupported, isSoundEnabled, setSoundEnabled } from '../sfx';
import { useState } from 'react';

interface Props {
  balance: number | null;
  currency: string;
  jackpot: number;
  onReset: () => void;
}

export function TopBar({ balance, currency, jackpot, onReset }: Props) {
  const [sound, setSound] = useState(isSoundEnabled());
  function toggle() { const n = !sound; setSound(n); setSoundEnabled(n); }

  return (
    <header className="topbar">
      <div className="brand">
        <span className="brand-mark">♣</span>
        <span className="brand-name">LIAR'S <em>BAR</em></span>
      </div>

      <div className="jackpot-pill" title="Progressive perfect-game jackpot">
        <span className="jp-label">JACKPOT</span>
        <CountUp className="jp-value" value={jackpot} /> <span className="jp-cur">{currency}</span>
      </div>

      <div className="topbar-right">
        {soundSupported() && (
          <button className="icon-btn" onClick={toggle} title="Toggle sound & voice">
            {sound ? '🔊' : '🔇'}
          </button>
        )}
        <div className="balance-pill">
          <span className="bal-label">Balance</span>
          <CountUp className="bal-value" value={balance ?? 0} /> <span className="bal-cur">{currency}</span>
          <button className="ghost" onClick={onReset}>reset</button>
        </div>
      </div>
    </header>
  );
}
