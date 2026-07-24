import type {
  GameInfo, MatchView, Settlement, LadderView, Wallet, Bet, BetCatalogue,
} from './types';

// Thin typed client over the REST API. Same-origin in production (the backend
// serves these static files); proxied to the backend by Vite during dev.
// An optional API key (for locked-down deployments) is read from VITE_API_KEY.

const API_KEY = import.meta.env.VITE_API_KEY as string | undefined;

async function req<T>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  const res = await fetch('/api' + path, {
    method: opts.method ?? 'GET',
    headers: {
      'content-type': 'application/json',
      ...(API_KEY ? { 'x-api-key': API_KEY } : {}),
    },
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error ?? `Request failed (${res.status})`);
  return data as T;
}

export type PlayAction = { type: 'play'; cardIndices: number[] } | { type: 'challenge' };

export const api = {
  info: () => req<GameInfo>('/info'),

  wallet: (account = 'you') => req<Wallet>(`/wallet/${account}`),
  resetWallet: (account = 'you', amount?: number) =>
    req<Wallet>(`/wallet/${account}/reset`, { method: 'POST', body: { amount } }),

  // PvP
  createMatch: (body: { bots: number; buyIn: number; seed?: string }) =>
    req<MatchView>('/matches', { method: 'POST', body }),
  getMatch: (id: string, viewer = 'you') => req<MatchView>(`/matches/${id}?viewer=${viewer}`),
  act: (id: string, action: PlayAction, playerId = 'you') =>
    req<MatchView>(`/matches/${id}/act`, { method: 'POST', body: { playerId, action } }),
  settlement: (id: string) => req<Settlement>(`/matches/${id}/settlement`),

  // In-gameplay bets
  jackpot: () => req<{ jackpot: number; catalogue: BetCatalogue }>('/jackpot'),
  placeBet: (id: string, body: { kind: string; selection?: string; stake: number }) =>
    req<Bet>(`/matches/${id}/bets`, { method: 'POST', body }),
  cashoutBet: (id: string, betId: string) =>
    req<Bet>(`/matches/${id}/bets/${betId}/cashout`, { method: 'POST', body: {} }),

  // PvH ladder
  createLadder: (body: { bet: number; seed?: string; account?: string }) =>
    req<LadderView>('/ladder', { method: 'POST', body }),
  ladderAdvance: (id: string) => req<LadderView>(`/ladder/${id}/advance`, { method: 'POST', body: {} }),
  ladderCashout: (id: string) => req<LadderView>(`/ladder/${id}/cashout`, { method: 'POST', body: {} }),
};
