import { useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { api } from '../api';
import type { MatchView, Settlement, GameEvent, BetCatalogue } from '../types';
import { Seat, type SeatDir } from './Seat';
import { CenterPile, type PileState } from './CenterPile';
import { TableEmblem } from './TableEmblem';
import { PlayingCard } from './PlayingCard';
import { EventLog } from './EventLog';
import { BetSlip } from './BetSlip';
import { RevolverOverlay, type Shot } from './RevolverOverlay';
import { PixiStage, type PixiHandle } from '../pixi/PixiStage';
import { speak, cancelSpeech, numWord } from '../voice';
import { sfxCardFlick, sfxClick, sfxGunshot, sfxChip, sfxWin } from '../sfx';

interface Props {
  catalogue: BetCatalogue | null;
  onWalletChange: () => void;
  onJackpot: (v: number) => void;
}

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function MatchPanel({ catalogue, onWalletChange, onJackpot }: Props) {
  const [bots, setBots] = useState(2);
  const [buyIn, setBuyIn] = useState(100);
  const [seed, setSeed] = useState('');
  const [match, setMatch] = useState<MatchView | null>(null);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [settlement, setSettlement] = useState<Settlement | null>(null);
  const [pile, setPile] = useState<PileState | null>(null);
  const [bubbles, setBubbles] = useState<Record<string, string>>({});
  const [shot, setShot] = useState<Shot | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const genRef = useRef(0);
  const lastKeyRef = useRef<string | null>(null);
  const pileKeyRef = useRef(0);
  const shotKeyRef = useRef(0);
  const pixiRef = useRef<PixiHandle>(null);

  const chambers = 6;
  const me = match?.players.find((p) => p.id === 'you');
  const myTurn = match?.status === 'active' && match.turnPlayerId === 'you';
  const canPlay = !!myTurn && match!.legalActions.includes('play');
  const canChallenge = !!myTurn && match!.legalActions.includes('challenge');

  const seatDirs = useMemo<Record<string, SeatDir>>(() => {
    const map: Record<string, SeatDir> = {};
    if (!match) return map;
    const others = match.players.filter((p) => p.id !== 'you');
    map['you'] = 'bottom';
    const slots: SeatDir[] = others.length <= 1 ? ['top'] : others.length === 2 ? ['left', 'right'] : ['left', 'top', 'right'];
    others.forEach((p, i) => (map[p.id] = slots[i] ?? 'top'));
    return map;
  }, [match]);

  const nameOf = (v: MatchView, id?: string | null) => v.players.find((p) => p.id === id)?.name ?? id ?? 'someone';
  const idxOf = (v: MatchView, id?: string | null) => Math.max(0, v.players.findIndex((p) => p.id === id));

  async function guard(fn: () => Promise<void>) {
    setBusy(true); setError(null);
    try { await fn(); } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }

  // --- narration: turn fresh events into bubbles + voice + sfx + effects ---
  function present(ev: GameEvent, v: MatchView) {
    const e = ev as Record<string, any>;
    switch (ev.type) {
      case 'round_start':
        setBubbles({}); setPile(null); setShot(null);
        speak(`New round. The card is ${e.tableRank}.`, 0);
        break;
      case 'play': {
        const dir = seatDirs[e.playerId] ?? 'top';
        setPile({ count: e.count, dir, animKey: ++pileKeyRef.current, claimRank: e.claimRank });
        setBubbles({ [e.playerId]: `${e.count} × ${e.claimRank}` });
        sfxCardFlick();
        speak(`${nameOf(v, e.playerId)} plays ${numWord(e.count)} ${e.claimRank}${e.count > 1 ? 's' : ''}.`, idxOf(v, e.playerId));
        break;
      }
      case 'challenge':
        setBubbles({ [e.challengerId]: 'Liar! 👁️' });
        speak(`${nameOf(v, e.challengerId)} calls liar on ${nameOf(v, e.accusedId)}!`, idxOf(v, e.challengerId));
        break;
      case 'reveal':
        setPile((p) => p
          ? { ...p, reveal: e.cards as string[] }
          : { count: (e.cards as string[]).length, dir: 'top', animKey: ++pileKeyRef.current, reveal: e.cards as string[] });
        break;
      case 'shoot': {
        const key = ++shotKeyRef.current;
        setShot({ key, fired: !!e.fired, shooter: nameOf(v, e.shooterId) });
        setBubbles({ [e.shooterId]: e.fired ? '💥 BANG!' : '· click ·' });
        if (e.fired) { sfxGunshot(); pixiRef.current?.burst(0.5, 0.5); }
        else { sfxClick(); }
        speak(e.fired ? `Bang! ${nameOf(v, e.shooterId)} is out.` : `Click. ${nameOf(v, e.shooterId)} survives.`, idxOf(v, e.shooterId));
        setTimeout(() => setShot((s) => (s && s.key === key ? null : s)), 1400);
        break;
      }
      case 'match_end':
        setBubbles({});
        if (e.winnerId === 'you') sfxWin();
        speak(`${nameOf(v, e.winnerId)} wins the table.`, 0);
        break;
      case 'jackpot_win':
        sfxWin();
        speak(`Jackpot! ${e.amount} chips.`, 0);
        break;
      default:
        break;
    }
  }

  async function narrate(events: GameEvent[], v: MatchView) {
    const gen = ++genRef.current;
    cancelSpeech();
    for (const ev of events) {
      if (gen !== genRef.current) return;
      present(ev, v);
      await delay(ev.type === 'round_start' ? 900 : ev.type === 'reveal' ? 1100 : 1500);
    }
    if (gen === genRef.current) { await delay(1400); if (gen === genRef.current) setBubbles({}); }
  }

  function applyView(v: MatchView, { fresh = false, narrateEvents = true } = {}) {
    setMatch(v);
    onWalletChange();
    onJackpot(v.jackpot);
    if (v.status === 'finished') loadSettlement(v.id);
    if (!narrateEvents) return;

    const evs = v.recent ?? [];
    let start = 0;
    if (!fresh && lastKeyRef.current) {
      for (let i = evs.length - 1; i >= 0; i--) { if (JSON.stringify(evs[i]) === lastKeyRef.current) { start = i + 1; break; } }
    }
    if (evs.length) lastKeyRef.current = JSON.stringify(evs[evs.length - 1]);
    narrate(evs.slice(start), v);
  }

  async function loadSettlement(id: string) {
    try { setSettlement(await api.settlement(id)); } catch { /* free game */ }
  }

  const newMatch = () => guard(async () => {
    genRef.current++; cancelSpeech();
    setSettlement(null); setSelected(new Set()); setBubbles({}); setPile(null); setShot(null);
    lastKeyRef.current = null;
    const v = await api.createMatch({ bots, buyIn, seed: seed || undefined });
    applyView(v, { fresh: true });
  });

  function toggleCard(i: number) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(i)) next.delete(i); else if (next.size < 3) next.add(i);
      return next;
    });
  }

  const play = () => guard(async () => {
    if (!match) return;
    const v = await api.act(match.id, { type: 'play', cardIndices: [...selected] });
    setSelected(new Set());
    applyView(v);
  });

  const challenge = () => guard(async () => {
    if (!match) return;
    const v = await api.act(match.id, { type: 'challenge' });
    setSelected(new Set());
    applyView(v);
  });

  const placeBet = (kind: string, stake: number, selection?: string) => guard(async () => {
    if (!match) return;
    await api.placeBet(match.id, { kind, selection, stake });
    sfxChip();
    const v = await api.getMatch(match.id);
    applyView(v, { narrateEvents: false });
  });

  const cashoutBet = (betId: string) => guard(async () => {
    if (!match) return;
    await api.cashoutBet(match.id, betId);
    sfxChip();
    const v = await api.getMatch(match.id);
    applyView(v, { narrateEvents: false });
  });

  return (
    <section className="match-panel">
      <div className="controls">
        <label>Bots
          <input type="number" min={1} max={3} value={bots} onChange={(e) => setBots(Number(e.target.value))} />
        </label>
        <label>Buy-in
          <input type="number" min={0} value={buyIn} onChange={(e) => setBuyIn(Number(e.target.value))} />
        </label>
        <label>Seed
          <input type="text" placeholder="(random)" value={seed} onChange={(e) => setSeed(e.target.value)} />
        </label>
        <button className="primary" onClick={newMatch} disabled={busy}>Deal new match</button>
      </div>

      {error && <div className="inline-error">{error}</div>}

      {match && (
        <div className="stage-grid">
          <div className="stage">
            <div className="roundbar">
              <span>Round <strong>{match.round}</strong></span>
              <span>Table card <strong className="rank">{match.tableRank ?? '–'}</strong></span>
              <span>Pot <strong>{match.pot}</strong></span>
              <span className={`status ${match.status}`}>{match.status}</span>
            </div>

            <div className="felt-wrap">
              <PixiStage ref={pixiRef} className="pixi-stage" />
              <div className="felt">
                <TableEmblem />
                {match.players.map((p) => (
                  <Seat
                    key={p.id}
                    player={p}
                    dir={seatDirs[p.id] ?? 'top'}
                    isTurn={p.id === match.turnPlayerId}
                    isWinner={match.status === 'finished' && p.id === match.winnerId}
                    chambers={chambers}
                    seatIndex={match.players.findIndex((x) => x.id === p.id)}
                    bubble={bubbles[p.id]}
                  />
                ))}
                <div className="felt-center"><CenterPile pile={pile} /></div>
                <RevolverOverlay shot={shot} />
              </div>
            </div>

            <div className="claim">
              {match.status === 'finished'
                ? <strong>{match.winnerId === 'you' ? '🏆 You win!' : `${nameOf(match, match.winnerId)} wins.`}</strong>
                : myTurn
                  ? <>Your turn — play 1–3 cards as “<strong className="rank">{match.tableRank}</strong>”, or call the last play a lie.</>
                  : <>Waiting for <strong>{nameOf(match, match.turnPlayerId)}</strong>…</>}
            </div>

            <div className="hand-area">
              <div className="hand-label">Your hand</div>
              <div className="hand">
                <AnimatePresence mode="popLayout">
                  {me?.hand?.length
                    ? me.hand.map((c, i) => (
                      <motion.div
                        key={`${match.round}-${i}-${c}`}
                        layout
                        initial={{ y: 60, opacity: 0, rotate: -8 }}
                        animate={{ y: 0, opacity: 1, rotate: 0 }}
                        exit={{ y: -40, opacity: 0 }}
                        transition={{ type: 'spring', stiffness: 300, damping: 22, delay: i * 0.06 }}
                      >
                        <PlayingCard card={c} selected={selected.has(i)} onClick={() => myTurn && toggleCard(i)} />
                      </motion.div>
                    ))
                    : <span className="muted">No cards in hand.</span>}
                </AnimatePresence>
              </div>
              <div className="actions">
                <button className="primary" disabled={!canPlay || busy || selected.size < 1 || selected.size > 3} onClick={play}>
                  Play selected ({selected.size})
                </button>
                <button className="danger" disabled={!canChallenge || busy} onClick={challenge}>
                  Call Liar!
                </button>
              </div>
            </div>

            {match.status === 'finished' && (
              <div className="settlement">
                <h3>{match.winnerId === 'you' ? '🏆 You win the pot!' : 'Match over'}</h3>
                {settlement && settlement.pot
                  ? <p>Pot {settlement.pot} · rake {Math.round(settlement.rake * 100)}% ({settlement.commission}) · prize <strong>{settlement.prize}</strong> to {nameOf(match, settlement.winnerId)}</p>
                  : <p className="muted">No buy-in (free game).</p>}
              </div>
            )}

            <EventLog events={match.recent} />
          </div>

          <BetSlip
            match={match}
            catalogue={catalogue}
            busy={busy}
            onPlace={placeBet}
            onCashout={cashoutBet}
          />
        </div>
      )}
    </section>
  );
}
