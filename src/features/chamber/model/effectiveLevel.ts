import { rotateLocal, type Cell, type Direction } from "@/shared/grid";
import type { ChamberDef, ChamberState, Level, PatrolPoint, Terrain } from "@/shared/world";
import { terrainRules } from "@/features/map/model/terrain";

/** 判断格子是否落在舱室方块内（含边框与舱门） */
export function chamberAt(defs: readonly ChamberDef[], cell: Cell): ChamberDef | null {
  return defs.find((def) => cell.x >= def.origin.x && cell.x < def.origin.x + def.size
    && cell.y >= def.origin.y && cell.y < def.origin.y + def.size) ?? null;
}

export function indexOf(level: Level, cell: Cell): number {
  return cell.y * level.columns + cell.x;
}

export function isWalkableTerrain(terrain: Terrain): boolean {
  return terrainRules[terrain].passable;
}

function rotatePoint(point: PatrolPoint, def: ChamberDef, quarter: number): PatrolPoint {
  if (point.cabin !== def.id) return point;
  const lx = point.x - def.origin.x;
  const ly = point.y - def.origin.y;
  const moved = rotateLocal(lx, ly, def.size, quarter);
  return { x: def.origin.x + moved.x, y: def.origin.y + moved.y, cabin: def.id };
}

/**
 * 把基础关卡与各舱室当前朝向折叠成一张「有效关卡」：
 * 舱内地形、舱门、属于该舱的巡逻点全部按朝向旋转，走廊巡点保持原位。
 * 同一张有效关卡可直接供视野、寻路与移动规则使用。
 */
export function effectiveLevel(base: Level, states: readonly ChamberState[], objectiveCell?: Cell): Level {
  const tiles = [...base.tiles];
  for (const state of states) {
    if (state.orientation === 0) continue;
    const def = base.chambers.find((candidate) => candidate.id === state.id);
    if (!def) continue;
    for (let ly = 0; ly < def.size; ly++) {
      for (let lx = 0; lx < def.size; lx++) {
        const source = { x: def.origin.x + lx, y: def.origin.y + ly };
        const moved = rotateLocal(lx, ly, def.size, state.orientation);
        const target = { x: def.origin.x + moved.x, y: def.origin.y + moved.y };
        tiles[indexOf(base, target)] = base.tiles[indexOf(base, source)];
      }
    }
  }
  const orientationOf = (id: string) => states.find((state) => state.id === id)?.orientation ?? 0;
  const routes = base.routes.map((route) => ({
    ...route,
    // 只有显式带 cabin 标记的巡点才随舱旋转；走廊巡点永远留在原处，
    // 即使其坐标在某朝向下恰好落在舱室方块范围内也不动。
    points: route.points.map((point) => {
      if (!point.cabin) return { x: point.x, y: point.y };
      const def = base.chambers.find((candidate) => candidate.id === point.cabin);
      return def ? rotatePoint(point, def, orientationOf(point.cabin)) : point;
    })
  }));
  const objective = objectiveCell
    ? (chamberAt(base.chambers, objectiveCell)
      ? rotateObjective(base, states, objectiveCell)
      : objectiveCell)
    : base.objective;
  return { ...base, tiles, routes, objective };
}

function rotateObjective(base: Level, states: readonly ChamberState[], objective: Cell): Cell {
  const def = chamberAt(base.chambers, objective);
  if (!def) return objective;
  const state = states.find((candidate) => candidate.id === def.id);
  const quarter = state?.orientation ?? 0;
  if (quarter === 0) return objective;
  const moved = rotateLocal(objective.x - def.origin.x, objective.y - def.origin.y, def.size, quarter);
  return { x: def.origin.x + moved.x, y: def.origin.y + moved.y };
}

/** 当前有效关卡中，某舱室的全部舱门格 */
export function doorCells(level: Level, def: ChamberDef): Cell[] {
  const doors: Cell[] = [];
  for (let ly = 0; ly < def.size; ly++) {
    for (let lx = 0; lx < def.size; lx++) {
      if (lx !== 0 && ly !== 0 && lx !== def.size - 1 && ly !== def.size - 1) continue;
      const cell = { x: def.origin.x + lx, y: def.origin.y + ly };
      if (level.tiles[indexOf(level, cell)] === "door") doors.push(cell);
    }
  }
  return doors;
}

/** 边框格朝外的方向；角落格没有唯一朝外方向，返回 null */
export function outwardSide(def: ChamberDef, cell: Cell): Direction | null {
  const onLeft = cell.x === def.origin.x;
  const onRight = cell.x === def.origin.x + def.size - 1;
  const onTop = cell.y === def.origin.y;
  const onBottom = cell.y === def.origin.y + def.size - 1;
  if (onLeft && !onRight && !onTop && !onBottom) return "west";
  if (onRight && !onLeft && !onTop && !onBottom) return "east";
  if (onTop && !onLeft && !onRight && !onBottom) return "north";
  if (onBottom && !onLeft && !onRight && !onTop) return "south";
  return null;
}

export function findChamber(level: Level, id: string): ChamberDef {
  const def = level.chambers.find((candidate) => candidate.id === id);
  if (!def) throw new Error(`Unknown chamber: ${id}`);
  return def;
}

export function routeAffected(route: { points: readonly PatrolPoint[] }, chamberId: string): boolean {
  return route.points.some((point) => point.cabin === chamberId);
}

export function cellInside(def: ChamberDef, cell: Cell): boolean {
  return chamberAt([def], cell) !== null;
}
