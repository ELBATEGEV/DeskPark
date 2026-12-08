import { describe, expect, it } from 'vitest';
import { atlantis, controls, legalActions, neighbors, sinkable } from '../src/games/atlantis';
import type { AtState, AtAction } from '../src/games/atlantis';
import { Rng } from '../src/core/rng';
const setup = (n = 4, seed = 8) =>
  atlantis.setup({
    players: Array.from({ length: n }, (_, i) => ({ name: `P${i}`, isBot: true })),
    options: {},
    seed,
  });
const run = (s: AtState, seat: number, a: AtAction) => {
  expect(atlantis.validate(s, seat, a)).toBeNull();
  return atlantis.apply(s, seat, a);
};
function blank(): AtState {
  const s = setup();
  s.phase = 'move';
  s.turn = 0;
  s.movesLeft = 3;
  s.turnNo = 1;
  s.creatures = [];
  s.boats = [];
  s.cells = [
    { id: 'a', q: 0, r: 0, kind: 'sea', terrain: null },
    { id: 'b', q: 1, r: 0, kind: 'sea', terrain: null },
    { id: 'c', q: 2, r: 0, kind: 'sea', terrain: null },
    { id: 'd', q: 3, r: 0, kind: 'island', terrain: null },
    { id: 'l', q: 0, r: 1, kind: 'land', terrain: 'beach' },
    { id: 'f', q: -1, r: 1, kind: 'land', terrain: 'forest' },
  ];
  for (const p of s.people) {
    p.status = 'dead';
    p.at = null;
    p.boat = null;
  }
  // Retain a survivor so focused attack cases do not finish prematurely.
  const p = s.people.find((p) => p.owner === 3)!;
  p.status = 'alive';
  p.at = 'f';
  return s;
}
function person(s: AtState, owner: number, at: string, boat: string | null = null) {
  const p = s.people.find((p) => p.owner === owner && p.status === 'dead')!;
  p.status = 'alive';
  p.at = at;
  p.boat = boat;
  return p;
}
describe('Atlantis classic engine', () => {
  it('sets exact counts, values and expansion boat quotas', () => {
    for (let n = 2; n <= 6; n++) {
      const s = setup(n);
      expect(s.cells.filter((c) => c.kind === 'land')).toHaveLength(40);
      expect(s.cells.filter((c) => c.terrain === 'beach')).toHaveLength(16);
      expect(s.cells.filter((c) => c.terrain === 'forest')).toHaveLength(16);
      expect(s.cells.filter((c) => c.terrain === 'mountain')).toHaveLength(8);
      expect(s.creatures).toHaveLength(5);
      const values =
        n === 5
          ? [1, 1, 2, 2, 3, 4, 5, 6]
          : n === 6
            ? [1, 1, 2, 3, 4, 5, 6]
            : [1, 1, 1, 2, 2, 3, 3, 4, 5, 6];
      for (let seat = 0; seat < n; seat++)
        expect(
          s.people
            .filter((p) => p.owner === seat)
            .map((p) => p.value)
            .sort((a, b) => a - b),
        ).toEqual(values);
      const quota = n === 5 ? [1, 1, 2, 2, 2] : n === 6 ? [1, 1, 1, 1, 2, 2] : Array(n).fill(2);
      expect(
        quota.map((_, i) => s.boatOrder.filter((x) => x === (s.first + i) % n).length),
      ).toEqual(quota);
      expect(Object.values(s.hiddenTiles).filter((t) => t.effect === 'volcano')).toHaveLength(1);
    }
  });
  it('strictly rejects malformed values, extra keys and inactive seats without mutation', () => {
    const s = setup();
    const before = JSON.stringify(s);
    const good = legalActions(s, s.turn)[0].action;
    for (const a of [
      null,
      undefined,
      [],
      {},
      1,
      'pass',
      { type: 'placePerson', person: 3, to: null },
      { ...good, extra: true },
    ])
      expect(atlantis.validate(s, s.turn, a as AtAction)).toBeTruthy();
    expect(atlantis.validate(s, -1, good)).toBeTruthy();
    expect(atlantis.validate(s, (s.turn + 1) % 4, good)).toBeTruthy();
    expect(JSON.stringify(s)).toBe(before);
    const next = run(s, s.turn, good);
    expect(JSON.stringify(s)).toBe(before);
    expect(next).not.toBe(s);
  });
  it('never exposes rng, tile backs or placed point values; view is detached', () => {
    let s = setup();
    const seat = s.turn;
    const a = legalActions(s, seat)[0].action;
    s = run(s, seat, a);
    for (const viewer of [null, 0, 1, 2, 3]) {
      const v = atlantis.view(s, viewer);
      expect(v).not.toHaveProperty('rng');
      expect(v).not.toHaveProperty('hiddenTiles');
      expect(v.people.filter((p) => p.status === 'alive').every((p) => p.value === null)).toBe(
        true,
      );
      expect(v.hand).toEqual([]);
    }
    const v = atlantis.view(s, null);
    v.cells[0].kind = 'island';
    expect(v.cells[0]).not.toEqual(s.cells[0]);
    const t = structuredClone(s);
    t.rng++;
    for (const p of t.people) if (p.status === 'alive') p.value = 99;
    for (const k of Object.keys(t.hiddenTiles)) t.hiddenTiles[k].effect = 'volcano';
    expect(atlantis.view(t, null)).toEqual(atlantis.view(s, null));
  });
  it('swimming uses one move including entering sea and cannot return to land or board after swimming', () => {
    let s = blank();
    const p = person(s, 0, 'l');
    s.boats = [{ id: 'boat', at: 'b' }];
    s = run(s, 0, { type: 'movePerson', person: p.id, to: 'a' });
    expect(
      legalActions(s, 0).some((x) => x.action.type === 'movePerson' && x.action.person === p.id),
    ).toBe(false);
    s.swum = [];
    expect(atlantis.validate(s, 0, { type: 'movePerson', person: p.id, to: 'l' })).toBeTruthy();
    expect(
      atlantis.validate(s, 0, { type: 'movePerson', person: p.id, to: 'b', boat: 'boat' }),
    ).toBeTruthy();
    s.boats[0].at = 'a';
    s = run(s, 0, { type: 'movePerson', person: p.id, to: 'a', boat: 'boat' });
    expect(s.people.find((x) => x.id === p.id)!.boat).toBe('boat');
  });
  it('boat control permits ties and empty boats, prohibits minority and occupied destination', () => {
    const s = blank();
    s.boats = [
      { id: 'boat', at: 'a' },
      { id: 'other', at: 'b' },
    ];
    person(s, 0, 'a', 'boat');
    person(s, 1, 'a', 'boat');
    expect(controls(s, 0, 'boat')).toBe(true);
    expect(controls(s, 1, 'boat')).toBe(true);
    person(s, 1, 'a', 'boat');
    expect(controls(s, 0, 'boat')).toBe(false);
    expect(controls(s, 0, 'other')).toBe(true);
    s.turn = 1;
    expect(atlantis.validate(s, 1, { type: 'moveBoat', boat: 'boat', to: 'b' })).toBeTruthy();
  });
  it('jumping from a boat uses only its current sea space', () => {
    const s = blank();
    s.boats = [{ id: 'boat', at: 'a' }];
    const p = person(s, 0, 'a', 'boat');
    expect(atlantis.validate(s, 0, { type: 'movePerson', person: p.id, to: 'b' })).toBeTruthy();
    expect(atlantis.validate(s, 0, { type: 'movePerson', person: p.id, to: 'a' })).toBeNull();
  });
  it('defense prompts all public victims independently of hidden hands; repel saves everybody', () => {
    let s = blank();
    person(s, 1, 'b');
    person(s, 2, 'b');
    s.creatures = [{ id: 'm', kind: 'shark', at: 'a' }];
    s.phase = 'creature';
    s.die = 'shark';
    s.creatureMovesLeft = 2;
    const alternate = structuredClone(s);
    alternate.players[1].hand = [{ id: 'def', effect: 'repelShark' }];
    s = run(s, 0, { type: 'moveCreature', creature: 'm', to: 'b' });
    let t = run(alternate, 0, { type: 'moveCreature', creature: 'm', to: 'b' });
    expect(s.defense?.waiting).toEqual([1, 2]);
    expect(atlantis.view(s, 0)).toEqual({
      ...atlantis.view(t, 0),
      players: atlantis.view(s, 0).players,
    });
    expect(legalActions(s, 1).map((x) => x.action)).toEqual([{ type: 'pass' }]);
    t = run(t, 1, { type: 'playTile', tile: 'def' });
    expect(t.creatures).toEqual([]);
    expect(t.people.filter((p) => p.at === 'b' && p.status === 'alive')).toHaveLength(2);
    s = run(s, 1, { type: 'pass' });
    s = run(s, 2, { type: 'pass' });
    expect(s.people.filter((p) => p.at === 'b' && p.status === 'alive')).toHaveLength(0);
  });
  it('minority whale passengers can pass but cannot play control-only defense', () => {
    let s = blank();
    s.boats = [{ id: 'boat', at: 'b' }];
    person(s, 1, 'b', 'boat');
    person(s, 2, 'b', 'boat');
    person(s, 2, 'b', 'boat');
    s.players[1].hand = [{ id: 'def', effect: 'repelWhale' }];
    s.creatures = [{ id: 'm', kind: 'whale', at: 'a' }];
    s.phase = 'creature';
    s.die = 'whale';
    s.creatureMovesLeft = 3;
    s = run(s, 0, { type: 'moveCreature', creature: 'm', to: 'b' });
    expect(s.defense?.waiting).toEqual([1, 2]);
    expect(legalActions(s, 1).map((x) => x.action)).toEqual([{ type: 'pass' }]);
  });
  it('new creatures attack immediately without defense and whales leave swimmers for sharks', () => {
    let s = blank();
    person(s, 1, 'l');
    s.players[1].hand = [{ id: 'def', effect: 'repelShark' }];
    s.phase = 'sink';
    s.hiddenTiles.l = { id: 'tile', effect: 'shark' };
    s = run(s, 0, { type: 'sink', at: 'l' });
    expect(s.phase).toBe('roll');
    expect(s.people.some((p) => p.status === 'alive' && p.owner === 1)).toBe(false);
    s = blank();
    s.boats = [{ id: 'boat', at: 'a' }];
    person(s, 0, 'a', 'boat');
    s.creatures = [
      { id: 'w', kind: 'whale', at: 'b' },
      { id: 's', kind: 'shark', at: 'b' },
    ];
    s = run(s, 0, { type: 'moveBoat', boat: 'boat', to: 'b' });
    expect(s.boats).toEqual([]);
    expect(s.people.some((p) => p.owner === 0 && p.status === 'alive')).toBe(false);
  });
  it('generated boat auto-boards up to three and exposes choices if overloaded', () => {
    let s = blank();
    for (let owner = 0; owner < 4; owner++) person(s, owner, 'l');
    s.phase = 'sink';
    s.hiddenTiles.l = { id: 'tile', effect: 'boat' };
    s = run(s, 0, { type: 'sink', at: 'l' });
    expect(s.phase).toBe('boarding');
    for (let i = 0; i < 3; i++) s = run(s, 0, legalActions(s, 0)[0].action);
    expect(s.phase).toBe('roll');
    expect(s.people.filter((p) => p.boat)).toHaveLength(3);
    expect(s.people.filter((p) => p.at === 'l' && !p.boat)).toHaveLength(1);
  });
  it('lowest terrain has priority; surrounded low terrain is removable last', () => {
    const s = blank();
    expect(sinkable(s)).toEqual(['l']);
    s.cells = s.cells.filter((c) => c.id !== 'a' && c.id !== 'b');
    expect(sinkable(s)).toEqual(['l']);
  });
  it('volcano ends immediately, scoring only saved people', () => {
    let s = blank();
    const p = person(s, 1, 'd');
    p.status = 'saved';
    p.value = 6;
    person(s, 0, 'l').value = 6;
    s.phase = 'sink';
    s.hiddenTiles.l = { id: 'v', effect: 'volcano' };
    s = run(s, 0, { type: 'sink', at: 'l' });
    expect(s.phase).toBe('over');
    expect(s.winners).toEqual([1]);
    expect(atlantis.view(s, null).players.map((p) => p.score)).toEqual([0, 6, 0, 0]);
    expect(atlantis.activeSeats(s)).toEqual([]);
  });
  it('2–6 player view-only bots finish finite legal games', () => {
    for (let n = 2; n <= 6; n++)
      for (let seed = 1; seed <= 3; seed++) {
        let s = setup(n, seed);
        const rng = new Rng(seed + 77);
        let steps = 0;
        while (!atlantis.isOver(s) && steps++ < 800) {
          const seat = atlantis.activeSeats(s)[0];
          const v = atlantis.view(s, seat);
          expect(v.legalActions.length).toBeGreaterThan(0);
          const a = atlantis.bot(v, seat, rng);
          s = run(s, seat, a);
          expect(new Set(s.boats.map((b) => b.at)).size).toBe(s.boats.length);
          for (const b of s.boats)
            expect(s.people.filter((p) => p.boat === b.id)).toHaveLength(
              s.people.filter((p) => p.boat === b.id && p.status === 'alive').length,
            );
        }
        expect(s.phase, `n=${n} seed=${seed} steps=${steps}`).toBe('over');
        expect(s.turnNo).toBeLessThanOrEqual(40);
      }
  }, 60000);
  it('safe island has exactly two sea neighbors', () => {
    const s = setup();
    for (const c of s.cells.filter((c) => c.kind === 'island'))
      expect(
        neighbors(s, c.id).filter((id) => s.cells.find((c) => c.id === id)!.kind === 'sea'),
      ).toHaveLength(2);
  });
  it('boat passengers may transfer to an adjacent boat', () => {
    let s = blank();
    s.boats = [
      { id: 'b1', at: 'a' },
      { id: 'b2', at: 'b' },
    ];
    const p = person(s, 0, 'a', 'b1');
    const acts = legalActions(s, 0).filter(
      (x) => x.action.type === 'movePerson' && x.action.person === p.id,
    );
    expect(acts.some((x) => x.action.type === 'movePerson' && x.action.boat === 'b2')).toBe(true);
    s = run(s, 0, { type: 'movePerson', person: p.id, to: 'b', boat: 'b2' });
    expect(s.people.find((x) => x.id === p.id)!.boat).toBe('b2');
  });
  it('a shark stops moving after it eats swimmers', () => {
    let s = blank();
    s.creatures = [{ id: 's', kind: 'shark', at: 'a' }];
    s.phase = 'creature';
    s.die = 'shark';
    s.creatureMovesLeft = 2;
    person(s, 1, 'b');
    s = run(s, 0, { type: 'moveCreature', creature: 's', to: 'b' });
    expect(s.creatureMovesLeft).toBe(0);
    expect(s.phase).toBe('defend');
    s = run(s, 1, { type: 'pass' });
    expect(s.people.some((p) => p.owner === 1 && p.status === 'alive')).toBe(false);
    expect(s.turn).toBe(1);
    expect(s.phase).toBe('ability');
  });
  it('鲸鱼可以和空船停在同一海格，只会掀翻载人的船', () => {
    let s = blank();
    s.boats = [{ id: 'b', at: 'a' }];
    s.creatures = [{ id: 'w', kind: 'whale', at: 'b' }];
    s.phase = 'creature';
    s.die = 'whale';
    s.creatureMovesLeft = 3;
    s = run(s, 0, { type: 'moveCreature', creature: 'w', to: 'a' });
    expect(s.creatures.find((m) => m.id === 'w')!.at).toBe('a');
    expect(s.boats).toEqual([{ id: 'b', at: 'a' }]);
    expect(s.phase).toBe('creature');

    let t = blank();
    t.boats = [{ id: 'b', at: 'a' }];
    const p = person(t, 0, 'a', 'b');
    t.creatures = [{ id: 'w', kind: 'whale', at: 'b' }];
    t.phase = 'creature';
    t.die = 'whale';
    t.creatureMovesLeft = 3;
    t = run(t, 0, { type: 'moveCreature', creature: 'w', to: 'a' });
    expect(t.boats).toEqual([]);
    expect(t.people.find((x) => x.id === p.id)!.boat).toBeNull();
    expect(t.people.find((x) => x.id === p.id)!.status).toBe('alive');
  });
  it('翻开的即时地形会随视图下发给所有人，并在下一回合清空', () => {
    let s = blank();
    s.phase = 'sink';
    s.hiddenTiles.l = { id: 'w', effect: 'whirlpool' };
    s = run(s, 0, { type: 'sink', at: 'l' });
    expect(atlantis.view(s, 0).reveal).toEqual({ effect: 'whirlpool', at: 'l' });
    expect(atlantis.view(s, 2).reveal).toEqual({ effect: 'whirlpool', at: 'l' });
    s = run(s, 0, { type: 'roll' });
    s = run(s, 0, { type: 'pass' });
    expect(s.reveal).toBeNull();
  });
  it('抽到手里的能力牌不会通过视图泄露给其他玩家', () => {
    let s = blank();
    s.phase = 'sink';
    s.hiddenTiles.l = { id: 'h', effect: 'repelShark' };
    s = run(s, 0, { type: 'sink', at: 'l' });
    expect(s.players[0].hand).toHaveLength(1);
    expect(atlantis.view(s, 0).reveal).toBeNull();
    expect(atlantis.view(s, 1).reveal).toBeNull();
    expect(JSON.stringify(atlantis.view(s, 1))).not.toContain('repelShark');
    expect(atlantis.view(s, 0).hand).toEqual([{ id: 'h', effect: 'repelShark' }]);
  });
});
