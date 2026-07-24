import type { GameEvent } from '../types';

function line(ev: GameEvent): { text: string; cls: string } {
  const s = (k: string) => String(ev[k]);
  switch (ev.type) {
    case 'round_start': return { text: `🪑 Round ${s('round')} — table rank ${s('tableRank')}`, cls: '' };
    case 'play': return { text: `▸ ${s('playerId')} plays ${s('count')} × ${s('claimRank')} (${s('remaining')} left)`, cls: '' };
    case 'challenge': return { text: `❗ ${s('challengerId')} calls liar on ${s('accusedId')}`, cls: 'warn' };
    case 'reveal': {
      const cards = (ev.cards as string[] | undefined)?.join(', ') ?? '';
      return { text: `🔎 reveal: ${cards} — ${ev.truthful ? 'truthful' : 'a BLUFF'}`, cls: '' };
    }
    case 'shoot': {
      const pct = Math.round(Number(ev.chance) * 100);
      return { text: `🔫 ${s('shooterId')} pulls (${pct}%) — ${ev.fired ? '💥 DEAD' : 'click — survives'}`, cls: ev.fired ? 'fire' : 'safe' };
    }
    case 'eliminated': return { text: `☠️ ${s('playerId')} eliminated`, cls: 'fire' };
    case 'match_end': return { text: `🏆 winner: ${ev.winnerId ?? 'none'}`, cls: 'gold' };
    case 'round_end': return { text: `— round ${s('round')} ends —`, cls: 'muted' };
    case 'settlement': return { text: `💰 pot ${s('pot')} · prize ${s('prize')}`, cls: 'gold' };
    default: return { text: ev.type, cls: 'muted' };
  }
}

export function EventLog({ events }: { events: GameEvent[] }) {
  return (
    <div className="log">
      <h3>Table log</h3>
      <ul>
        {events.map((ev, i) => {
          const { text, cls } = line(ev);
          return <li key={i} className={cls}>{text}</li>;
        })}
      </ul>
    </div>
  );
}
