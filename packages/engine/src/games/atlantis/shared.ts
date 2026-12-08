import type { Seat } from '../../core/types';
export type AtTerrain = 'beach' | 'forest' | 'mountain';
export type AtCreatureKind = 'serpent' | 'shark' | 'whale';
export type AtPhase =
  | 'setupPeople'
  | 'setupBoats'
  | 'ability'
  | 'move'
  | 'sink'
  | 'roll'
  | 'creature'
  | 'defend'
  | 'boarding'
  | 'over';
export type AtEffect =
  | 'boat'
  | 'shark'
  | 'whale'
  | 'whirlpool'
  | 'volcano'
  | 'swim'
  | 'sail'
  | 'moveShark'
  | 'moveWhale'
  | 'moveSerpent'
  | 'repelShark'
  | 'repelWhale';
export interface AtCell {
  id: string;
  q: number;
  r: number;
  kind: 'sea' | 'island' | 'land';
  terrain: AtTerrain | null;
}
export interface AtPerson {
  id: string;
  owner: Seat;
  at: string | null;
  boat: string | null;
  status: 'reserve' | 'alive' | 'saved' | 'dead';
  value: number | null;
}
export interface AtBoat {
  id: string;
  at: string;
}
export interface AtCreature {
  id: string;
  kind: AtCreatureKind;
  at: string;
}
export interface AtTileCard {
  id: string;
  effect: AtEffect;
}
export type AtAction =
  | { type: 'placePerson'; person: string; to: string }
  | { type: 'placeBoat'; to: string }
  | { type: 'movePerson'; person: string; to: string; boat?: string }
  | { type: 'moveBoat'; boat: string; to: string }
  | { type: 'sink'; at: string }
  | { type: 'boardPerson'; person: string }
  | { type: 'roll' }
  | { type: 'moveCreature'; creature: string; to: string }
  | { type: 'playTile'; tile: string; target?: string; to?: string }
  | { type: 'pass' };
export interface AtLegalAction {
  label: string;
  action: AtAction;
  from?: string;
  to?: string;
}
export interface AtPlayerView {
  name: string;
  alive: number;
  saved: number;
  dead: number;
  tileCount: number;
  score: number | null;
}
export interface AtView {
  seat: Seat | null;
  phase: AtPhase;
  turn: Seat;
  turnNo: number;
  activeSeats: Seat[];
  cells: AtCell[];
  people: AtPerson[];
  boats: AtBoat[];
  creatures: AtCreature[];
  players: AtPlayerView[];
  hand: AtTileCard[];
  legalActions: AtLegalAction[];
  movesLeft: number;
  die: AtCreatureKind | null;
  creatureMovesLeft: number;
  defense: { creature: string; at: string; waiting: Seat[] } | null;
  reveal: { effect: AtEffect; at: string } | null;
  log: string[];
  winners: Seat[];
  endReason: string | null;
}
export type AtOptions = Record<string, never>;

/** Server-only state: never serialize this object as a view. */
export interface AtState {
  rng: number;
  phase: AtPhase;
  turn: Seat;
  first: Seat;
  turnNo: number;
  cells: AtCell[];
  people: (AtPerson & { value: number })[];
  boats: AtBoat[];
  creatures: AtCreature[];
  players: { name: string; hand: AtTileCard[]; turns: number }[];
  boarding: { boat: string; remaining: number } | null;
  hiddenTiles: Record<string, AtTileCard>;
  setupStep: number;
  boatOrder: Seat[];
  movesLeft: number;
  swum: string[];
  die: AtCreatureKind | null;
  creatureMovesLeft: number;
  movedCreature: string | null;
  defense: { creature: string; at: string; waiting: Seat[]; resume: AtPhase } | null;
  log: string[];
  winners: Seat[];
  endReason: string | null;
  serial: number;
  /** 本回合刚翻开的地形效果，用于界面解释；下一个回合开始时清空 */
  reveal: { effect: AtEffect; at: string } | null;
}
