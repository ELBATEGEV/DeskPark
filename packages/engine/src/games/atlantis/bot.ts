import type { Rng } from '../../core/rng';
import type { AtAction, AtView } from './shared';
/** No state, hidden point values, hidden tile effects, or engine RNG enter this bot. */
export function atBot(view: AtView, seat: number, rng: Rng): AtAction {
  const actions = view.legalActions;
  if (!actions.length) throw new Error('当前没有合法行动');
  const dist = (a: string, b: string) => {
    const x = view.cells.find((c) => c.id === a)!,
      y = view.cells.find((c) => c.id === b)!;
    return Math.max(Math.abs(x.q - y.q), Math.abs(x.r - y.r), Math.abs(x.q + x.r - y.q - y.r));
  };
  const islands = view.cells.filter((c) => c.kind === 'island');
  const safe = (at: string) => Math.min(...islands.map((c) => dist(at, c.id)));
  const score = (a: (typeof actions)[number]) => {
    const x = a.action;
    let n = 0;
    if (x.type === 'pass') return -100;
    if (x.type === 'placePerson') {
      const p = view.people.find((p) => p.id === x.person)!;
      n = 20 - safe(x.to) + (p.value ?? 0) * 0.1;
    }
    if (x.type === 'placeBoat')
      n =
        view.people.filter((p) => p.owner === seat && p.at && dist(p.at, x.to) === 1).length * 5 -
        safe(x.to);
    if (x.type === 'movePerson') {
      const p = view.people.find((p) => p.id === x.person)!;
      n = (safe(p.at!) - safe(x.to)) * 10;
      if (view.cells.find((c) => c.id === x.to)!.kind === 'island') n += 200;
      if (x.boat) n += 12;
      if (!x.boat && view.cells.find((c) => c.id === x.to)!.kind === 'sea') n -= 3;
      if (p.boat && !x.boat) n -= 5;
      if (
        view.creatures.some(
          (m) => m.at === x.to && (x.boat ? m.kind !== 'shark' : m.kind !== 'whale'),
        )
      )
        n -= 1000;
    }
    if (x.type === 'moveBoat') {
      const b = view.boats.find((b) => b.id === x.boat)!;
      const ps = view.people.filter((p) => p.boat === b.id && p.status === 'alive');
      const own = ps.filter((p) => p.owner === seat).length;
      n = own ? (safe(b.at) - safe(x.to)) * 15 + own * 2 : -25;
      if (!own) {
        const targets = view.people.filter(
          (p) => p.owner === seat && p.status === 'alive' && !p.boat && p.at,
        );
        if (targets.length)
          n +=
            5 *
            (Math.min(...targets.map((p) => dist(b.at, p.at!))) -
              Math.min(...targets.map((p) => dist(x.to, p.at!))));
      }
      if (view.creatures.some((m) => m.at === x.to && m.kind !== 'shark')) n -= 1000;
    }
    if (x.type === 'sink') {
      n = view.people
        .filter((p) => p.at === x.at && p.status === 'alive')
        .reduce((s, p) => s + (p.owner === seat ? -10 : 4), 0);
    }
    if (x.type === 'moveCreature') {
      const m = view.creatures.find((m) => m.id === x.creature)!;
      n = view.people
        .filter(
          (p) =>
            p.at === x.to &&
            p.status === 'alive' &&
            (m.kind === 'serpent' || (m.kind === 'shark' ? !p.boat : !!p.boat)),
        )
        .reduce((s, p) => s + (p.owner === seat ? -100 : 20), 0);
    }
    if (x.type === 'playTile') {
      if (view.phase === 'defend') return 100;
      const t = view.hand.find((t) => t.id === x.tile)!;
      if (t.effect === 'swim' || t.effect === 'sail')
        n =
          (safe(a.from!) - safe(x.to!)) * 20 +
          (view.cells.find((c) => c.id === x.to)?.kind === 'island' ? 200 : 0);
      else n = 1;
    }
    return n;
  };
  const ranked = actions
    .map((a) => ({ a, n: score(a) + rng.next() * 0.1 }))
    .sort((a, b) => b.n - a.n);
  return ranked[0].a.action;
}
