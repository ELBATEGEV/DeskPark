import type { at } from '@park/engine';
import { describe, expect, it } from 'vitest';
import { needsConfirm, resolveClick, sinkInfo, sourceOf } from '../src/games/atlantis/interaction';

const place = (person: string, to: string): at.AtLegalAction => ({
  label: '放置人物',
  action: { type: 'placePerson', person, to },
  to,
});
const step = (person: string, from: string, to: string): at.AtLegalAction => ({
  label: '游泳',
  action: { type: 'movePerson', person, to },
  from,
  to,
});
const board = (person: string, at: string): at.AtLegalAction => ({
  label: '登船',
  action: { type: 'movePerson', person, at, boat: 'b1' },
  from: at,
  to: at,
});
const sink = (cell: string): at.AtLegalAction => ({
  label: '移除地形',
  action: { type: 'sink', at: cell },
  to: cell,
});
const pass: at.AtLegalAction = { label: '跳过', action: { type: 'pass' } };

describe('亚特兰蒂斯点击规则', () => {
  it('开局：点空地一步放置已选中的人物', () => {
    const legal = [place('p1', 'a'), place('p1', 'b')];
    expect(resolveClick(legal, null, 'a')).toEqual({ kind: 'act', actions: [legal[0]] });
    expect(resolveClick(legal, null, 'zzz')).toEqual({ kind: 'none' });
  });
  it('点自己的人物是选中，而不是移动', () => {
    const legal = [step('p1', 'a', 'b'), step('p1', 'a', 'c')];
    expect(resolveClick(legal, null, 'a')).toEqual({ kind: 'select', source: 'person:p1' });
  });
  it('已选中时，点目标格执行；多个候选交给玩家挑', () => {
    const legal = [step('p1', 'a', 'b'), board('p1', 'b'), step('p1', 'a', 'c')];
    expect(resolveClick(legal, 'person:p1', 'b')).toEqual({
      kind: 'act',
      actions: [legal[0], legal[1]],
    });
    expect(resolveClick(legal, 'person:p1', 'c')).toEqual({ kind: 'act', actions: [legal[2]] });
  });
  it('已选中时，点其他地方的另一单位改为选中它', () => {
    const legal = [step('p1', 'a', 'b'), step('p2', 'd', 'e')];
    expect(resolveClick(legal, 'person:p1', 'd')).toEqual({ kind: 'select', source: 'person:p2' });
  });
  it('沉没永远需要确认，其余单步操作直接执行', () => {
    expect(needsConfirm([sink('a')])).toBe(true);
    expect(needsConfirm([pass])).toBe(false);
    expect(needsConfirm([step('p1', 'a', 'b'), board('p1', 'b')])).toBe(true);
  });
  it('认得出动作属于谁', () => {
    expect(sourceOf(place('p1', 'a').action)).toBe('person:p1');
    expect(sourceOf({ type: 'moveBoat', boat: 'b1', to: 'x' })).toBe('boat:b1');
    expect(sourceOf({ type: 'moveCreature', creature: 'm1', to: 'x' })).toBe('creature:m1');
    expect(sourceOf({ type: 'playTile', tile: 't1' })).toBe('tile:t1');
    expect(sourceOf({ type: 'pass' })).toBeNull();
  });

  it('沉没阶段按沙滩 → 森林 → 山地的顺序，只提示临海地形', () => {
    const cell = (id: string, q: number, r: number, terrain: at.AtTerrain | null): at.AtCell => ({
      id,
      q,
      r,
      kind: terrain ? 'land' : 'sea',
      terrain,
    });
    const cells = [
      cell('sea', 0, 0, null),
      cell('beach1', 1, 0, 'beach'),
      cell('beach2', 3, 0, 'beach'),
      cell('forest1', 0, 1, 'forest'),
    ];
    const info = sinkInfo(cells, []);
    expect(info.terrain).toBe('beach');
    expect(info.remaining).toBe(2);
    // 只有贴着海面的沙滩现在能沉
    expect([...info.removable]).toEqual(['beach1']);
  });
  it('同类地形都被围住时，全部都可以作为最后一块移除', () => {
    const cells: at.AtCell[] = [
      { id: 'a', q: 0, r: 0, kind: 'land', terrain: 'mountain' },
      { id: 'b', q: 2, r: 0, kind: 'land', terrain: 'mountain' },
    ];
    const info = sinkInfo(cells, []);
    expect(info.terrain).toBe('mountain');
    expect(info.removable.size).toBe(2);
  });
  it('轮到自己时以服务端给出的可沉列表为准', () => {
    const cells: at.AtCell[] = [
      { id: 'x', q: 0, r: 0, kind: 'land', terrain: 'beach' },
      { id: 'y', q: 1, r: 0, kind: 'land', terrain: 'beach' },
      { id: 's', q: 2, r: 0, kind: 'sea', terrain: null },
    ];
    const info = sinkInfo(cells, [sink('y')]);
    expect([...info.removable]).toEqual(['y']);
  });
  it('没有陆地时没有沉没阶段', () => {
    expect(sinkInfo([{ id: 's', q: 0, r: 0, kind: 'sea', terrain: null }], []).terrain).toBeNull();
  });
});
