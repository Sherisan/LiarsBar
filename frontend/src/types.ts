// Shapes returned by the game API (Node and ASP.NET expose the same contract).

export interface RngInfo {
  active: string;
  available: string[];
  certified: boolean;
}

export interface BetCatalogueSide { selection: string; label: string; odds: number }
export interface BetCatalogue {
  side: BetCatalogueSide[];
  parlay: { roundMultiplier: number; label: string };
  insurance: { payout: number; label: string };
  jackpot: { label: string };
}

export interface Bet {
  id: string;
  kind: 'side' | 'parlay' | 'insurance';
  selection: string;
  label: string;
  stake: number;
  odds: number;
  status: 'open' | 'won' | 'lost' | 'void';
  payout: number;
  potential: number | null;
  placedRound: number | null;
}

export interface GameInfo {
  game: string;
  rng: RngInfo;
  currency: string;
  rake: number;
  players: { min: number; max: number };
  ladder: { surviveProb: number; multipliers: number[]; rtpByLevel: number[] };
  jackpot: number;
  catalogue: BetCatalogue;
}

export interface PlayerView {
  id: string;
  name: string;
  isBot: boolean;
  alive: boolean;
  cardCount: number;
  pulls: number;
  hand?: string[];
}

export interface LastPlay {
  playerId: string;
  count: number;
  claimRank: string;
}

// Events are intentionally loose — they carry a `type` plus type-specific fields.
export type GameEvent = { type: string } & Record<string, unknown>;

export interface MatchView {
  id: string;
  status: 'active' | 'finished';
  round: number;
  tableRank: string | null;
  turnPlayerId: string | null;
  legalActions: string[];
  winnerId: string | null;
  pot: number;
  buyIn: number;
  lastPlay: LastPlay | null;
  players: PlayerView[];
  recent: GameEvent[];
  bets: Bet[];
  jackpot: number;
}

export interface Settlement {
  currency: string;
  buyIn: number;
  seats: number;
  pot: number;
  rake: number;
  commission: number;
  prize: number;
  winnerId: string | null;
  settled?: boolean;
}

export interface LadderStep {
  level: number;
  multiplier: number;
  surviveProb: number;
}

export interface LadderView {
  id: string;
  status: 'active' | 'busted' | 'cashed_out';
  bet: number;
  currency: string;
  level: number;
  multiplier: number;
  nextLevel: LadderStep | null;
  surviveProb: number;
  rtpIfCashNow: number | null;
  payout: number;
  balance: number;
  history: Array<Record<string, unknown>>;
}

export interface Wallet {
  account: string;
  balance: number;
  currency: string;
}
