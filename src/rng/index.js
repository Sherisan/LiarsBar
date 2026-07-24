import { config } from '../config.js';
import { DemoRng } from './demoRng.js';

// Registry of RNG providers. To plug in a real/certified RNG later:
//
//   1. Implement a class extending RngProvider (src/rng/provider.js) whose
//      _next() returns floats in [0,1) sourced from your certified service.
//   2. Register it here under a key, e.g. 'certified'.
//   3. Set RNG_PROVIDER=certified (env). No engine/API changes required.
//
// Each call creates a *fresh* provider instance so every match has its own
// independent, auditable random stream.
const providers = {
  demo: (seed) => new DemoRng(seed || config.rng.seed || undefined),

  // certified: (seed) => new CertifiedRng({ ... }),  // <-- add later
};

export function createRng(seed) {
  const factory = providers[config.rng.provider];
  if (!factory) {
    throw new Error(
      `Unknown RNG provider "${config.rng.provider}". Available: ${Object.keys(providers).join(', ')}`,
    );
  }
  return factory(seed);
}

export function rngInfo() {
  return {
    active: config.rng.provider,
    available: Object.keys(providers),
    certified: config.rng.provider !== 'demo',
  };
}

export default createRng;
