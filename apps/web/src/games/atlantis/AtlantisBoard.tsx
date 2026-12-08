import type { at } from '@park/engine';
import { Minus, Plus, Eye, Flag, Anchor, Shield, Waves } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { CSSProperties } from 'react';
import { Seat } from '../../components/Seat';
import { Button, Sheet, toast } from '../../components/ui';
import type { GameController } from '../../lib/controller';
import { useTurnCue } from '../shared/trick';
import { BoatGlyph, CreatureGlyph, ExplorerGlyph, PLAYER_COLORS, PLAYER_MARKS } from './art';
import { needsConfirm, resolveClick, sinkInfo, sourceOf } from './interaction';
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
/** 每个地形效果 / 能力的一句话说明，界面上直接展开讲清楚 */
const EFFECT_DESC: Record<string, string> = {
  boat: '这一格出现一艘空船；落水者会先上船，最多 3 人',
  shark: '这一格出现鲨鱼，立刻吃掉停留在这里的泳者',
  whale: '这一格出现鲸鱼；鲸鱼只掀翻有人的船，空船可以和它停在同一格',
  whirlpool: '清除这一格以及相邻海格里所有的泳者、船和海洋生物',
  volcano: '火山爆发，本局立即结束并结算获救人物的分值',
  swim: '让一名自己的泳者额外移动 1–3 格，不占用本回合的游泳次数',
  sail: '让自己控制的一艘船额外移动 1–3 格',
  moveShark: '把场上任意一条鲨鱼移到任意空海格',
  moveWhale: '把场上任意一条鲸鱼移到任意空海格',
  moveSerpent: '把场上任意一条海蛇移到任意空海格',
  repelShark: '别人回合里鲨鱼要吃你的泳者时打出，直接移除这条鲨鱼',
  repelWhale: '别人回合里鲸鱼要掀翻你的船时打出，直接移除这条鲸鱼',
};
const TERRAIN: Record<string, string> = { beach: '沙滩', forest: '森林', mountain: '山地' };
const FILL: Record<string, string> = { beach: '#d6b375', forest: '#668e65', mountain: '#8b9393' };
const center = (c: at.AtCell) => ({
  x: Math.sqrt(3) * (c.q + c.r / 2) * 25,
  y: c.r * 37.5,
});
const hexPoints = (x: number, y: number) =>
  Array.from({ length: 6 }, (_, i) => {
    const a = ((i * 60 - 30) * Math.PI) / 180;
    return `${(x + 24 * Math.cos(a)).toFixed(2)},${(y + 24 * Math.sin(a)).toFixed(2)}`;
  }).join(' ');

/** 逃离亚特兰蒂斯棋盘。交互原则：点单位选中 → 点高亮格执行；只有一格可选时一步完成。 */
export default function AtlantisBoard({ ctl }: { ctl: Ctl }) {
  const v = ctl.view!;
  const me = ctl.seat;
  const active = me !== null && v.activeSeats.includes(me);
  const legal = active ? v.legalActions : [];
  const [source, setSource] = useState<string | null>(null);
  const [pending, setPending] = useState<at.AtLegalAction[] | null>(null);
  const [zoom, setZoom] = useState(1);
  const [showRules, setShowRules] = useState(false);
  useTurnCue(active);

  // 动作被接受后只清空临时选择，不重挂棋盘：地图滚动位置得以保留。
  useEffect(() => {
    setPending(null);
    setSource(null);
  }, [ctl.version]);

  const reserve =
    me === null ? [] : v.people.filter((p) => p.owner === me && p.status === 'reserve');
  const autoSource = v.phase === 'setupPeople' && reserve.length ? `person:${reserve[0].id}` : null;
  const effectiveSource =
    source && legal.some((a) => sourceOf(a.action) === source) ? source : autoSource;
  const selected = legal.filter((a) => sourceOf(a.action) === effectiveSource);
  const targets = new Set(selected.map((a) => a.to).filter((x): x is string => !!x));
  // 没选中单位时，把自己能操作的位置轻轻标出来，提示"这里可以点"
  const ownUnits = new Set(legal.map((a) => a.from).filter((x): x is string => !!x));
  const sourceCell = effectiveSource
    ? (legal.find((a) => sourceOf(a.action) === effectiveSource)?.from ?? null)
    : null;
  const direct = legal.filter((a) => !a.to && sourceOf(a.action) === null);
  // 沉没阶段：提示当前必须先沉哪种地形，并区分"现在能沉"与"同类但要等"
  const sink = sinkInfo(v.cells, legal);
  const sinkPhase = v.phase === 'sink' && sink.terrain !== null;
  const defense = legal.filter((a) => a.action.type === 'playTile' && !a.to);

  const send = (a: at.AtAction) => {
    const err = ctl.act(a);
    if (err) toast(err, 'error');
  };
  const choose = (list: at.AtLegalAction[]) => {
    if (!list.length) return;
    if (!needsConfirm(list)) {
      send(list[0].action);
      return;
    }
    setPending(list);
  };
  const clickCell = (id: string) => {
    if (!active || ctl.auto) return;
    if (sinkPhase) {
      const target = v.cells.find((c) => c.id === id);
      if (target?.terrain === sink.terrain && !sink.removable.has(id)) {
        toast(`这块${TERRAIN[sink.terrain!]}被更高的地形围住，要等同类都沉完才能移除`);
        return;
      }
    }
    const hit = resolveClick(legal, effectiveSource, id);
    if (hit.kind === 'select') {
      setPending(null);
      setSource(hit.source);
      return;
    }
    if (hit.kind === 'act') return choose(hit.actions);
    toast('这里现在没有可执行的操作');
  };
  const pickTile = (t: at.AtTileCard) => {
    const quick = legal.find(
      (a) => a.action.type === 'playTile' && a.action.tile === t.id && !a.to,
    );
    if (quick) return send(quick.action);
    setPending(null);
    setSource(`tile:${t.id}`);
  };

  const points = v.cells.map(center);
  const minX = Math.min(...points.map((c) => c.x)) - 30;
  const minY = Math.min(...points.map((c) => c.y)) - 30;
  const width = Math.max(...points.map((c) => c.x)) - minX + 30;
  const height = Math.max(...points.map((c) => c.y)) - minY + 30;
  const remaining = (terrain: string) => v.cells.filter((c) => c.terrain === terrain).length;
  const phaseText = PHASE[v.phase] ?? v.phase;
  const turnName = ctl.players[v.activeSeats[0] ?? v.turn]?.name ?? '';
  const hint =
    v.phase === 'setupPeople'
      ? '已自动选中一名人物：点空地放下（点人物可换）'
      : v.phase === 'setupBoats'
        ? '点海岸旁的高亮海格放置空船'
        : v.phase === 'ability'
          ? '可用手牌能力（可选），否则点「跳过」'
          : v.phase === 'move'
            ? '点自己的人物 / 船选中，再点高亮格移动'
            : v.phase === 'sink'
              ? '点高亮地形，再点底部的「沉没」确认'
              : v.phase === 'roll'
                ? '点「掷生物骰」'
                : v.phase === 'creature'
                  ? '点海洋生物群选中，再点高亮海格移动'
                  : v.phase === 'defend'
                    ? '打出防御能力，或点「放弃」'
                    : v.phase === 'boarding'
                      ? '从落水者中选择登船的人物'
                      : '';
  const describeCell = (c: at.AtCell) =>
    c.kind === 'island' ? '安全岛' : c.terrain ? TERRAIN[c.terrain] : '海面';

  return (
    <div className="atl">
      <header className="atl__header">
        <div>
          <span className="atl__eyebrow">ATLANTIS · CLASSIC</span>
          <h2>逃离亚特兰蒂斯</h2>
        </div>
        <div className="atl__terrain-count">
          {(['beach', 'forest', 'mountain'] as const).map((t) => (
            <span key={t} className={sinkPhase && sink.terrain === t ? 'is-active' : ''}>
              {TERRAIN[t]} <b>{remaining(t)}</b>
            </span>
          ))}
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
              size={26}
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
            开局记住自己人物的分值；开始后不再显示。每回合：能力 → 3 点移动 → 沉一块地形 →
            掷骰移动生物。船最多 3 人，人数最多者可控制，平手共享。泳者通常每回合只移动一次；
            离岛后不能回主岛。登上安全岛仍需一步。
          </p>
          <p>
            先沉沙滩，再森林，最后山地。海蛇攻击载人船与泳者，鲨鱼攻击泳者，鲸鱼掀翻载人船；
            空船不会受鲸鱼影响，可以和它停在同一格。
            防御阶段可打出对应能力或放弃。火山出现立即结算获救分值。5–6
            人使用人数扩展配置，不含其他扩展。
          </p>
        </section>
      )}

      <div className="atl__main">
        <section className="atl__ocean" aria-label="亚特兰蒂斯棋盘">
          <div className="atl__map-tools">
            <span className="atl__step">
              <Waves size={14} />{' '}
              {sinkPhase
                ? `沉没阶段：先沉${TERRAIN[sink.terrain!]}（还剩 ${sink.remaining} 块），点金色地块`
                : active
                  ? hint
                  : `等待 ${turnName}`}
            </span>
            <div className="atl__zoom">
              <button
                aria-label="缩小棋盘"
                disabled={zoom <= 1}
                onClick={() => setZoom(Math.max(1, zoom - 0.25))}
              >
                <Minus size={15} />
              </button>
              <span className="num">{zoom}×</span>
              <button
                aria-label="放大棋盘"
                disabled={zoom >= 2.5}
                onClick={() => setZoom(Math.min(2.5, zoom + 0.25))}
              >
                <Plus size={15} />
              </button>
            </div>
          </div>

          <div className="atl__map-scroll">
            <svg
              className="atl__map"
              viewBox={`${minX} ${minY} ${width} ${height}`}
              preserveAspectRatio="xMidYMid meet"
              style={{ width: `${zoom * 100}%`, height: `${zoom * 100}%` }}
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
                const riders = boat
                  ? v.people.filter((p) => p.boat === boat.id && p.status === 'alive')
                  : [];
                const monsters = v.creatures.filter((m) => m.at === c.id);
                const cls = [
                  'atl__cell',
                  c.id === sourceCell ? 'is-source' : '',
                  targets.has(c.id) ? 'is-target' : '',
                  !effectiveSource && ownUnits.has(c.id) ? 'is-mine' : '',
                ]
                  .filter(Boolean)
                  .join(' ');
                return (
                  <g
                    key={c.id}
                    role="button"
                    tabIndex={0}
                    aria-label={`${describeCell(c)}，${people.length} 名人物${boat ? '，有船' : ''}${monsters.length ? '，有生物' : ''}`}
                    onClick={() => clickCell(c.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        clickCell(c.id);
                      }
                    }}
                    className={cls}
                  >
                    <polygon
                      points={hexPoints(x, y)}
                      fill={
                        c.kind === 'island' ? '#dce4b4' : c.terrain ? FILL[c.terrain] : '#1a5365'
                      }
                    />
                    {sinkPhase && c.terrain === sink.terrain && (
                      <polygon
                        points={hexPoints(x, y)}
                        className={sink.removable.has(c.id) ? 'atl__sink is-ready' : 'atl__sink'}
                      />
                    )}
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
                        {riders.map((p, j) => (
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
                        transform={`translate(${x + (j ? 9 : -9)} ${y - 13}) scale(.5)`}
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

          {v.reveal && (
            <div className="atl__event" role="status">
              <b>{EFFECT[v.reveal.effect] ?? v.reveal.effect}</b>
              <span>{EFFECT_DESC[v.reveal.effect]}</span>
            </div>
          )}

          <div className="atl__tray">
            {pending ? (
              <div className="atl__choices">
                {pending.map((a, i) => (
                  <Button
                    key={`${JSON.stringify(a.action)}-${i}`}
                    size="sm"
                    variant={a.action.type === 'sink' ? 'danger' : 'felt-primary'}
                    onClick={() => {
                      setPending(null);
                      send(a.action);
                    }}
                  >
                    {a.action.type === 'sink' ? `确认沉没（${a.label}）` : a.label}
                  </Button>
                ))}
                <Button size="sm" variant="felt" onClick={() => setPending(null)}>
                  取消
                </Button>
              </div>
            ) : (
              <>
                {v.phase === 'setupPeople' && reserve.length > 0 && (
                  <div className="atl__choices">
                    {reserve.map((p, i) => (
                      <button
                        key={p.id}
                        className={effectiveSource === `person:${p.id}` ? 'is-picked' : ''}
                        onClick={() => {
                          setPending(null);
                          setSource(`person:${p.id}`);
                        }}
                      >
                        人物 {i + 1} <b>{p.value ?? '?'}分</b>
                      </button>
                    ))}
                  </div>
                )}
                {direct.map((a, i) => (
                  <Button
                    key={i}
                    size="sm"
                    variant={a.action.type === 'pass' ? 'felt' : 'felt-primary'}
                    disabled={!active || ctl.auto}
                    onClick={() => send(a.action)}
                  >
                    {a.label}
                  </Button>
                ))}
                {defense.map((a, i) => (
                  <Button
                    key={`d${i}`}
                    size="sm"
                    variant="felt-primary"
                    onClick={() => send(a.action)}
                  >
                    {a.label}
                  </Button>
                ))}
                {effectiveSource && v.phase !== 'setupPeople' && (
                  <button
                    className="atl__text-button"
                    onClick={() => {
                      setSource(null);
                      setPending(null);
                    }}
                  >
                    取消选择
                  </button>
                )}
                {!direct.length && !defense.length && !reserve.length && (
                  <span className="atl__tray-hint">{active ? hint : '等待其他玩家行动…'}</span>
                )}
              </>
            )}
          </div>
        </section>

        <aside className="atl__side">
          <section className={`atl__phase ${active ? 'is-mine' : ''}`} aria-live="polite">
            <div className="atl__eyebrow">
              第 {v.turnNo} 回合 · {me === null ? '观战' : active ? '轮到你了' : `等待 ${turnName}`}
            </div>
            <h3>
              {v.phase === 'defend' ? <Shield size={18} /> : <Anchor size={18} />}
              {phaseText}
            </h3>
            {v.phase === 'move' && (
              <p>
                剩余 <b>{v.movesLeft}</b> 点移动
              </p>
            )}
            {v.die && (
              <p>
                生物骰：{CREATURE[v.die]}
                {v.phase === 'creature' ? ` · 剩余 ${v.creatureMovesLeft} 步` : ''}
              </p>
            )}
            {v.defense && (
              <p>
                正在询问 {v.defense.waiting.map((s) => ctl.players[s]?.name).join('、')} 是否防御
              </p>
            )}
            {ctl.auto && <p>托管中，请先取消托管再操作。</p>}
          </section>

          {v.hand.length > 0 && (
            <section className="atl__panel">
              <h4>
                <Eye size={15} /> 你的能力 · 仅自己可见
              </h4>
              <div className="atl__abilities">
                {v.hand.map((t) => {
                  const usable = legal.some(
                    (a) => a.action.type === 'playTile' && a.action.tile === t.id,
                  );
                  return (
                    <div key={t.id} className="atl__ability">
                      <button
                        disabled={!usable}
                        className={effectiveSource === `tile:${t.id}` ? 'is-picked' : ''}
                        onClick={() => pickTile(t)}
                      >
                        {EFFECT[t.effect] ?? t.effect}
                      </button>
                      <small>{EFFECT_DESC[t.effect]}</small>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          <section className="atl__legend-card">
            <span>
              <i className="dot" /> 人物颜色对应座位 A–F
            </span>
            <span>
              <i className="dot is-target" /> 金框 = 可点的目标
            </span>
            <span>
              <i className="dot is-sink" /> 沉没阶段：亮色 = 现在能沉
            </span>
            <span>人物分值只在结算时揭晓</span>
          </section>

          <details className="atl__log">
            <summary>航海日志</summary>
            <ol>
              {v.log.slice(-12).map((line, i) => (
                <li key={i}>{line}</li>
              ))}
            </ol>
          </details>
        </aside>
      </div>

      <Sheet
        open={v.phase === 'over'}
        dismissible={false}
        title="逃生结束"
        footer={
          <>
            <Button onClick={() => ctl.leave()}>返回大厅</Button>
            {ctl.canRestart && (
              <Button variant="primary" onClick={() => ctl.restart()}>
                再来一局
              </Button>
            )}
          </>
        }
      >
        <div className="atl__result">
          <Flag size={22} />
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
        </div>
      </Sheet>
    </div>
  );
}
