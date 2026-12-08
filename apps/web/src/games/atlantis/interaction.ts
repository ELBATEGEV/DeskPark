import type { at } from '@park/engine';

/** 动作来自哪个人物 / 哪艘船 / 哪只生物 / 哪张手牌 */
export function sourceOf(a: at.AtAction): string | null {
  if ('person' in a) return `person:${a.person}`;
  if (a.type === 'moveBoat') return `boat:${a.boat}`;
  if (a.type === 'moveCreature') return `creature:${a.creature}`;
  if (a.type === 'playTile') return `tile:${a.tile}`;
  return null;
}

export type ClickResult =
  | { kind: 'select'; source: string }
  | { kind: 'act'; actions: at.AtLegalAction[] }
  | { kind: 'none' };

/**
 * 点格子的含义，按优先级：
 * 1. 已选中单位，且这一格是它的目标 → 执行（多个候选时交给调用方让玩家挑）
 * 2. 这一格有自己可操作的单位 → 选中它（人物优先于船和生物）
 * 3. 否则看这一格是否有不依赖选中单位的动作（沉地形、放船、登船）
 */
export function resolveClick(
  legal: at.AtLegalAction[],
  selected: string | null,
  cellId: string,
): ClickResult {
  if (selected) {
    const to = legal.filter((a) => a.to === cellId && sourceOf(a.action) === selected);
    if (to.length) return { kind: 'act', actions: to };
  }
  const mine = legal.filter((a) => a.from === cellId && sourceOf(a.action));
  if (mine.length) {
    const prefer = mine.find((a) => sourceOf(a.action)?.startsWith('person:')) ?? mine[0];
    return { kind: 'select', source: sourceOf(prefer.action)! };
  }
  const all = legal.filter((a) => a.to === cellId);
  return all.length ? { kind: 'act', actions: all } : { kind: 'none' };
}

/** 需要玩家再确认一次的动作：不可逆的沉没，以及一格有多个候选 */
export const IRREVERSIBLE = new Set<at.AtAction['type']>(['sink']);

export function needsConfirm(actions: at.AtLegalAction[]): boolean {
  return actions.length > 1 || IRREVERSIBLE.has(actions[0].action.type);
}

const isAdjacent = (a: at.AtCell, b: at.AtCell) => {
  const dq = b.q - a.q;
  const dr = b.r - a.r;
  return Math.max(Math.abs(dq), Math.abs(dr), Math.abs(dq + dr)) === 1;
};

export interface SinkInfo {
  /** 当前回合必须先沉的地形类型；没有陆地时为 null */
  terrain: at.AtTerrain | null;
  /** 这一格现在就能移除 */
  removable: Set<string>;
  /** 该地形还剩多少块 */
  remaining: number;
}

/**
 * 沉没顺序提示：沙滩 → 森林 → 山地，且只沉临海的地形；
 * 被更高地形包围的低地要等同类都沉完才能动。
 */
export function sinkInfo(cells: at.AtCell[], legal: at.AtLegalAction[]): SinkInfo {
  const order: at.AtTerrain[] = ['beach', 'forest', 'mountain'];
  const terrain = order.find((t) => cells.some((c) => c.terrain === t)) ?? null;
  const removable = new Set<string>();
  for (const a of legal) if (a.action.type === 'sink' && a.to) removable.add(a.to);
  if (!removable.size && terrain) {
    const land = cells.filter((c) => c.terrain === terrain);
    const sea = cells.filter((c) => c.kind === 'sea');
    const coast = land.filter((c) => sea.some((s) => isAdjacent(c, s)));
    for (const c of coast.length ? coast : land) removable.add(c.id);
  }
  const remaining = terrain ? cells.filter((c) => c.terrain === terrain).length : 0;
  return { terrain, removable, remaining };
}
