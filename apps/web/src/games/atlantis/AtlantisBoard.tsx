import type { at } from '@park/engine';
import { useState } from 'react';
import type { CSSProperties } from 'react';
import { Anchor, Eye, Flag, Minus, Plus, Shield, Waves } from 'lucide-react';
import { Seat } from '../../components/Seat';
import { Button, toast } from '../../components/ui';
import type { GameController } from '../../lib/controller';
import { useTurnCue } from '../shared/trick';
import { BoatGlyph, CreatureGlyph, ExplorerGlyph, PLAYER_COLORS, PLAYER_MARKS } from './art';
import './atlantis.css';

type Ctl = GameController<at.AtView, at.AtAction>;
const PHASE: Record<string, string> = {
  setupPeople: '布置探险者',
  setupBoats: '放置救生船',
  ability: '使用能力',
  move: '移动探险者与船',
  sink: '选择沉没地形',
  roll: '掷生物骰',
  creature: '移动海洋生物',
  defend: '防御响应',
  boarding: '选择获救登船者',
  over: '逃生结束',
};
const EFFECT: Record<string, string> = {
  boat: '救生船',
  shark: '鲨鱼',
  whale: '鲸鱼',
  whirlpool: '漩涡',
  volcano: '火山',
  swim: '海豚援助',
  sail: '顺风航行',
  moveShark: '迁移鲨鱼',
  moveWhale: '迁移鲸鱼',
  moveSerpent: '迁移海蛇',
  repelShark: '驱逐鲨鱼',
  repelWhale: '驱逐鲸鱼',
};
const CREATURE: Record<string, string> = { serpent: '海蛇', shark: '鲨鱼', whale: '鲸鱼' };
const TERRAIN: Record<string, string> = { beach: '沙滩', forest: '森林', mountain: '山地' };
const FILL: Record<string, string> = { beach: '#d6b375', forest: '#668e65', mountain: '#8b9393' };
const center = (c: at.AtCell) => ({ x: Math.sqrt(3) * (c.q + c.r / 2) * 25, y: c.r * 37.5 });
const hex = (x: number, y: number) =>
  Array.from({ length: 6 }, (_, i) => {
    const a = ((i * 60 - 30) * Math.PI) / 180;
    return `${x + 24 * Math.cos(a)},${y + 24 * Math.sin(a)}`;
  }).join(' ');
function sourceOf(a: at.AtAction): string | null {
  if ('person' in a) return `person:${a.person}`;
  if (a.type === 'moveBoat') return `boat:${a.boat}`;
  if (a.type === 'moveCreature') return `creature:${a.creature}`;
  if (a.type === 'playTile') return `tile:${a.tile}`;
  return null;
}

export default function AtlantisBoard({ ctl }: { ctl: Ctl }) {
  // Remount interaction state on each accepted action, including remote/timeout actions.
  return <AtlantisTurn key={`${ctl.version}-${ctl.seat}`} ctl={ctl} />;
}
function AtlantisTurn({ ctl }: { ctl: Ctl }) {
  const v = ctl.view!;
  const [source, setSource] = useState<string | null>(null);
  const [focus, setFocus] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [showRules, setShowRules] = useState(false);
  const active = ctl.seat !== null && v.activeSeats.includes(ctl.seat);
  useTurnCue(active);
  const legal = active ? v.legalActions : [];
  const relevant = legal.filter((a) => source === null || sourceOf(a.action) === source);
  const targets = new Set(relevant.map((a) => a.to).filter(Boolean));
  const cell = v.cells.find((c) => c.id === focus);
  const focused = relevant.filter(
    (a) => a.to === focus || (a.action.type === 'sink' && a.action.at === focus),
  );
  const direct = relevant.filter((a) => !a.to && !('at' in a.action));
  const points = v.cells.map(center);
  const minX = Math.min(...points.map((c) => c.x)) - 32;
  const minY = Math.min(...points.map((c) => c.y)) - 32;
  const width = Math.max(...points.map((c) => c.x)) - minX + 32;
  const height = Math.max(...points.map((c) => c.y)) - minY + 32;
  const me = ctl.seat;
  const reserve = v.people.filter((p) => p.owner === me && p.status === 'reserve');
  const remaining = (terrain: string) => v.cells.filter((c) => c.terrain === terrain).length;
  const choose = (id: string) => {
    setSource(source === id ? null : id);
  };
  const send = (a: at.AtAction) => {
    const err = ctl.act(a);
    if (err) toast(err, 'error');
  };
  const personName = (p: at.AtPerson) =>
    `${PLAYER_MARKS[p.owner]} · ${ctl.players[p.owner]?.name ?? '探险者'}${p.value === null ? '' : ` · ${p.value}分`}`;
  const describeCell = (c: at.AtCell) =>
    `${c.id} ${c.kind === 'island' ? '安全岛' : c.terrain ? TERRAIN[c.terrain] : '海面'}`;
  const actionButton = (a: at.AtLegalAction, i: number) => (
    <Button
      key={`${JSON.stringify(a.action)}-${i}`}
      size="sm"
      variant={a.action.type === 'pass' ? 'felt' : 'felt-primary'}
      disabled={!active || ctl.auto}
      onClick={() => send(a.action)}
    >
      {a.label}
    </Button>
  );

  return (
    <div className="atl">
      <header className="atl__header">
        <div>
          <span className="atl__eyebrow">ATLANTIS · CLASSIC</span>
          <h2>逃离亚特兰蒂斯</h2>
        </div>
        <div className="atl__terrain-count">
          <span>
            沙滩 <b>{remaining('beach')}</b>
          </span>
          <span>
            森林 <b>{remaining('forest')}</b>
          </span>
          <span>
            山地 <b>{remaining('mountain')}</b>
          </span>
        </div>
        <button className="atl__text-button" onClick={() => setShowRules(!showRules)}>
          规则速览
        </button>
      </header>
      <div className="atl__players">
        {v.players.map((p, i) => (
          <div
            key={i}
            className={`atl__player ${v.activeSeats.includes(i) ? 'is-active' : ''}`}
            style={{ '--player': PLAYER_COLORS[i] } as CSSProperties}
          >
            <span className="atl__player-mark">{PLAYER_MARKS[i]}</span>
            <Seat
              player={ctl.players[i]}
              active={v.activeSeats.includes(i)}
              deadline={ctl.deadlines[i]}
              size={28}
              layout="row"
              sub={
                <span>
                  获救 {p.saved} · 待救 {p.alive} · 能力 {p.tileCount}
                  {p.score !== null ? ` · ${p.score}分` : ''}
                </span>
              }
            />
          </div>
        ))}
      </div>
      {showRules && (
        <section className="atl__quick-rules">
          <b>救得多，不一定得分高。</b>
          <p>
            开局记住自己人物的分值；开始后不再显示。每回合：能力 → 3点移动 → 沉一块地形 →
            掷骰移动生物。船最多3人，人数最多者可控制，平手共享。泳者通常每回合只移动一次；离岛后不能回主岛。登上安全岛仍需一步。
          </p>
          <p>
            先沉沙滩，再森林，最后山地。海蛇攻击载人船与泳者，鲨鱼攻击泳者，鲸鱼掀翻载人船。防御阶段可使用驱逐能力或放弃。火山出现立即结算获救分值。5–6人采用人数扩展配置，不含其他扩展。
          </p>
        </section>
      )}
      <div className="atl__main">
        <section className="atl__ocean" aria-label="亚特兰蒂斯棋盘">
          <div className="atl__map-tools">
            <span>
              <Waves size={15} /> 点击格子查看人物与操作
            </span>
            <div>
              <button
                aria-label="缩小棋盘"
                disabled={zoom <= 1}
                onClick={() => setZoom(Math.max(1, zoom - 0.25))}
              >
                <Minus size={16} />
              </button>
              <button
                aria-label="放大棋盘"
                disabled={zoom >= 2}
                onClick={() => setZoom(Math.min(2, zoom + 0.25))}
              >
                <Plus size={16} />
              </button>
            </div>
          </div>
          <div className="atl__map-scroll">
            <svg
              className="atl__map"
              viewBox={`${minX} ${minY} ${width} ${height}`}
              style={{ width: `${zoom * 100}%`, minWidth: `${zoom * 100}%` }}
              role="group"
              aria-label="六边形逃生地图"
            >
              <defs>
                <radialGradient id="atl-ocean">
                  <stop stopColor="#266b79" />
                  <stop offset="1" stopColor="#103646" />
                </radialGradient>
              </defs>
              <rect
                x={minX}
                y={minY}
                width={width}
                height={height}
                rx="20"
                fill="url(#atl-ocean)"
              />
              {v.cells.map((c) => {
                const { x, y } = center(c);
                const people = v.people.filter(
                  (p) => p.at === c.id && p.status === 'alive' && !p.boat,
                );
                const boat = v.boats.find((b) => b.at === c.id);
                const passengers = boat
                  ? v.people.filter((p) => p.boat === boat.id && p.status === 'alive')
                  : [];
                const monsters = v.creatures.filter((m) => m.at === c.id);
                return (
                  <g
                    key={c.id}
                    role="button"
                    tabIndex={0}
                    aria-label={`${describeCell(c)}，${people.length}名人物${boat ? '，有船' : ''}${monsters.length ? '，有生物' : ''}`}
                    aria-pressed={focus === c.id}
                    onClick={() => setFocus(c.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setFocus(c.id);
                      }
                    }}
                    className={`atl__cell ${focus === c.id ? 'is-selected' : ''} ${targets.has(c.id) ? 'is-target' : ''}`}
                  >
                    <polygon
                      points={hex(x, y)}
                      fill={
                        c.kind === 'island' ? '#dce4b4' : c.terrain ? FILL[c.terrain] : '#1a5365'
                      }
                    />
                    {c.kind === 'island' && (
                      <g transform={`translate(${x} ${y})`}>
                        <path
                          d="M-5 12v-27l17 5-17 7"
                          fill="#568561"
                          stroke="#304d40"
                          strokeWidth="2"
                        />
                        <text y="21" textAnchor="middle" fontSize="6" fill="#263e33">
                          安全岛
                        </text>
                      </g>
                    )}
                    {c.terrain && !boat && !people.length && (
                      <text x={x} y={y + 3} textAnchor="middle" className="atl__terrain-label">
                        {TERRAIN[c.terrain]}
                      </text>
                    )}
                    {boat && (
                      <g transform={`translate(${x} ${y + 4})`}>
                        <BoatGlyph />
                        {passengers.map((p, j) => (
                          <g key={p.id} transform={`translate(${(j - 1) * 10} -6) scale(.45)`}>
                            <ExplorerGlyph color={PLAYER_COLORS[p.owner]} />
                          </g>
                        ))}
                      </g>
                    )}
                    {people.slice(0, 3).map((p, j) => (
                      <g
                        key={p.id}
                        transform={`translate(${x + (j - (Math.min(people.length, 3) - 1) / 2) * 11} ${y + (boat ? -9 : 0)}) scale(.6)`}
                      >
                        <ExplorerGlyph color={PLAYER_COLORS[p.owner]} />
                      </g>
                    ))}
                    {people.length > 3 && (
                      <text x={x + 12} y={y - 12} className="atl__count">
                        +{people.length - 3}
                      </text>
                    )}
                    {monsters.slice(0, 2).map((m, j) => (
                      <g
                        key={m.id}
                        transform={`translate(${x + (j ? 8 : -5)} ${y + (boat || people.length ? 12 : 0)}) scale(.55)`}
                      >
                        <CreatureGlyph kind={m.kind} />
                      </g>
                    ))}
                    {monsters.length > 2 && (
                      <text x={x + 12} y={y + 16} className="atl__count">
                        +{monsters.length - 2}
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>
          </div>
          <div className="atl__legend">
            <span>人物颜色对应座位 A–F</span>
            <span>金色边框：可选目标</span>
            <span>最终才揭晓分值</span>
          </div>
        </section>
        <aside className="atl__side">
          <section className={`atl__phase ${active ? 'is-mine' : ''}`} aria-live="polite">
            <div className="atl__eyebrow">
              第 {v.turnNo} 回合 ·{' '}
              {me === null
                ? '观战'
                : active
                  ? '轮到你了'
                  : `等待 ${ctl.players[v.activeSeats[0] ?? v.turn]?.name ?? '其他玩家'}`}
            </div>
            <h3>
              {v.phase === 'defend' ? <Shield size={19} /> : <Anchor size={19} />}
              {PHASE[v.phase] ?? v.phase}
            </h3>
            {v.phase === 'move' && (
              <p>
                剩余 <b>{v.movesLeft}</b> 点移动
              </p>
            )}
            {v.die && (
              <p>
                生物骰：{CREATURE[v.die]}
                {v.phase === 'creature' ? ` · 剩余${v.creatureMovesLeft}步` : ''}
              </p>
            )}
            {ctl.auto && <p>托管中，请先取消托管再操作。</p>}
            {source && (
              <button className="atl__text-button" onClick={() => setSource(null)}>
                取消所选单位 / 能力
              </button>
            )}
          </section>
          {reserve.length > 0 && (
            <section className="atl__panel">
              <h4>待布置人物 · 请记住分值</h4>
              <div className="atl__choices">
                {reserve.map((p, i) => (
                  <button
                    key={p.id}
                    disabled={!active}
                    className={source === `person:${p.id}` ? 'is-picked' : ''}
                    onClick={() => choose(`person:${p.id}`)}
                  >
                    人物 {i + 1}
                    <b>{p.value ?? '?'}分</b>
                  </button>
                ))}
              </div>
              <p className="atl__hint">先选人物，再点地图上的目标格。</p>
            </section>
          )}
          {cell && (
            <section className="atl__panel">
              <h4>{describeCell(cell)}</h4>
              <div className="atl__units">
                {v.people
                  .filter((p) => p.at === cell.id && p.status === 'alive')
                  .map((p) => (
                    <button
                      key={p.id}
                      className={source === `person:${p.id}` ? 'is-picked' : ''}
                      onClick={() => choose(`person:${p.id}`)}
                      disabled={!legal.some((a) => sourceOf(a.action) === `person:${p.id}`)}
                    >
                      <i style={{ background: PLAYER_COLORS[p.owner] }} />
                      {personName(p)}
                      {p.boat ? '（船上）' : cell.kind === 'sea' ? '（泳者）' : ''}
                    </button>
                  ))}
                {v.boats
                  .filter((b) => b.at === cell.id)
                  .map((b) => (
                    <button
                      key={b.id}
                      className={source === `boat:${b.id}` ? 'is-picked' : ''}
                      disabled={!legal.some((a) => sourceOf(a.action) === `boat:${b.id}`)}
                      onClick={() => choose(`boat:${b.id}`)}
                    >
                      救生船 ·{' '}
                      {v.people.filter((p) => p.boat === b.id && p.status === 'alive').length}/3
                    </button>
                  ))}
                {v.creatures
                  .filter((m) => m.at === cell.id)
                  .map((m) => (
                    <button
                      key={m.id}
                      className={source === `creature:${m.id}` ? 'is-picked' : ''}
                      disabled={!legal.some((a) => sourceOf(a.action) === `creature:${m.id}`)}
                      onClick={() => choose(`creature:${m.id}`)}
                    >
                      {CREATURE[m.kind]}
                    </button>
                  ))}
              </div>
              <div className="atl__actions">{focused.map(actionButton)}</div>
              {active && !focused.length && (
                <p className="atl__hint">选择这里的单位，或点击金色目标格。</p>
              )}
            </section>
          )}
          {direct.length > 0 && (
            <div className="atl__actions atl__panel">{direct.map(actionButton)}</div>
          )}
          {!focus && active && (
            <p className="atl__hint">
              {v.phase === 'setupPeople'
                ? '选择待布置人物和目标地形。'
                : v.phase === 'sink'
                  ? '点击金色边框地形，然后确认沉没。'
                  : '点击地图选择单位或目标；操作会显示在此处。'}
            </p>
          )}
          {v.hand.length > 0 && (
            <section className="atl__panel">
              <h4>
                <Eye size={15} /> 你的能力 · 仅自己可见
              </h4>
              <div className="atl__choices">
                {v.hand.map((t) => (
                  <button
                    key={t.id}
                    className={source === `tile:${t.id}` ? 'is-picked' : ''}
                    disabled={!legal.some((a) => sourceOf(a.action) === `tile:${t.id}`)}
                    onClick={() => choose(`tile:${t.id}`)}
                  >
                    {EFFECT[t.effect] ?? t.effect}
                  </button>
                ))}
              </div>
            </section>
          )}
          {v.phase === 'over' && (
            <section className="atl__result">
              <Flag size={24} />
              <h3>{v.winners.map((s) => ctl.players[s]?.name).join('、')} 获胜</h3>
              <p>{v.endReason}</p>
              {v.players.map((p, i) => (
                <div key={i}>
                  <span>
                    {PLAYER_MARKS[i]} · {p.name}
                  </span>
                  <b>
                    {p.score ?? 0} 分 / 获救 {p.saved} 人
                  </b>
                </div>
              ))}
              <div className="atl__actions">
                <Button onClick={() => ctl.leave()}>返回大厅</Button>
                {ctl.canRestart && (
                  <Button variant="primary" onClick={() => ctl.restart()}>
                    再来一局
                  </Button>
                )}
              </div>
            </section>
          )}
          <details className="atl__log" open>
            <summary>航海日志</summary>
            <ol>
              {v.log.slice(-10).map((line, i) => (
                <li key={i}>{line}</li>
              ))}
            </ol>
          </details>
        </aside>
      </div>
    </div>
  );
}
