import type { ClientMessage, ServerMessage } from '@park/protocol';
import { PROTOCOL_VERSION } from '@park/protocol';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { startServer } from '../src/server';

type Srv = ReturnType<typeof startServer>;
let server: Srv;
let port = 0;

beforeAll(async () => {
  server = startServer({
    port: 0,
    host: '127.0.0.1',
    staticDir: null,
    config: { turnTimeoutMs: 5000 },
  });
  port = await server.ready;
});
afterAll(async () => {
  await server.close();
});

class TestClient {
  ws: WebSocket;
  inbox: ServerMessage[] = [];
  private waiters: { pred: (m: ServerMessage) => boolean; resolve: (m: ServerMessage) => void }[] =
    [];
  opened: Promise<void>;
  constructor() {
    this.ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
    this.opened = new Promise((r) => this.ws.once('open', () => r()));
    this.ws.on('message', (d) => {
      const m = JSON.parse(d.toString()) as ServerMessage;
      this.inbox.push(m);
      this.waiters = this.waiters.filter((w) => {
        if (w.pred(m)) {
          w.resolve(m);
          return false;
        }
        return true;
      });
    });
  }
  send(m: ClientMessage) {
    this.ws.send(JSON.stringify(m));
  }
  wait<T extends ServerMessage['t']>(
    t: T,
    pred: (m: Extract<ServerMessage, { t: T }>) => boolean = () => true,
    ms = 15000,
  ) {
    return new Promise<Extract<ServerMessage, { t: T }>>((resolve, reject) => {
      const found = this.inbox.find(
        (m) => m.t === t && pred(m as Extract<ServerMessage, { t: T }>),
      );
      if (found) return resolve(found as Extract<ServerMessage, { t: T }>);
      const timer = setTimeout(() => reject(new Error(`timeout waiting for ${t}`)), ms);
      this.waiters.push({
        pred: (m) => m.t === t && pred(m as Extract<ServerMessage, { t: T }>),
        resolve: (m) => {
          clearTimeout(timer);
          resolve(m as Extract<ServerMessage, { t: T }>);
        },
      });
    });
  }
  close() {
    this.ws.close();
  }
}

type V = {
  phase: string;
  turn: number;
  activeSeats: number[];
  legalActions: { label: string; action: unknown }[];
  people: { value: number | null; status: string }[];
  hand: unknown[];
};

describe('亚特兰蒂斯联机', () => {
  it('房主能按视图动作推进，隐藏信息与观战视图正确', async () => {
    const a = new TestClient();
    await a.opened;
    a.send({ t: 'hello', token: 'token-atlantis-aaaaaaaa', name: '甲', v: PROTOCOL_VERSION });
    await a.wait('welcome');
    a.send({ t: 'create', gameId: 'atlantis', seats: 4 });
    const room = await a.wait('room');
    expect(room.room.gameId).toBe('atlantis');
    expect(room.room.seats).toHaveLength(4);
    for (const seat of [1, 2, 3]) a.send({ t: 'bot', seat, add: true });
    await a.wait('room', (m) => m.room.seats.every((s) => s.kind !== 'empty'));
    a.send({ t: 'start' });

    const mine = await a.wait('game', (m) => (m.view as V).activeSeats.includes(0), 20000);
    const view = mine.view as V;
    expect(mine.seat).toBe(0);
    // 服务器下发的视图不含随机种子、地形背面或已放置人物的分值。
    const raw = JSON.stringify(view);
    expect(raw).not.toContain('hiddenTiles');
    expect(raw).not.toContain('"rng"');
    expect(view.people.filter((p) => p.status !== 'reserve').every((p) => p.value === null)).toBe(
      true,
    );
    expect(view.legalActions.length).toBeGreaterThan(0);

    const action = view.legalActions[0].action;
    a.send({ t: 'act', action });
    const next = await a.wait('game', (m) => m.version > mine.version, 10000);
    expect(next.seat).toBe(0);

    // 观战者：没有座位、没有手牌、没有可执行动作。
    const w = new TestClient();
    await w.opened;
    w.send({ t: 'hello', token: 'token-atlantis-watchbbbb', name: '看', v: PROTOCOL_VERSION });
    w.send({ t: 'join', code: room.room.code });
    const watching = await w.wait('game');
    expect(watching.seat).toBeNull();
    const wv = watching.view as V;
    expect(wv.hand).toEqual([]);
    expect(wv.legalActions).toEqual([]);
    a.close();
    w.close();
  }, 40000);
});
