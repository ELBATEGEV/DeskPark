/** Original vector artwork; no publisher assets are used. */
export const PLAYER_COLORS = ['#f3b451', '#65bfff', '#f17f92', '#8ed38a', '#b599ed', '#f6ece0'];
export const PLAYER_MARKS = ['A', 'B', 'C', 'D', 'E', 'F'];

export function AtlantisArt() {
  return (
    <svg viewBox="0 0 240 150" fill="none" aria-hidden="true">
      <ellipse cx="120" cy="115" rx="108" ry="26" fill="#123c50" opacity=".5" />
      <path
        d="M20 108Q44 93 65 106T110 106T156 106T211 105M32 125Q57 114 83 124T133 124T195 123"
        stroke="#7ed6d6"
        strokeWidth="3"
        opacity=".5"
      />
      <path d="M62 95 88 59 109 74 141 25 178 97 122 116Z" fill="#cba976" />
      <path d="m141 25 37 72-42-13-27-10Z" fill="#637f73" />
      <path d="m141 25 13 25-13-5-12 10Z" fill="#eef1db" />
      <path d="m88 59 21 15-16 12-31 9Z" fill="#80ad70" />
      <path d="m141 25-5-13 8-10 9 8-5 12" stroke="#e99065" strokeWidth="5" strokeLinecap="round" />
      <path d="M171 112h48l-10 13h-27Z" fill="#b77745" stroke="#f2d8a4" strokeWidth="2" />
      <path d="M194 111V78l20 25h-20" fill="#f5e7bd" stroke="#f5e7bd" strokeWidth="2" />
      <path
        d="M29 105q-10-18 4-28t13 4q-15-4-8 14"
        fill="#5bb7ad"
        stroke="#a2dfc8"
        strokeWidth="2"
      />
      <circle cx="41" cy="79" r="2" fill="#123c50" />
      <path d="m104 112 8-17 7 18" stroke="#f3b451" strokeWidth="6" strokeLinecap="round" />
      <circle cx="112" cy="89" r="5" fill="#f3b451" />
    </svg>
  );
}

export function ExplorerGlyph({ color }: { color: string }) {
  return (
    <g fill={color} stroke="#173644" strokeWidth="1.2">
      <circle cy="-6" r="4" />
      <path d="m-4-1-4 8h5v7h6V7h5L4-1Z" />
    </g>
  );
}

export function BoatGlyph() {
  return (
    <g>
      <path d="M-19-3h38L12 9h-24Z" fill="#a96c40" stroke="#f5d19a" strokeWidth="1.5" />
      <path d="M-13 0h26" stroke="#593d2c" strokeWidth="2" />
    </g>
  );
}

export function CreatureGlyph({ kind }: { kind: string }) {
  if (kind === 'shark')
    return (
      <g fill="#9dbbcc" stroke="#173644" strokeWidth="1.2">
        <path d="m-16 6 8-9 6-3 3-10 5 9 8 4 4-4-1 12-8-3-12 5Z" />
        <circle cx="9" cy="-1" r="1.5" fill="#173644" />
      </g>
    );
  if (kind === 'whale')
    return (
      <g fill="#8b93c8" stroke="#173644" strokeWidth="1.2">
        <path d="M-18-6q9 8 14 0 17-13 22 1 2 13-15 13Q-13 10-18-6Z" />
        <circle cx="12" cy="-1" r="1.5" fill="#173644" />
        <path d="M9-10v-6m0 2-4-2m4 2 4-3" stroke="#bbdfef" strokeWidth="2" />
      </g>
    );
  return (
    <g fill="#64bb9d" stroke="#173644" strokeWidth="1.2">
      <path d="M-17 10q-6-17 7-21 7-3 10 4l-7 2q-7 9 6 9 7-9 15-2l4 8q-9-6-15 0Z" />
      <circle cx="-6" cy="-8" r="1.5" fill="#173644" />
    </g>
  );
}
