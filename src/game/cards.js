// The Liar's Deck: 6 Aces, 6 Kings, 6 Queens, and 2 Jokers (20 cards total),
// matching the original Liar's Bar deck. Jokers are wild and count as any rank.

export const RANKS = ['Ace', 'King', 'Queen'];
export const JOKER = 'Joker';

export function buildDeck() {
  const deck = [];
  for (const rank of RANKS) {
    for (let i = 0; i < 6; i++) deck.push(rank);
  }
  deck.push(JOKER, JOKER);
  return deck;
}

// A card satisfies the table rank if it IS that rank or it is a Joker (wild).
export function satisfies(card, tableRank) {
  return card === tableRank || card === JOKER;
}

export default { RANKS, JOKER, buildDeck, satisfies };
