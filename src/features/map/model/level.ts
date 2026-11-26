import type { Cell } from "@/shared/grid";
import type { ChamberDef, Level, PatrolPoint, Terrain } from "@/shared/world";

/**
 * 静默档案馆 · 双旋转舱布局
 *
 * 地图 18 列 × 14 行。两座 4×4 舱室（含舱门的整块区域）可独立旋转四分之一圈。
 * 每个舱室四周有一圈环形走廊，舱门旋转到任意一边都能对接；
 * 仅在个别方向保留一段封死的墙，用来演示「旋转后的门无法接通两端 → 整次操作被拒绝」。
 * 走廊巡点不带 cabin 标记，永远留在原处；舱内巡点带 cabin 标记，随舱一起转。
 */
const COLUMNS = 18;
const ROWS = 14;
const SIZE = 4;

const chamberOne: ChamberDef = {
  id: "C1",
  label: "甲号档案舱",
  origin: { x: 3, y: 2 },
  size: SIZE,
  // 外侧开关：舱西走廊上，人在舱外
  switch: { x: 1, y: 3 }
};

const chamberTwo: ChamberDef = {
  id: "C2",
  label: "乙号档案舱",
  origin: { x: 11, y: 8 },
  size: SIZE,
  // 外侧开关：舱东南走廊上，人在舱外
  switch: { x: 16, y: 11 }
};

const start: Cell = { x: 1, y: 12 };
const exit: Cell = { x: 16, y: 1 };
/** 档案核心位于甲舱内部，随舱旋转；被取得后由会话层接管，不再随舱回地 */
const objective: Cell = { x: 5, y: 3 };

function blankGrid(): Terrain[] {
  return Array.from({ length: COLUMNS * ROWS }, () => "wall");
}

function setTerrain(tiles: Terrain[], cell: Cell, terrain: Terrain) {
  tiles[cell.y * COLUMNS + cell.x] = terrain;
}

function carveRect(tiles: Terrain[], x0: number, y0: number, x1: number, y1: number, terrain: Terrain = "floor") {
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) setTerrain(tiles, { x, y }, terrain);
  }
}

function stampChamber(tiles: Terrain[], def: ChamberDef, doorSides: readonly ("north" | "east" | "south" | "west")[]) {
  const { origin, size } = def;
  // 整块先铺地板，再压一圈墙，最后开门洞
  carveRect(tiles, origin.x, origin.y, origin.x + size - 1, origin.y + size - 1, "floor");
  for (let i = 0; i < size; i++) {
    setTerrain(tiles, { x: origin.x, y: origin.y + i }, "wall");
    setTerrain(tiles, { x: origin.x + size - 1, y: origin.y + i }, "wall");
    setTerrain(tiles, { x: origin.x + i, y: origin.y }, "wall");
    setTerrain(tiles, { x: origin.x + i, y: origin.y + size - 1 }, "wall");
  }
  const mid = origin.x + 1;
  const doorCells: Record<"north" | "east" | "south" | "west", Cell> = {
    north: { x: mid, y: origin.y },
    south: { x: mid, y: origin.y + size - 1 },
    west: { x: origin.x, y: origin.y + 1 },
    east: { x: origin.x + size - 1, y: origin.y + 1 }
  };
  for (const side of doorSides) setTerrain(tiles, doorCells[side], "door");
}

function ringAround(tiles: Terrain[], def: ChamberDef) {
  const { origin, size } = def;
  const x0 = origin.x - 1;
  const y0 = origin.y - 1;
  const x1 = origin.x + size;
  const y1 = origin.y + size;
  for (let x = x0; x <= x1; x++) {
    setTerrain(tiles, { x, y: y0 }, "floor");
    setTerrain(tiles, { x, y: y1 }, "floor");
  }
  for (let y = y0; y <= y1; y++) {
    setTerrain(tiles, { x: x0, y }, "floor");
    setTerrain(tiles, { x: x1, y }, "floor");
  }
}

/**
 * 外环静态封墙：制造确定性的「旋转后门无法接通两端 → 整次操作被拒绝」场景。
 *
 * 几何事实：一个 4×4 舱的两扇门在连续旋转中会遍历全部四条边，因此任何外环墙
 * 都会在某些朝向被门命中；这里把门外侧封在「该门旋转前的静止位置」，
 * 于是朝该门所在边转动的第一步就会撞墙被拒，反向旋转则要等门转到被封边才拒。
 *
 * - 甲舱东门 (6,3) 的外侧 (7,3) 封墙：顺时针第一步东门不动即撞墙 → 拒绝；
 *   逆时针第一步东门移开，可继续，待另一扇门转到被封边时再由门控拒绝。
 * - 乙舱西门 (11,9) 的外侧 (10,9) 封墙：同理提供另一舱的拒绝演示。
 * 被拒时守卫与任务状态保持原样（见 previewRotation 的 valid=false 分支）。
 */
function buildBlockedWalls(tiles: Terrain[]) {
  setTerrain(tiles, { x: 7, y: 3 }, "wall");
  setTerrain(tiles, { x: 10, y: 9 }, "wall");
}

function buildTiles(): Terrain[] {
  const tiles = blankGrid();
  // 两座舱室的环形走廊（C1 外环 x2..7,y1..6；C2 外环 x10..15,y7..12）
  ringAround(tiles, chamberOne);
  ringAround(tiles, chamberTwo);

  // 外环之间的连接走廊，保证两馆与全局连通
  carveRect(tiles, 7, 3, 10, 3);   // C1 东环 → C2 北环方向
  carveRect(tiles, 7, 6, 10, 7);   // C1 南环 → C2 北环
  carveRect(tiles, 2, 6, 2, 12);   // C1 西环南下，接底廊
  carveRect(tiles, 10, 7, 10, 12); // C2 西环接底廊
  carveRect(tiles, 2, 12, 15, 12); // 底廊（起点所在）
  carveRect(tiles, 15, 7, 16, 12); // C2 东环接右廊与开关
  carveRect(tiles, 7, 1, 16, 1);   // 顶廊（撤离点所在）
  carveRect(tiles, 2, 1, 2, 1);    // C1 西北环接入顶廊
  carveRect(tiles, 16, 1, 16, 7);  // 右廊

  // 甲舱：北门、东门
  stampChamber(tiles, chamberOne, ["north", "east"]);
  // 乙舱：西门、南门
  stampChamber(tiles, chamberTwo, ["west", "south"]);

  // 开关格
  setTerrain(tiles, chamberOne.switch, "panel");
  setTerrain(tiles, chamberTwo.switch, "panel");

  // 封死段：演示「旋转后的门无法接通两端 → 操作拒绝，守卫与任务保持原样」。
  // 封墙只封外环上的非巡点格，正常旋转时门不经过这里，特定朝向才会撞上。
  buildBlockedWalls(tiles);

  // 舱内陈设：
  // 甲舱架子 (5,2)：随舱旋转，提供视野遮挡，轨迹不压内 2×2 巡点。
  setTerrain(tiles, { x: 5, y: 2 }, "shelf");
  setTerrain(tiles, { x: 5, y: 3 }, "metal"); // 核心所在金属板
  // 乙舱架子：随舱旋转提供视野遮挡，位置避开内 2×2 巡点。
  setTerrain(tiles, { x: 11, y: 10 }, "shelf");
  setTerrain(tiles, { x: 13, y: 10 }, "metal");

  // 走廊上的噪声地形
  setTerrain(tiles, { x: 9, y: 7 }, "metal");
  setTerrain(tiles, { x: 3, y: 12 }, "metal");
  setTerrain(tiles, { x: 7, y: 6 }, "mat");
  setTerrain(tiles, { x: 14, y: 12 }, "mat");

  return tiles;
}

const cabin = (cabinId: string, x: number, y: number): PatrolPoint => ({ x, y, cabin: cabinId });

function buildLevel(): Level {
  const tiles = buildTiles();
  return {
    name: "静默档案馆",
    columns: COLUMNS,
    rows: ROWS,
    tiles,
    start,
    objective,
    exit,
    chambers: [chamberOne, chamberTwo],
    routes: [
      {
        // 同一条巡线：走廊巡点放在舱体外环的稳定格上（永不随舱变化），
        // 舱内巡点放内 2×2 格，随舱旋转；守卫在两种巡点间往返，门接通时可正常寻路。
        id: "A",
        label: "回廊岗",
        facing: "east",
        points: [
          { x: 7, y: 2 },
          { x: 7, y: 1 },
          { x: 4, y: 1 },
          { x: 2, y: 1 },
          { x: 2, y: 6 },
          { x: 4, y: 6 },
          cabin("C1", 4, 3),
          cabin("C1", 4, 4),
          cabin("C1", 5, 4),
          cabin("C1", 5, 3)
        ]
      },
      {
        // 乙舱守卫：走廊段沿乙舱外环稳定格，舱内段（内 2×2）随乙舱旋转
        id: "B",
        label: "档案岗",
        facing: "south",
        points: [
          { x: 15, y: 8 },
          { x: 12, y: 7 },
          { x: 10, y: 7 },
          { x: 10, y: 12 },
          { x: 13, y: 12 },
          cabin("C2", 12, 9),
          cabin("C2", 12, 10),
          cabin("C2", 13, 10),
          cabin("C2", 13, 9)
        ]
      }
    ]
  };
}

export const archive: Level = buildLevel();
