// RngProvider is the contract every RNG implementation must satisfy.
// The game engine ONLY ever talks to this interface, so swapping the demo
// generator for a certified/hardware RNG later requires no engine changes.
//
// Every randomness-consuming operation in the game routes through one of these
// methods, and each draw is recorded in an audit log for verifiability.

export class RngProvider {
  /**
   * @param {object} opts
   * @param {string} opts.name      Human-readable provider name.
   * @param {boolean} opts.certified Whether this provider is approved for real-money play.
   * @param {string} [opts.seed]    Seed/material identifier (for audit; demo only).
   */
  constructor({ name, certified, seed }) {
    this.name = name;
    this.certified = Boolean(certified);
    this.seed = seed ?? null;
    this.audit = [];
  }

  // Record a draw so the sequence can be independently replayed/verified.
  _log(kind, detail, result) {
    this.audit.push({ kind, detail, result, at: Date.now() });
  }

  // Float in [0, 1). Subclasses MUST override _next().
  _next() {
    throw new Error('RngProvider._next() not implemented');
  }

  float() {
    const r = this._next();
    this._log('float', null, r);
    return r;
  }

  /** Integer in [min, max] inclusive. */
  int(min, max) {
    const r = min + Math.floor(this._next() * (max - min + 1));
    this._log('int', { min, max }, r);
    return r;
  }

  /** Returns true with the given probability. */
  chance(p) {
    const r = this._next() < p;
    this._log('chance', { p }, r);
    return r;
  }

  /** Pick one element from an array. */
  pick(arr) {
    const idx = Math.floor(this._next() * arr.length);
    this._log('pick', { size: arr.length }, idx);
    return arr[idx];
  }

  /** In-place Fisher–Yates shuffle. Returns the array. */
  shuffle(arr) {
    const swaps = [];
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(this._next() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
      swaps.push([i, j]);
    }
    this._log('shuffle', { size: arr.length }, swaps);
    return arr;
  }

  /** A snapshot of this provider for audit/verification responses. */
  describe() {
    return {
      name: this.name,
      certified: this.certified,
      seed: this.seed,
      draws: this.audit.length,
    };
  }
}

export default RngProvider;
