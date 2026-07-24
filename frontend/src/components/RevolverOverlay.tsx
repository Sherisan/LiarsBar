import { AnimatePresence, motion } from 'framer-motion';

export interface Shot { key: number; fired: boolean; shooter: string }

// A spinning revolver cylinder that flashes over the table whenever a trigger
// is pulled. Driven by a `shot` object whose `key` changes per pull.
export function RevolverOverlay({ shot }: { shot: Shot | null }) {
  return (
    <AnimatePresence>
      {shot && (
        <motion.div
          key={shot.key}
          className="revolver-overlay"
          initial={{ opacity: 0, scale: 0.6 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 1.3 }}
          transition={{ duration: 0.25 }}
        >
          <motion.svg
            viewBox="0 0 120 120" width="150" height="150"
            initial={{ rotate: 0 }}
            animate={{ rotate: shot.fired ? 300 : 240 }}
            transition={{ duration: 0.7, ease: 'easeOut' }}
          >
            <circle cx="60" cy="60" r="52" fill="#1b1730" stroke="#5a4a8c" strokeWidth="3" />
            {Array.from({ length: 6 }).map((_, i) => {
              const a = (i / 6) * Math.PI * 2 - Math.PI / 2;
              const cx = 60 + Math.cos(a) * 30;
              const cy = 60 + Math.sin(a) * 30;
              const live = shot.fired && i === 0;
              return <circle key={i} cx={cx} cy={cy} r="10" fill={live ? '#ff4d6a' : '#0e0b18'} stroke="#6a59a0" strokeWidth="2" />;
            })}
            <circle cx="60" cy="60" r="8" fill="#2a2444" stroke="#6a59a0" strokeWidth="2" />
          </motion.svg>

          <AnimatePresence>
            {shot.fired && (
              <motion.div
                className="muzzle-flash"
                initial={{ opacity: 0.9, scale: 0.2 }}
                animate={{ opacity: 0, scale: 2.4 }}
                transition={{ duration: 0.45 }}
              />
            )}
          </AnimatePresence>
          <div className={`shot-label ${shot.fired ? 'fired' : 'safe'}`}>
            {shot.fired ? `💥 ${shot.shooter} is OUT` : `· click · ${shot.shooter} survives`}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
