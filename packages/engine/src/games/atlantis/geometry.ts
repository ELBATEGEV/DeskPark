import type { Rng } from '../../core/rng';
import type { AtCell, AtCreature, AtTerrain } from './shared';

/**
 * Reconstructed classic board topology.
 *
 * The published board is a picture without coordinates, so this module encodes the
 * documented constraints instead of copying the artwork: 40 land hexes (16 beach /
 * 16 forest / 8 mountain), one enclosed central sea space holding a sea serpent,
 * four corner safe isles with exactly two sea neighbours each, and an open ocean
 * ring wide enough for ships and creatures.
 */
const lake = { q: 0, r: 0 };
/** Four extra land hexes attached to the third ring (the island is not a perfect hexagon). */
const PROTRUSIONS = [
  [4, 0],
  [4, -4],
  [-4, 4],
  [-4, 0],
];
/** Corner safe isles; each has exactly two neighbours inside the board. */
const SAFE = [
  [-1, 7],
  [-7, 6],
  [1, -7],
  [7, -6],
];
const DIRS = [
  [1, 0],
  [1, -1],
  [0, -1],
  [-1, 0],
  [-1, 1],
  [0, 1],
] as const;
const ring = (q: number, r: number) => (Math.abs(q) + Math.abs(r) + Math.abs(q + r)) / 2;
const id = (q: number, r: number) => `${q},${r}`;
const angle = (q: number, r: number) => Math.atan2(1.5 * r, Math.sqrt(3) * (q + r / 2));

export function makeBoard(rng: Rng): { cells: AtCell[]; creatures: AtCreature[] } {
  const cells: AtCell[] = [];
  const add = (q: number, r: number, kind: AtCell['kind'], terrain: AtTerrain | null = null) =>
    cells.push({ id: id(q, r), q, r, kind, terrain });

  const protrusions = new Set(PROTRUSIONS.map(([q, r]) => id(q, r)));
  for (let r = -3; r <= 3; r++)
    for (let q = -3; q <= 3; q++) {
      const d = ring(q, r);
      if (d > 3) continue;
      if (d === 0) add(q, r, 'sea');
      else add(q, r, 'land', null);
    }
  for (const [q, r] of PROTRUSIONS) add(q, r, 'land', null);
  for (let r = -6; r <= 6; r++)
    for (let q = -6; q <= 6; q++) {
      const d = ring(q, r);
      if (d < 4 || d > 6) continue;
      if (protrusions.has(id(q, r))) continue;
      add(q, r, 'sea');
    }
  for (const [q, r] of SAFE) add(q, r, 'island');

  // 16 beach / 16 forest / 8 mountain, shuffled over the 40 land hexes.
  const terrains: AtTerrain[] = [
    ...Array<AtTerrain>(16).fill('beach'),
    ...Array<AtTerrain>(16).fill('forest'),
    ...Array<AtTerrain>(8).fill('mountain'),
  ];
  rng.shuffle(terrains);
  let t = 0;
  for (const c of cells) if (c.kind === 'land') c.terrain = terrains[t++];

  const creatures: AtCreature[] = [{ id: 'm0', kind: 'serpent', at: id(lake.q, lake.r) }];
  const byId = new Map(cells.map((c) => [c.id, c]));
  const seaNear = (c: AtCell, kind: AtCell['kind']) =>
    DIRS.some(([dq, dr]) => byId.get(id(c.q + dq, c.r + dr))?.kind === kind);
  // Four more serpents spread around the outer ocean, never on a safe-isle approach.
  const spots = cells
    .filter((c) => c.kind === 'sea' && ring(c.q, c.r) === 6 && !seaNear(c, 'island'))
    .sort((a, b) => angle(a.q, a.r) - angle(b.q, b.r));
  for (let i = 0; i < 4; i++)
    creatures.push({
      id: `m${i + 1}`,
      kind: 'serpent',
      at: spots[Math.floor((i * spots.length) / 4)].id,
    });

  return { cells, creatures };
}
