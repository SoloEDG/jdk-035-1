import type { Cell, Direction } from "./grid";

export type Terrain = "floor" | "wall" | "shelf" | "metal" | "mat" | "door" | "panel";

/** 巡逻点：带 cabin 标记的点属于对应舱室，随舱室一起旋转；其余为走廊固定巡点 */
export interface PatrolPoint extends Cell {
  readonly cabin?: string;
}

export interface GuardRoute {
  readonly id: string;
  readonly label: string;
  readonly facing: Direction;
  readonly points: readonly PatrolPoint[];
}

/** 可旋转方形舱室定义：size 见方的整块区域（含舱门）一起旋转 */
export interface ChamberDef {
  readonly id: string;
  readonly label: string;
  readonly origin: Cell;
  readonly size: number;
  /** 外侧开关所在格，玩家必须站在这里才能申请转动 */
  readonly switch: Cell;
}

/** 顺时针四分之一圈的累计数：0/1/2/3 */
export type Orientation = 0 | 1 | 2 | 3;
export type Rotation = "cw" | "ccw";

export interface ChamberState {
  readonly id: string;
  readonly orientation: Orientation;
}

export interface DoorStatus {
  /** 旋转后的舱门格 */
  readonly cell: Cell;
  readonly connected: boolean;
  /** 接通的外侧格（若无法接通则为 null） */
  readonly exterior: Cell | null;
  readonly reason: string | null;
}

export interface Level {
  readonly name: string;
  readonly columns: number;
  readonly rows: number;
  readonly tiles: readonly Terrain[];
  readonly start: Cell;
  readonly objective: Cell;
  readonly exit: Cell;
  readonly routes: readonly GuardRoute[];
  readonly chambers: readonly ChamberDef[];
}

export type Stance = "crouch" | "walk" | "dash";
export type Command = { type: "move"; direction: Direction } | { type: "wait" };
export type GuardMode = "patrol" | "investigate" | "search" | "return";

export interface Clue {
  readonly cell: Cell;
  readonly source: "sight" | "sound";
}

export interface Footstep {
  readonly cell: Cell;
  readonly volume: number;
}

export interface GuardPerception {
  readonly id: string;
  readonly points: number;
  readonly sawPlayer: boolean;
  readonly heard: number;
  readonly clue: Clue | null;
}

export type MissionPhase = "retrieve" | "extract" | "escaped" | "caught";

export interface RunEvent {
  readonly turn: number;
  readonly tone: "neutral" | "alert" | "objective";
  readonly text: string;
}
