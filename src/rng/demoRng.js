import { RngProvider } from './provider.js';

// DemoRng is a deterministic, seeded PRNG (mulberry32) for development and demos.
//
// IMPORTANT: This is NOT cryptographically secure and is NOT certified.
// It exists so the game is fully playable and auditable today. Replace it with
// a certified provider before any real-money operation — see src/rng/index.js.
//
// Because it is seeded, a given seed reproduces the exact same shuffle, deals,
// roulette outcomes and bot decisions, which makes test cases and audits simple.

function hashSeed(str) {
  // xmur3 string -> 32-bit seed
  let h = 1779033703 ^ str.length;
  for (let i = 0; i < str.length; i++) {
    h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return () => {
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    h ^= h >>> 16;
    return h >>> 0;
  };
}

export class DemoRng extends RngProvider {
  constructor(seed) {
    const resolvedSeed = seed || `demo-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    super({ name: 'demo-mulberry32', certified: false, seed: resolvedSeed });
    this._state = hashSeed(resolvedSeed)();
  }

  _next() {
    // mulberry32
    let t = (this._state += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
}

export default DemoRng;
