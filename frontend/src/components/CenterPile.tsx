import { motion } from 'framer-motion';
import type { SeatDir } from './Seat';

export interface PileState {
  count: number;
  dir: SeatDir;        // which seat the cards flew in from
  animKey: number;     // bumped each play to re-trigger the animation
  claimRank?: string;
  reveal?: string[];   // actual cards, set when a challenge reveals them
}

const GLYPH: Record<string, string> = { Ace: 'A', King: 'K', Queen: 'Q', Joker: '★' };

const FROM: Record<SeatDir, { x: number; y: number }> = {
  top: { x: 0, y: -220 },
  bottom: { x: 0, y: 220 },
  left: { x: -300, y: 0 },
  right: { x: 300, y: 0 },
};

export function CenterPile({ pile }: { pile: PileState | null }) {
  if (!pile) {
    return <div className="pile empty">cards in play land here</div>;
  }
  const cards = pile.reveal ?? Array.from({ length: pile.count }).map(() => null);
  const from = FROM[pile.dir];

  return (
    <div className="pile" key={pile.animKey}>
      {pile.claimRank && !pile.reveal && (
        <div className="pile-claim">claimed: {pile.count} × {pile.claimRank}</div>
      )}
      <div className="pile-cards">
        {cards.map((c, i) => (
          <motion.span
            key={i}
            className={`pile-card${c ? ' face' : ' back'}${c === 'Joker' ? ' joker' : ''}`}
            style={{ ['--n' as string]: i - (cards.length - 1) / 2 }}
            initial={{ x: from.x, y: from.y, opacity: 0, rotate: pile.dir === 'left' ? -40 : pile.dir === 'right' ? 40 : 0 }}
            animate={{ x: 0, y: 0, opacity: 1, rotate: (i - (cards.length - 1) / 2) * 7 }}
            transition={{ type: 'spring', stiffness: 260, damping: 22, delay: i * 0.08 }}
          >
            {c ? (GLYPH[c] ?? c[0]) : ''}
          </motion.span>
        ))}
      </div>
      {pile.reveal && (
        <div className="pile-claim revealed">revealed: {pile.reveal.join(', ')}</div>
      )}
    </div>
  );
}
