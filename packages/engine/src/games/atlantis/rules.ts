import type { AtState, AtLegalAction, AtAction, AtCreatureKind, AtPhase } from './shared';
export const creatureName: Record<AtCreatureKind, string> = {
  serpent: '海蛇',
  shark: '鲨鱼',
  whale: '鲸鱼',
};
export function neighbors(st: Pick<AtState, 'cells'>, id: string): string[] {
  const a = st.cells.find((c) => c.id === id);
  if (!a) return [];
  return st.cells
    .filter((b) => {
      const q = b.q - a.q,
        r = b.r - a.r;
      return Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r)) === 1;
    })
    .map((c) => c.id);
}
export const cell = (st: AtState, id: string) => st.cells.find((c) => c.id === id)!;
export const passengers = (st: AtState, id: string) =>
  st.people.filter((p) => p.status === 'alive' && p.boat === id);
export function controls(st: AtState, seat: number, id: string): boolean {
  const ps = passengers(st, id);
  if (!ps.length) return true;
  const counts = st.players.map((_, s) => ps.filter((p) => p.owner === s).length);
  return counts[seat] > 0 && counts[seat] === Math.max(...counts);
}
export function activeSeats(st: AtState): number[] {
  if (st.phase === 'over') return [];
  if (st.phase === 'defend') return st.defense ? [st.defense.waiting[0]] : [];
  return [st.turn];
}
export function sinkable(st: AtState): string[] {
  const land = st.cells.filter((c) => c.kind === 'land');
  const kind = (['beach', 'forest', 'mountain'] as const).find((t) =>
    land.some((c) => c.terrain === t),
  );
  const low = land.filter((c) => c.terrain === kind);
  const coast = low.filter((c) => neighbors(st, c.id).some((id) => cell(st, id).kind === 'sea'));
  return (coast.length ? coast : low).map((c) => c.id);
}
/** Sea routes for a single bonus move. Paths stop at hazards; only safe endpoints
 * are offered for intermediate steps, so no move can silently jump an attack. */
export function reachable(st: AtState, from: string, max: number, mode: 'swim' | 'sail'): string[] {
  const seen = new Set([from]),
    frontier = [{ at: from, d: 0 }];
  const out: string[] = [];
  for (let i = 0; i < frontier.length; i++) {
    const cur = frontier[i];
    if (cur.d >= max) continue;
    for (const id of neighbors(st, cur.at)) {
      if (seen.has(id)) continue;
      const c = cell(st, id);
      if (
        c.kind === 'land' ||
        (mode === 'sail' && (c.kind !== 'sea' || st.boats.some((b) => b.at === id)))
      )
        continue;
      seen.add(id);
      out.push(id);
      const danger = st.creatures.some(
        (m) => m.at === id && (mode === 'swim' ? m.kind !== 'whale' : m.kind !== 'shark'),
      );
      if (c.kind === 'sea' && !danger) frontier.push({ at: id, d: cur.d + 1 });
    }
  }
  return out;
}
export function legalActions(st: AtState, seat: number): AtLegalAction[] {
  if (!Number.isInteger(seat) || !activeSeats(st).includes(seat)) return [];
  const out: AtLegalAction[] = [];
  const add = (label: string, action: AtAction, from?: string, to?: string) =>
    out.push({ label, action, ...(from ? { from } : {}), ...(to ? { to } : {}) });
  const pass = () => add('继续 / 放弃剩余行动', { type: 'pass' });
  if (st.phase === 'setupPeople') {
    const reserves = st.people.filter((p) => p.owner === seat && p.status === 'reserve');
    const empty = st.cells.filter(
      (c) => c.kind === 'land' && !st.people.some((p) => p.status === 'alive' && p.at === c.id),
    );
    const spots = empty.length
      ? empty
      : st.cells.filter(
          (c) =>
            c.kind === 'land' &&
            !st.people.some((p) => p.status === 'alive' && p.at === c.id && p.owner === seat),
        );
    for (const p of reserves)
      for (const c of spots)
        add(
          `放置人物（${p.value}分）`,
          { type: 'placePerson', person: p.id, to: c.id },
          undefined,
          c.id,
        );
  } else if (st.phase === 'setupBoats') {
    for (const c of st.cells)
      if (
        c.kind === 'sea' &&
        !st.boats.some((b) => b.at === c.id) &&
        !st.creatures.some((m) => m.at === c.id && m.kind === 'serpent') &&
        neighbors(st, c.id).some((id) => cell(st, id).kind === 'land')
      )
        add('放置空船', { type: 'placeBoat', to: c.id }, undefined, c.id);
  } else if (st.phase === 'ability') {
    pass();
    for (const tile of st.players[seat].hand) {
      if (tile.effect === 'swim')
        for (const p of st.people.filter(
          (p) =>
            p.owner === seat &&
            p.status === 'alive' &&
            !p.boat &&
            p.at &&
            cell(st, p.at).kind === 'sea',
        ))
          for (const to of reachable(st, p.at!, 3, 'swim'))
            add(
              '海豚：泳者额外移动',
              { type: 'playTile', tile: tile.id, target: p.id, to },
              p.at!,
              to,
            );
      if (tile.effect === 'sail')
        for (const b of st.boats.filter((b) => controls(st, seat, b.id)))
          for (const to of reachable(st, b.at, 3, 'sail'))
            add(
              '顺风：船额外移动',
              { type: 'playTile', tile: tile.id, target: b.id, to },
              b.at,
              to,
            );
      const kind = (
        { moveShark: 'shark', moveWhale: 'whale', moveSerpent: 'serpent' } as Record<
          string,
          AtCreatureKind
        >
      )[tile.effect];
      if (kind)
        for (const m of st.creatures.filter((m) => m.kind === kind))
          for (const c of st.cells)
            if (
              c.kind === 'sea' &&
              c.id !== m.at &&
              !st.creatures.some((x) => x.at === c.id) &&
              !st.boats.some((x) => x.at === c.id) &&
              !st.people.some((x) => x.status === 'alive' && x.at === c.id)
            )
              add(
                `转移${creatureName[kind]}`,
                { type: 'playTile', tile: tile.id, target: m.id, to: c.id },
                m.at,
                c.id,
              );
    }
  } else if (st.phase === 'move') {
    pass();
    if (st.movesLeft <= 0) return out;
    for (const p of st.people.filter((p) => p.owner === seat && p.status === 'alive' && p.at)) {
      const from = p.at!;
      const swimming = !p.boat && cell(st, from).kind === 'sea';
      // A swimmer may board a boat in its current space as its sole move.
      if (!p.boat && (!swimming || !st.swum.includes(p.id)))
        for (const b of st.boats.filter((b) => b.at === from && passengers(st, b.id).length < 3))
          add('登船', { type: 'movePerson', person: p.id, to: from, boat: b.id }, from, from);
      for (const to of neighbors(st, from)) {
        const dest = cell(st, to);
        if (swimming && (dest.kind === 'land' || st.swum.includes(p.id))) continue;
        if (p.boat) {
          if (dest.kind === 'island')
            add('抵达安全岛', { type: 'movePerson', person: p.id, to }, from, to);
          else if (dest.kind === 'sea')
            for (const b of st.boats.filter((b) => b.at === to && passengers(st, b.id).length < 3))
              add('换乘相邻船', { type: 'movePerson', person: p.id, to, boat: b.id }, from, to);
          continue;
        }
        add(
          dest.kind === 'island' ? '抵达安全岛' : dest.kind === 'land' ? '步行' : '游泳',
          { type: 'movePerson', person: p.id, to },
          from,
          to,
        );
        if (!swimming)
          for (const b of st.boats.filter((b) => b.at === to && passengers(st, b.id).length < 3))
            add('从陆地登船', { type: 'movePerson', person: p.id, to, boat: b.id }, from, to);
      }
      if (p.boat && !st.swum.includes(p.id))
        add('跳入船所在海格', { type: 'movePerson', person: p.id, to: from }, from, from);
    }
    for (const b of st.boats.filter((b) => controls(st, seat, b.id)))
      for (const to of neighbors(st, b.at))
        if (cell(st, to).kind === 'sea' && !st.boats.some((x) => x.at === to))
          add('移动船', { type: 'moveBoat', boat: b.id, to }, b.at, to);
  } else if (st.phase === 'boarding') {
    const b = st.boats.find((b) => b.id === st.boarding?.boat)!;
    for (const p of st.people.filter((p) => p.status === 'alive' && !p.boat && p.at === b.at))
      add('选择获救登船人物', { type: 'boardPerson', person: p.id }, b.at, b.at);
  } else if (st.phase === 'sink') {
    for (const at of sinkable(st)) add('移除地形', { type: 'sink', at }, at, at);
  } else if (st.phase === 'roll') add('掷生物骰', { type: 'roll' });
  else if (st.phase === 'creature') {
    pass();
    if (st.creatureMovesLeft > 0)
      for (const m of st.creatures.filter(
        (m) => m.kind === st.die && (!st.movedCreature || st.movedCreature === m.id),
      ))
        for (const to of neighbors(st, m.at))
          if (cell(st, to).kind === 'sea')
            add(
              `移动${creatureName[m.kind]}`,
              { type: 'moveCreature', creature: m.id, to },
              m.at,
              to,
            );
  } else if (st.phase === 'defend') {
    pass();
    const m = st.creatures.find((m) => m.id === st.defense?.creature);
    for (const tile of st.players[seat].hand)
      if (
        m &&
        ((m.kind === 'shark' && tile.effect === 'repelShark') ||
          (m.kind === 'whale' &&
            tile.effect === 'repelWhale' &&
            st.boats.some(
              (b) => b.at === m.at && passengers(st, b.id).length > 0 && controls(st, seat, b.id),
            )))
      )
        add(`驱逐${creatureName[m.kind]}`, { type: 'playTile', tile: tile.id });
  }
  return out;
}
/** Exact own-key and scalar comparison rejects null, arrays, extras and coercions. */
export function sameAction(a: unknown, b: AtAction): boolean {
  if (!a || typeof a !== 'object' || Array.isArray(a)) return false;
  const keys = Object.keys(a);
  const expected = Object.keys(b);
  return (
    keys.length === expected.length &&
    keys.every(
      (k) =>
        Object.hasOwn(b, k) &&
        (a as Record<string, unknown>)[k] === (b as unknown as Record<string, unknown>)[k],
    )
  );
}
export const normalNext: Partial<Record<AtPhase, AtPhase>> = {
  ability: 'move',
  move: 'sink',
  sink: 'roll',
};
