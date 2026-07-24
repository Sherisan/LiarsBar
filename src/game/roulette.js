// Russian-roulette revolver. Each player gets one at match start. A bullet sits
// in a random chamber chosen by the RNG; the cylinder is NOT re-randomised
// between pulls, so the conditional chance of firing rises with each pull —
// matching the original game ("the chance of elimination increases each pull").

export function newRevolver(rng, chambers) {
  return {
    chambers,
    bulletPos: rng.int(0, chambers - 1), // 0-indexed chamber that holds the live round
    pulls: 0,
  };
}

// Pull the trigger. Returns { fired: boolean, chance: number }.
// `chance` is the probability this pull fired *given prior survivals* (for UI/odds).
export function pullTrigger(revolver) {
  const remaining = revolver.chambers - revolver.pulls;
  const chance = remaining > 0 ? 1 / remaining : 1;
  const fired = revolver.pulls === revolver.bulletPos;
  revolver.pulls += 1;
  return { fired, chance };
}

export default { newRevolver, pullTrigger };
