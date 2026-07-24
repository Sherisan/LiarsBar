// The gold diamond/club emblem at the centre of the felt.
export function TableEmblem() {
  return (
    <svg className="table-emblem" viewBox="0 0 200 200" aria-hidden="true">
      <g fill="none" stroke="#d8b25a" strokeWidth="2" opacity="0.85">
        <path d="M100 18 L182 100 L100 182 L18 100 Z" />
        <path d="M100 30 L170 100 L100 170 L30 100 Z" opacity="0.5" />
      </g>
      <g fill="#d8b25a" opacity="0.9">
        {/* club */}
        <circle cx="100" cy="88" r="13" />
        <circle cx="86" cy="104" r="13" />
        <circle cx="114" cy="104" r="13" />
        <path d="M96 108 L104 108 L108 132 L92 132 Z" />
      </g>
      <text x="100" y="150" textAnchor="middle" fill="#d8b25a" opacity="0.7"
        fontSize="13" letterSpacing="3" fontFamily="Georgia, serif">LIAR'S BAR</text>
    </svg>
  );
}
