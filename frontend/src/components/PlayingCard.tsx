interface Props {
  card: string;
  selected?: boolean;
  onClick?: () => void;
}

const GLYPH: Record<string, string> = { Ace: 'A', King: 'K', Queen: 'Q', Joker: '★' };

export function PlayingCard({ card, selected, onClick }: Props) {
  const isJoker = card === 'Joker';
  return (
    <button
      type="button"
      title={card}
      onClick={onClick}
      className={`playing-card${isJoker ? ' joker' : ''}${selected ? ' sel' : ''}`}
    >
      <span className="corner tl">{GLYPH[card] ?? card[0]}</span>
      <span className="pip">{isJoker ? '★' : GLYPH[card]}</span>
      <span className="corner br">{GLYPH[card] ?? card[0]}</span>
    </button>
  );
}
