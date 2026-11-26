import { addCell, cellKey, directions, rotateLocal, sameCell, type Cell, type Direction } from "@/shared/grid";
import type {
  ChamberState, DoorStatus, GuardMode, Level, Orientation, PatrolPoint, Rotation as RotationKind
} from "@/shared/world";
import {
  chamberAt, doorCells, effectiveLevel, findChamber, indexOf, isWalkableTerrain, outwardSide
} from "./effectiveLevel";

/** 守卫状态的最小结构，避免与 patrol 模块形成循环依赖 */
export interface RotatingGuard {
  readonly routeId: string;
  readonly cell: Cell;
  readonly facing: Direction;
  readonly mode: GuardMode;
  readonly nextPoint: number;
  readonly target: Cell | null;
}

export interface RotationPreview {
  readonly chamberId: string;
  readonly rotation: RotationKind;
  readonly valid: boolean;
  readonly reasons: readonly string[];
  /** 旋转生效后的舱室朝向 */
  readonly orientation: Orientation;
  /** 旋转生效后的有效关卡（含旋转后的地形与巡点） */
  readonly previewLevel: Level;
  /** 旋转生效后的各舱室状态 */
  readonly states: readonly ChamberState[];
  /** 每扇舱门的接通情况 */
  readonly doors: readonly DoorStatus[];
  /** 旋转后守卫的位置/朝向（含横跨舱门的续步处理） */
  readonly guards: readonly RotatingGuard[];
  /** 受影响的巡线（含该舱巡点的路线 id） */
  readonly affectedRoutes: readonly string[];
  /** 旋转后档案核心的位置 */
  readonly objectiveCell: Cell;
  /** 玩家当前所在的外侧开关格 */
  readonly switchCell: Cell;
}

const quarterOf = (rotation: RotationKind): 1 | 3 => (rotation === "cw" ? 1 : 3);

function rotatedStates(states: readonly ChamberState[], defId: string, rotation: RotationKind): ChamberState[] {
  const step = quarterOf(rotation);
  return states.map((state) => state.id === defId
    ? { id: state.id, orientation: ((state.orientation + step) % 4) as Orientation }
    : state);
}

function walkableAt(level: Level, cell: Cell): boolean {
  if (cell.x < 0 || cell.y < 0 || cell.x >= level.columns || cell.y >= level.rows) return false;
  return isWalkableTerrain(level.tiles[indexOf(level, cell)]);
}

/** 检查每扇舱门：门外紧邻的静态格必须可通行，门的内侧邻格也必须可通行 */
function evaluateDoors(level: Level, defId: string): DoorStatus[] {
  const def = findChamber(level, defId);
  return doorCells(level, def).map((door) => {
    const label = `舱门 (${door.x + 1},${door.y + 1})`;
    const side = outwardSide(def, door);
    if (!side) {
      return { cell: door, connected: false, exterior: null, reason: `${label} 落在舱室角落，无法对接走廊` };
    }
    const outside = addCell(door, directions[side]);
    const inside = addCell(door, directions[opposite(side)]);
    if (!walkableAt(level, outside)) {
      return { cell: door, connected: false, exterior: null,
        reason: `${label} 旋转后对着墙体格 (${outside.x + 1},${outside.y + 1})，无法接通走廊` };
    }
    if (!walkableAt(level, inside)) {
      return { cell: door, connected: false, exterior: null,
        reason: `${label} 内侧邻格 (${inside.x + 1},${inside.y + 1}) 被阻挡，无法进入舱室` };
    }
    return { cell: door, connected: true, exterior: outside, reason: null };
  });
}

function opposite(side: Direction): Direction {
  return { north: "south", south: "north", east: "west", west: "east" }[side] as Direction;
}

/** 全图四方向连通性（与守卫实际 A* 寻路使用同一套可通行判定） */
function reachable(level: Level, from: Cell, to: Cell): boolean {
  if (sameCell(from, to)) return true;
  const seen = new Set<string>([cellKey(from)]);
  const queue: Cell[] = [from];
  for (let head = 0; head < queue.length; head++) {
    const current = queue[head];
    for (const vector of Object.values(directions)) {
      const next = addCell(current, vector);
      const key = cellKey(next);
      if (seen.has(key) || !walkableAt(level, next)) continue;
      seen.add(key);
      if (sameCell(next, to)) return true;
      queue.push(next);
    }
  }
  return false;
}

interface RouteCheck {
  readonly ok: boolean;
  readonly reason: string | null;
}

/**
 * 每条含该舱巡点的巡线：旋转后的相邻巡点之间必须可沿可通行格彼此到达。
 * 走廊巡点不动，舱内巡点随舱旋转；同一守卫因此可在两种巡点之间往返。
 * 门的物理接通由 evaluateDoors 独立保证，这里负责巡线整体不断链。
 */
function checkRoutes(level: Level, defId: string): RouteCheck[] {
  return level.routes
    .filter((route) => route.points.some((point) => point.cabin === defId))
    .map((route) => {
      const points = route.points;
      for (let i = 0; i < points.length; i++) {
        const from = points[i];
        const to = points[(i + 1) % points.length];
        if (sameCell(from, to)) continue;
        if (!walkableAt(level, from)) {
          return { ok: false, reason: `巡线 ${route.id} 的巡点 (${from.x + 1},${from.y + 1}) 落入不可通行格` };
        }
        if (!walkableAt(level, to)) {
          return { ok: false, reason: `巡线 ${route.id} 的巡点 (${to.x + 1},${to.y + 1}) 落入不可通行格` };
        }
        if (!reachable(level, from, to)) {
          return {
            ok: false,
            reason: `巡线 ${route.id} 的巡点 (${from.x + 1},${from.y + 1})→(${to.x + 1},${to.y + 1}) 旋转后无法连通`
          };
        }
      }
      return { ok: true, reason: null };
    });
}

/**
 * 旋转守卫：舱内守卫随舱旋转；舱外守卫不动；
 * 横跨舱门的守卫按「入舱 / 出舱」规则借旋转后接通的另一扇门续步。
 */
function rotateGuards(base: Level, preview: Level, defId: string,
  states: readonly ChamberState[], guards: readonly RotatingGuard[]): { guards: RotatingGuard[]; reasons: string[] } {
  const def = findChamber(base, defId);
  const reasons: string[] = [];
  const next = guards.map((guard) => {
    if (!chamberAt([def], guard.cell)) return guard;

    const route = base.routes.find((candidate) => candidate.id === guard.routeId);
    const destinationCell = (): Cell | null => {
      if (guard.mode === "investigate") return guard.target;
      if (!route) return null;
      const point = route.points[guard.nextPoint];
      if (!point) return null;
      return point.cabin === defId ? rotateCell(base, states, defId, point) : { x: point.x, y: point.y };
    };

    // 横跨舱门：以基础关卡判定守卫当前是否站在门格上（门格属于舱室方块，随舱旋转）
    const standingOnDoor = base.tiles[indexOf(base, guard.cell)] === "door";
    if (standingOnDoor) {
      const baseSide = outwardSide(def, guard.cell);
      if (!baseSide) {
        reasons.push(`守卫 ${guard.routeId} 横跨的舱门位于角落，旋转后无法续步`);
        return guard;
      }
      // 这扇门旋转后的新位置
      const rotatedDoor = rotateCell(base, states, defId, guard.cell);
      const rotatedSide = outwardSide(def, rotatedDoor);
      if (!rotatedSide) {
        reasons.push(`守卫 ${guard.routeId} 横跨的舱门旋转后位于角落，无法续步`);
        return guard;
      }
      const outside = addCell(rotatedDoor, directions[rotatedSide]);
      const insideCell = addCell(rotatedDoor, directions[opposite(rotatedSide)]);
      const destination = destinationCell();
      const headingOut = destination !== null && !chamberAt([def], destination);

      if (headingOut) {
        // 出舱：以内侧起点旋转后的位置与原来要到达的外侧格为准
        if (!walkableAt(preview, rotatedDoor) || !walkableAt(preview, outside)) {
          reasons.push(`守卫 ${guard.routeId} 出舱续步失败：旋转后接通的门无法通向外侧`);
          return guard;
        }
        if (destination && !sameCell(outside, destination)) {
          reasons.push(`守卫 ${guard.routeId} 出舱续步失败：旋转后的门未对准原定外侧格 (${destination.x + 1},${destination.y + 1})`);
          return guard;
        }
        return { ...guard, cell: outside };
      }

      // 入舱：以原来的外侧格、前进方向和下一巡点为准，经旋转后接通的门进入
      if (preview.tiles[indexOf(preview, rotatedDoor)] === "door"
        && walkableAt(preview, rotatedDoor) && walkableAt(preview, insideCell)) {
        return { ...guard, cell: insideCell };
      }
      reasons.push(`守卫 ${guard.routeId} 入舱续步失败：旋转后原前进方向上的舱门未能接通`);
      return guard;
    }

    // 完全在舱内：随舱旋转
    const moved = rotateCell(base, states, defId, guard.cell);
    const target = guard.target ? rotateCell(base, states, defId, guard.target) : null;
    return { ...guard, cell: moved, target };
  });
  return { guards: next, reasons };
}

function rotateCell(base: Level, states: readonly ChamberState[], defId: string, cell: Cell): Cell {
  const def = findChamber(base, defId);
  const state = states.find((candidate) => candidate.id === defId);
  const quarter = state?.orientation ?? 0;
  if (quarter === 0) return cell;
  const lx = cell.x - def.origin.x;
  const ly = cell.y - def.origin.y;
  const moved = rotateLocal(lx, ly, def.size, quarter);
  return { x: def.origin.x + moved.x, y: def.origin.y + moved.y };
}

/**
 * 生成一次旋转的完整预览，但不改动任何现状。
 * 玩家必须站在该舱的外侧开关上；核心随舱移动但已取得的核心不会回到地上。
 */
export function previewRotation(base: Level, states: readonly ChamberState[],
  guards: readonly RotatingGuard[], playerCell: Cell, objectiveCarried: boolean,
  chamberId: string, rotation: RotationKind): RotationPreview {
  const def = findChamber(base, chamberId);
  const reasons: string[] = [];

  if (!sameCell(playerCell, def.switch)) {
    reasons.push(`必须站在 ${def.label} 的外侧开关 (${def.switch.x + 1},${def.switch.y + 1}) 上才能转动该舱`);
  }
  if (chamberAt(base.chambers, playerCell)) {
    reasons.push("检测到玩家位于舱室内，旋转被拒绝（外侧开关不会把舱外的人转回舱内）");
  }

  const nextStates = rotatedStates(states, chamberId, rotation);
  // 核心未被取得时随舱一起旋转；已取得则保留在玩家手中，地图上不再出现
  const objectiveCell = objectiveCarried
    ? base.objective
    : rotateObjectiveCell(base, nextStates, base.objective);
  const preview = effectiveLevel(base, nextStates, objectiveCarried ? undefined : objectiveCell);

  const doors = evaluateDoors(preview, chamberId);
  if (doors.some((door) => !door.connected)) {
    for (const door of doors.filter((candidate) => !candidate.connected)) {
      if (door.reason) reasons.push(door.reason);
    }
  }

  const { guards: rotatedGuards, reasons: guardReasons } = rotateGuards(base, preview, chamberId, nextStates, guards);
  reasons.push(...guardReasons);

  const routeChecks = checkRoutes(preview, chamberId);
  for (const check of routeChecks) {
    if (!check.ok && check.reason) reasons.push(check.reason);
  }

  const affectedRoutes = base.routes
    .filter((route) => route.points.some((point: PatrolPoint) => point.cabin === chamberId))
    .map((route) => route.id);

  const valid = reasons.length === 0;
  return {
    chamberId, rotation, valid, reasons,
    orientation: nextStates.find((state) => state.id === chamberId)?.orientation ?? 0,
    previewLevel: preview, states: nextStates, doors,
    guards: valid ? rotatedGuards : guards,
    affectedRoutes, objectiveCell,
    switchCell: def.switch
  };
}

function rotateObjectiveCell(base: Level, states: readonly ChamberState[], objective: Cell): Cell {
  const def = chamberAt(base.chambers, objective);
  if (!def) return objective;
  const state = states.find((candidate) => candidate.id === def.id);
  const quarter = state?.orientation ?? 0;
  if (quarter === 0) return objective;
  const moved = rotateLocal(objective.x - def.origin.x, objective.y - def.origin.y, def.size, quarter);
  return { x: def.origin.x + moved.x, y: def.origin.y + moved.y };
}
