import { AnimatePresence, motion } from 'framer-motion';
import type { PlayerView } from '../types';

export type SeatDir = 'bottom' | 'top' | 'left' | 'right';

interface Props {
  player: PlayerView;
  dir: SeatDir;
  isTurn: boolean;
  isWinner: boolean;
  chambers: number;
  seatIndex: number;
  bubble?: string | null;
}

const AVATARS = ['🧑', '🕴️', '👩‍🦰', '🧔', '👨‍🦲'];

export function Seat({ player, dir, isTurn, isWinner, chambers, seatIndex, bubble }: Props) {
  const fan = Math.min(player.cardCount, 5);
  const avatar = player.isBot ? AVATARS[(seatIndex % (AVATARS.length - 1)) + 1] : AVATARS[0];

  return (
    <motion.div
      className={`tseat tseat-${dir}${isTurn ? ' turn' : ''}${player.alive ? '' : ' dead'}${isWinner ? ' winner' : ''}`}
      initial={{ opacity: 0, scale: 0.8 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ type: 'spring', stiffness: 300, damping: 24 }}
    >
      <AnimatePresence>
        {bubble && (
          <motion.div
            className={`bubble bubble-${dir}`}
            initial={{ opacity: 0, y: 6, scale: 0.7 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, scale: 0.7 }}
            transition={{ type: 'spring', stiffness: 400, damping: 20 }}
          >
            {bubble}
          </motion.div>
        )}
      </AnimatePresence>

      {player.alive && (
        <div className="card-fan">
          {Array.from({ length: fan }).map((_, i) => (
            <span key={i} className="card-back-mini" style={{ ['--i' as string]: i - (fan - 1) / 2 }} />
          ))}
        </div>
      )}

      <div className="tseat-body">
        <div className="avatar">{player.alive ? avatar : '💀'}</div>
        <div className="tseat-info">
          <div className="tseat-name">{player.name}{isWinner ? ' 👑' : ''}</div>
          <div className="chambers" title={`${player.pulls} trigger pulls`}>
            {Array.from({ length: chambers }).map((_, i) => (
              <span key={i} className={`chamber${i < player.pulls ? ' spent' : ''}`} />
            ))}
          </div>
        </div>
      </div>
    </motion.div>
  );
}
