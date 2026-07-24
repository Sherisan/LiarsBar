interface Props {
  tab: 'pvp' | 'ladder';
  onChange: (t: 'pvp' | 'ladder') => void;
}

export function Tabs({ tab, onChange }: Props) {
  return (
    <nav className="tabs">
      <button className={tab === 'pvp' ? 'tab active' : 'tab'} onClick={() => onChange('pvp')}>
        Liar's Deck (PvP + rake)
      </button>
      <button className={tab === 'ladder' ? 'tab active' : 'tab'} onClick={() => onChange('ladder')}>
        Survival Ladder (PvH demo)
      </button>
    </nav>
  );
}
