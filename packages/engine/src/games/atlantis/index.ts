import { clone } from '../../core/clone';
import { Rng } from '../../core/rng';
import type { GameDefinition } from '../../core/types';
import type { AtState, AtAction, AtView, AtOptions, AtEffect, AtPhase } from './shared';
import { makeBoard } from './geometry';
import {
  activeSeats,
  cell,
  creatureName,
  legalActions,
  neighbors,
  passengers,
  sameAction,
} from './rules';
import { atBot } from './bot';
export * from './shared';
export * as geo from './geometry';
export { legalActions, neighbors, controls, sinkable } from './rules';
const immediate: AtEffect[] = ['boat', 'shark', 'whale', 'whirlpool', 'volcano'];
/** Physical tile inventory transcribed from the 2016 component census; see RULES.md. */
const distributions: Record<string, Partial<Record<AtEffect, number>>> = {
  beach: {
    whale: 3,
    shark: 3,
    boat: 1,
    swim: 3,
    sail: 2,
    moveWhale: 1,
    moveShark: 1,
    moveSerpent: 1,
    repelShark: 1,
  },
  forest: {
    whirlpool: 2,
    whale: 2,
    shark: 2,
    boat: 3,
    swim: 1,
    moveWhale: 1,
    moveShark: 1,
    moveSerpent: 1,
    repelWhale: 2,
    repelShark: 1,
  },
  mountain: { whirlpool: 4, shark: 1, repelWhale: 1, repelShark: 1, volcano: 1 },
};
function log(st: AtState, text: string) {
  st.log.push(text);
  if (st.log.length > 40) st.log.shift();
}
function finish(st: AtState, reason: string) {
  st.phase = 'over';
  st.defense = null;
  st.endReason = reason;
  const scores = st.players.map((_, s) =>
    st.people.filter((p) => p.owner === s && p.status === 'saved').reduce((n, p) => n + p.value, 0),
  );
  let winners = scores.map((_, s) => s).filter((s) => scores[s] === Math.max(...scores));
  if (st.players.length >= 5) {
    const saved = st.players.map(
      (_, s) => st.people.filter((p) => p.owner === s && p.status === 'saved').length,
    );
    const max = Math.max(...winners.map((s) => saved[s]));
    winners = winners.filter((s) => saved[s] === max);
    const min = Math.min(...winners.map((s) => st.players[s].turns));
    winners = winners.filter((s) => st.players[s].turns === min);
  }
  st.winners = winners;
  log(st, reason);
}
function startTurn(st: AtState, seat: number) {
  st.turn = seat;
  st.turnNo++;
  st.players[seat].turns++;
  st.phase = 'ability';
  st.reveal = null;
  st.movesLeft = 3;
  st.swum = [];
  st.die = null;
  st.creatureMovesLeft = 0;
  st.movedCreature = null;
}
function nextTurn(st: AtState) {
  startTurn(st, (st.turn + 1) % st.players.length);
}
function dead(st: AtState, id: string) {
  const p = st.people.find((p) => p.id === id)!;
  p.status = 'dead';
  p.at = null;
  p.boat = null;
}
function movePerson(st: AtState, id: string, to: string, boat?: string) {
  const p = st.people.find((p) => p.id === id)!;
  const swimming = !p.boat && p.at && cell(st, p.at).kind === 'sea';
  p.at = to;
  p.boat = boat ?? null;
  if (swimming || (!boat && cell(st, to).kind === 'sea')) st.swum.push(id);
  if (cell(st, to).kind === 'island') {
    p.status = 'saved';
    p.boat = null;
    log(st, `${st.players[p.owner].name} 的一名人物获救`);
  }
}
function moveBoat(st: AtState, id: string, to: string) {
  st.boats.find((b) => b.id === id)!.at = to;
  for (const p of passengers(st, id)) p.at = to;
}
/** Resolve static danger without reactions: self-entry, spawned creatures, falling swimmers. */
function danger(st: AtState, at: string) {
  const kinds = st.creatures.filter((m) => m.at === at).map((m) => m.kind);
  if (kinds.includes('serpent')) {
    for (const b of [...st.boats.filter((b) => b.at === at && passengers(st, b.id).length)]) {
      for (const p of passengers(st, b.id)) dead(st, p.id);
      st.boats = st.boats.filter((x) => x.id !== b.id);
    }
  }
  if (kinds.includes('whale'))
    for (const b of [...st.boats.filter((b) => b.at === at && passengers(st, b.id).length)]) {
      for (const p of passengers(st, b.id)) p.boat = null;
      st.boats = st.boats.filter((x) => x.id !== b.id);
    }
  if (kinds.includes('shark') || kinds.includes('serpent'))
    for (const p of st.people.filter((p) => p.status === 'alive' && p.at === at && !p.boat))
      dead(st, p.id);
}
function afterDefense(st: AtState, repelled: boolean) {
  const d = st.defense!;
  st.defense = null;
  if (repelled) st.creatures = st.creatures.filter((m) => m.id !== d.creature);
  else danger(st, d.at);
  st.phase = d.resume;
  if (st.phase === 'creature') nextTurn(st);
}
function attack(st: AtState, id: string, resume: AtPhase) {
  const m = st.creatures.find((m) => m.id === id)!;
  const swimmers = st.people.filter((p) => p.status === 'alive' && p.at === m.at && !p.boat);
  const boats = st.boats.filter((b) => b.at === m.at && passengers(st, b.id).length);
  const hit =
    m.kind === 'shark'
      ? swimmers.length > 0
      : m.kind === 'whale'
        ? boats.length > 0
        : swimmers.length > 0 || boats.length > 0;
  if (!hit) return false;
  // Public eligibility only; holding a defense card never affects the response queue.
  const victims = st.players
    .map((_, s) => s)
    .filter(
      (s) =>
        s !== st.turn &&
        (m.kind === 'shark'
          ? swimmers.some((p) => p.owner === s)
          : m.kind === 'whale' &&
            boats.some((b) => passengers(st, b.id).some((p) => p.owner === s))),
    );
  const waiting = Array.from(
    { length: st.players.length - 1 },
    (_, i) => (st.turn + i + 1) % st.players.length,
  ).filter((s) => victims.includes(s));
  if (waiting.length) {
    st.defense = { creature: id, at: m.at, waiting, resume };
    st.phase = 'defend';
  } else {
    danger(st, m.at);
    if (resume === 'creature') nextTurn(st);
  }
  return true;
}
function settle(st: AtState) {
  if (st.phase !== 'over' && !st.people.some((p) => p.status === 'alive' || p.status === 'reserve'))
    finish(st, '所有人物均已获救或遇难');
}
export const atlantis: GameDefinition<AtState, AtAction, AtView, AtOptions> = {
  meta: {
    id: 'atlantis',
    category: 'board',
    name: '逃离亚特兰蒂斯',
    nameEn: 'Survive: Escape from Atlantis',
    tagline: '在岛屿沉没前，救出价值最高的探险者',
    minPlayers: 2,
    maxPlayers: 6,
    defaultPlayers: 4,
    botDelayMs: [500, 900],
    rules: [
      '轮流放置人物与空船；人物分值放置后不可再查看。2–4人各10人，5人各8人，6人各7人。',
      '每回合开始可用一张保留能力板块，之后最多3点人物或船移动，再移除一块地形，最后掷骰移动一种海洋生物。',
      '泳者每回合只移动一次，不能返回陆地；船最多3人，人数最多者可控制（并列均可），每海格最多一船。',
      '地形按沙滩、森林、山地依次沉没；优先临海地形，封闭的低地最后移除。背面绿色效果立即执行，红色能力保留。',
      '海蛇1步，鲨鱼最多2步，鲸鱼最多3步。鲨鱼吃泳者，鲸鱼毁载人船，海蛇同时摧毁载人船和人物。空船不受袭击。',
      '他人移动鲨鱼或鲸鱼来袭时可使用对应防御板块，消灭来袭生物；所有公开符合条件的被攻击者都可回应或放弃。',
      '火山揭示或所有人物离场时结束，仅获救人物计分；5–6人平分再比获救人数、较少已进行回合数。',
    ],
  },
  defaultOptions: {},
  optionFields: [],
  setup({ players, seed }) {
    if (players.length < 2 || players.length > 6) throw new Error('需要2至6位玩家');
    const rng = new Rng(seed);
    const first = rng.int(players.length);
    const board = makeBoard(rng);
    const st: AtState = {
      rng: 0,
      phase: 'setupPeople',
      turn: first,
      first,
      turnNo: 0,
      cells: board.cells,
      creatures: board.creatures,
      people: [],
      boats: [],
      players: players.map((p) => ({ name: p.name, hand: [], turns: 0 })),
      boarding: null,
      hiddenTiles: {},
      setupStep: 0,
      boatOrder: [],
      movesLeft: 0,
      swum: [],
      die: null,
      creatureMovesLeft: 0,
      movedCreature: null,
      defense: null,
      log: [],
      winners: [],
      endReason: null,
      serial: 0,
      reveal: null,
    };
    const values =
      players.length === 5
        ? [1, 1, 2, 2, 3, 4, 5, 6]
        : players.length === 6
          ? [1, 1, 2, 3, 4, 5, 6]
          : [1, 1, 1, 2, 2, 3, 3, 4, 5, 6];
    // Random IDs and randomized array order are independent of point values.
    const ids = rng.shuffle(
      Array.from({ length: values.length * players.length }, (_, i) => `p${i}`),
    );
    players.forEach((_, owner) => {
      for (const value of rng.shuffle([...values]))
        st.people.push({ id: ids.pop()!, owner, value, at: null, boat: null, status: 'reserve' });
    });
    rng.shuffle(st.people);
    for (const terrain of ['beach', 'forest', 'mountain']) {
      const effects = rng.shuffle(
        Object.entries(distributions[terrain]).flatMap(([effect, count]) =>
          Array<AtEffect>(count!).fill(effect as AtEffect),
        ),
      );
      for (const c of st.cells.filter((c) => c.terrain === terrain))
        st.hiddenTiles[c.id] = { id: `t${++st.serial}`, effect: effects.pop()! };
    }
    const quotas =
      players.length === 5
        ? [1, 1, 2, 2, 2]
        : players.length === 6
          ? [1, 1, 1, 1, 2, 2]
          : players.map(() => 2);
    for (let round = 0; round < 2; round++)
      for (let i = 0; i < players.length; i++)
        if (quotas[i] > round) st.boatOrder.push((first + i) % players.length);
    st.rng = rng.state;
    return st;
  },
  activeSeats,
  validate(st, seat, action) {
    return legalActions(st, seat).some((x) => sameAction(action, x.action))
      ? null
      : '当前阶段不允许该动作或参数无效';
  },
  apply(prev, seat, action) {
    if (!legalActions(prev, seat).some((x) => sameAction(action, x.action)))
      throw new Error('非法动作');
    const st = clone(prev);
    switch (action.type) {
      case 'placePerson': {
        const p = st.people.find((p) => p.id === action.person)!;
        p.at = action.to;
        p.status = 'alive';
        st.setupStep++;
        if (st.people.some((p) => p.status === 'reserve'))
          st.turn = (st.turn + 1) % st.players.length;
        else {
          st.phase = 'setupBoats';
          st.setupStep = 0;
          st.turn = st.boatOrder[0];
        }
        break;
      }
      case 'placeBoat':
        st.boats.push({ id: `b${++st.serial}`, at: action.to });
        st.setupStep++;
        if (st.setupStep === st.boatOrder.length) startTurn(st, st.first);
        else st.turn = st.boatOrder[st.setupStep];
        break;
      case 'boardPerson': {
        st.people.find((p) => p.id === action.person)!.boat = st.boarding!.boat;
        st.boarding!.remaining--;
        if (!st.boarding!.remaining) {
          st.boarding = null;
          st.phase = 'roll';
        }
        break;
      }
      case 'movePerson':
        movePerson(st, action.person, action.to, action.boat);
        st.movesLeft--;
        danger(st, action.to);
        if (!st.movesLeft) st.phase = 'sink';
        break;
      case 'moveBoat':
        moveBoat(st, action.boat, action.to);
        st.movesLeft--;
        danger(st, action.to);
        if (!st.movesLeft) st.phase = 'sink';
        break;
      case 'sink': {
        const c = cell(st, action.at);
        c.kind = 'sea';
        c.terrain = null;
        const tile = st.hiddenTiles[c.id];
        delete st.hiddenTiles[c.id];
        st.phase = 'roll';
        log(st, `${st.players[seat].name} 移除一块地形`);
        if (!immediate.includes(tile.effect)) {
          st.players[seat].hand.push(tile);
          break;
        }
        // 只有立即生效的地形是公开信息；抽到手里的能力牌绝不能进视图。
        st.reveal = { effect: tile.effect, at: c.id };
        log(
          st,
          `地形即时效果：${({ boat: '出现空船', shark: '出现鲨鱼', whale: '出现鲸鱼', whirlpool: '漩涡', volcano: '火山' } as Record<string, string>)[tile.effect]}`,
        );
        if (tile.effect === 'volcano') {
          finish(st, '火山爆发');
          break;
        }
        if (tile.effect === 'boat' && st.boats.length < 12) {
          const b = { id: `b${++st.serial}`, at: c.id };
          st.boats.push(b);
          const ps = st.people.filter((p) => p.status === 'alive' && p.at === c.id && !p.boat);
          if (ps.length <= 3) for (const p of ps) p.boat = b.id;
          else {
            st.boarding = { boat: b.id, remaining: 3 };
            st.phase = 'boarding';
          }
        }
        if (
          (tile.effect === 'shark' || tile.effect === 'whale') &&
          st.creatures.filter((m) => m.kind === tile.effect).length < 6
        )
          st.creatures.push({ id: `m${++st.serial}`, at: c.id, kind: tile.effect });
        if (tile.effect === 'whirlpool') {
          const affected = new Set([
            c.id,
            ...neighbors(st, c.id).filter((id) => cell(st, id).kind === 'sea'),
          ]);
          for (const p of st.people.filter(
            (p) => p.status === 'alive' && p.at && affected.has(p.at),
          ))
            dead(st, p.id);
          st.boats = st.boats.filter((b) => !affected.has(b.at));
          st.creatures = st.creatures.filter((m) => !affected.has(m.at));
        } else danger(st, c.id);
        break;
      }
      case 'roll': {
        const rng = new Rng(st.rng);
        st.die = (['serpent', 'shark', 'whale'] as const)[rng.int(3)];
        st.rng = rng.state;
        st.creatureMovesLeft = { serpent: 1, shark: 2, whale: 3 }[st.die];
        st.movedCreature = null;
        st.phase = 'creature';
        log(st, `生物骰：${creatureName[st.die]}`);
        break;
      }
      case 'moveCreature': {
        st.creatures.find((m) => m.id === action.creature)!.at = action.to;
        st.movedCreature = action.creature;
        st.creatureMovesLeft--;
        const hit = attack(st, action.creature, 'creature');
        // A shark stops after eating swimmers; a whale stops after capsizing a ship.
        if (hit) st.creatureMovesLeft = 0;
        if (!hit && !st.creatureMovesLeft) nextTurn(st);
        break;
      }
      case 'playTile': {
        const i = st.players[seat].hand.findIndex((t) => t.id === action.tile);
        const tile = st.players[seat].hand.splice(i, 1)[0];
        log(st, `${st.players[seat].name} 使用能力：${tile.effect}`);
        if (st.phase === 'defend') {
          afterDefense(st, true);
          break;
        }
        if (tile.effect === 'swim') {
          const swum = [...st.swum];
          movePerson(st, action.target!, action.to!);
          st.swum = swum;
        } else if (tile.effect === 'sail') moveBoat(st, action.target!, action.to!);
        else st.creatures.find((m) => m.id === action.target)!.at = action.to!;
        danger(st, action.to!);
        st.phase = 'move';
        break;
      }
      case 'pass':
        if (st.phase === 'defend') {
          st.defense!.waiting.shift();
          if (!st.defense!.waiting.length) afterDefense(st, false);
        } else if (st.phase === 'ability') st.phase = 'move';
        else if (st.phase === 'move') st.phase = 'sink';
        else if (st.phase === 'creature') nextTurn(st);
        break;
    }
    settle(st);
    return st;
  },
  view(st, seat) {
    const over = st.phase === 'over';
    const valid = seat !== null && Number.isInteger(seat) && seat >= 0 && seat < st.players.length;
    return clone({
      seat: valid ? seat : null,
      phase: st.phase,
      turn: st.turn,
      turnNo: st.turnNo,
      activeSeats: activeSeats(st),
      cells: st.cells,
      people: st.people.map((p) => ({
        ...p,
        value: over || (valid && seat === p.owner && p.status === 'reserve') ? p.value : null,
      })),
      boats: st.boats,
      creatures: st.creatures,
      players: st.players.map((p, s) => ({
        name: p.name,
        alive: st.people.filter((x) => x.owner === s && x.status === 'alive').length,
        saved: st.people.filter((x) => x.owner === s && x.status === 'saved').length,
        dead: st.people.filter((x) => x.owner === s && x.status === 'dead').length,
        tileCount: p.hand.length,
        score: over
          ? st.people
              .filter((x) => x.owner === s && x.status === 'saved')
              .reduce((n, x) => n + x.value, 0)
          : null,
      })),
      hand: valid ? st.players[seat!].hand : [],
      legalActions: valid ? legalActions(st, seat!) : [],
      movesLeft: st.movesLeft,
      die: st.die,
      creatureMovesLeft: st.creatureMovesLeft,
      defense: st.defense
        ? { creature: st.defense.creature, at: st.defense.at, waiting: st.defense.waiting }
        : null,
      reveal: st.reveal,
      log: st.log,
      winners: st.winners,
      endReason: st.endReason,
    });
  },
  isOver: (st) => st.phase === 'over',
  bot: atBot,
};
