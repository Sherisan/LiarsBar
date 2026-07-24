import { useCallback, useEffect, useState } from 'react';
import { api } from './api';
import type { GameInfo } from './types';
import { TopBar } from './components/TopBar';
import { Tabs } from './components/Tabs';
import { MatchPanel } from './components/MatchPanel';
import { LadderPanel } from './components/LadderPanel';

export default function App() {
  const [info, setInfo] = useState<GameInfo | null>(null);
  const [balance, setBalance] = useState<number | null>(null);
  const [currency, setCurrency] = useState('CR');
  const [jackpot, setJackpot] = useState(0);
  const [tab, setTab] = useState<'pvp' | 'ladder'>('pvp');
  const [error, setError] = useState<string | null>(null);

  const refreshWallet = useCallback(async () => {
    try {
      const w = await api.wallet('you');
      setBalance(w.balance); setCurrency(w.currency);
    } catch (e) { setError((e as Error).message); }
  }, []);

  useEffect(() => {
    api.info().then((i) => { setInfo(i); setJackpot(i.jackpot); }).catch((e) => setError((e as Error).message));
    refreshWallet();
  }, [refreshWallet]);

  return (
    <div className="app">
      <TopBar
        balance={balance}
        currency={currency}
        jackpot={jackpot}
        onReset={async () => { await api.resetWallet('you'); refreshWallet(); }}
      />

      {info && !info.rng.certified && (
        <div className="banner">⚠️ Demo RNG — seeded &amp; auditable, not for real-money play.</div>
      )}
      {error && <div className="banner error" onClick={() => setError(null)}>{error} (dismiss)</div>}

      <Tabs tab={tab} onChange={setTab} />

      {tab === 'pvp'
        ? <MatchPanel catalogue={info?.catalogue ?? null} onWalletChange={refreshWallet} onJackpot={setJackpot} />
        : <LadderPanel info={info} currency={currency} onWalletChange={refreshWallet} />}

      <footer>
        Demo build · RNG seeded &amp; auditable · swap in a certified RNG before real-money use.
        {info && <> · backend RNG: <code>{info.rng.active}</code></>}
      </footer>
    </div>
  );
}
