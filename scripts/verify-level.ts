import { archive } from "../src/features/map/model/level";
import { effectiveLevel } from "../src/features/chamber/model/effectiveLevel";
import { previewRotation, type RotatingGuard } from "../src/features/chamber/model/rotation";
import type { ChamberState } from "../src/shared/world";
import type { Cell } from "../src/shared/grid";

const glyph: Record<string, string> = {
  wall: "#", floor: ".", shelf: "S", metal: "M", mat: "~", door: "D", panel: "o"
};

function printMap(tiles: readonly string[]) {
  for (let y = 0; y < archive.rows; y++) {
    const row: string[] = [];
    for (let x = 0; x < archive.columns; x++) row.push(glyph[tiles[y * archive.columns + x]] ?? "?");
    console.log(row.join(""));
  }
}

function bfsReachable(level: ReturnType<typeof effectiveLevel>, start: Cell): Set<string> {
  const seen = new Set<string>([`${start.x},${start.y}`]);
  const queue = [start];
  for (let i = 0; i < queue.length; i++) {
    const c = queue[i];
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const n = { x: c.x + dx, y: c.y + dy };
      const key = `${n.x},${n.y}`;
      if (seen.has(key)) continue;
      if (n.x < 0 || n.y < 0 || n.x >= level.columns || n.y >= level.rows) continue;
      const t = level.tiles[n.y * level.columns + n.x];
      if (t === "wall" || t === "shelf") continue;
      seen.add(key);
      queue.push(n);
    }
  }
  return seen;
}

function makeGuards(): RotatingGuard[] {
  return archive.routes.map((route) => ({
    routeId: route.id,
    cell: { ...route.points[0] },
    facing: route.facing,
    mode: "patrol" as const,
    nextPoint: 1,
    target: null
  }));
}

const states: ChamberState[] = archive.chambers.map((def) => ({ id: def.id, orientation: 0 }));
const level = effectiveLevel(archive, states);

console.log("=== 初始地图 ===");
printMap(level.tiles);

const reachable = bfsReachable(level, archive.start);
const mustReach: [string, Cell][] = [
  ["撤离点", archive.exit],
  ["档案核心", archive.objective],
  ...archive.chambers.map((def) => [`${def.label}开关`, def.switch] as [string, Cell]),
  ...archive.routes.flatMap((route) => route.points.map((p, i) => [`巡线${route.id}#${i}`, p] as [string, Cell]))
];

let failures = 0;
console.log("\n=== 可达性 ===");
for (const [label, cell] of mustReach) {
  const ok = reachable.has(`${cell.x},${cell.y}`);
  if (!ok) failures++;
  console.log(`${ok ? "OK " : "FAIL"} ${label} (${cell.x},${cell.y})`);
}

console.log("\n=== 巡线相邻段（完整寻路可达性）===");
for (const route of level.routes) {
  for (let i = 0; i < route.points.length; i++) {
    const from = route.points[i];
    const to = route.points[(i + 1) % route.points.length];
    const reach = bfsReachable(level, from);
    const ok = reach.has(`${to.x},${to.y}`);
    if (!ok) failures++;
    console.log(`${ok ? "OK " : "FAIL"} 巡线${route.id}: (${from.x},${from.y}) -> (${to.x},${to.y})`);
  }
}

console.log("\n=== 旋转预览（守卫在初始巡点，玩家站开关）===");
for (const def of archive.chambers) {
  for (const rotation of ["cw", "ccw"] as const) {
    const preview = previewRotation(archive, states, makeGuards(), def.switch, false, def.id, rotation);
    console.log(`\n[${def.id}] ${rotation === "cw" ? "顺时针" : "逆时针"} -> valid=${preview.valid} 朝向=${preview.orientation}`);
    for (const door of preview.doors) {
      console.log(`  门(${door.cell.x},${door.cell.y}) connected=${door.connected}${door.reason ? ` 原因=${door.reason}` : ""}`);
    }
    for (const reason of preview.reasons) console.log(`  拒绝原因: ${reason}`);
    console.log(`  受影响巡线: ${preview.affectedRoutes.join(",")}；核心 -> (${preview.objectiveCell.x},${preview.objectiveCell.y})`);
  }
  // 玩家不在开关上的拒绝路径
  const offSwitch = previewRotation(archive, states, makeGuards(), archive.start, false, def.id, "cw");
  console.log(`[${def.id}] 玩家不在开关: valid=${offSwitch.valid}（应 false），原因=${offSwitch.reasons[0]}`);
  if (offSwitch.valid) failures++;
}

console.log("\n=== 四态循环推演（设计：顺时针首转门控即拒；逆时针可转动，遇封边再拒；被拒状态不变）===");
for (const def of archive.chambers) {
  for (const rotation of ["cw", "ccw"] as const) {
    let current: ChamberState[] = archive.chambers.map((d) => ({ id: d.id, orientation: 0 }));
    const outcomes: string[] = [];
    let accepted = 0;
    for (let step = 1; step <= 4; step++) {
      const preview = previewRotation(archive, current, makeGuards(), def.switch, false, def.id, rotation);
      outcomes.push(`第${step}步:${preview.valid ? "接受→朝向" + preview.orientation : "拒绝"}`);
      if (preview.valid) {
        accepted++;
        current = preview.states;
      }
    }
    // 顺时针因封死的静止门第一步必拒；逆时针至少能完成一次合法旋转
    const cwRejectedFirst = rotation !== "cw" || accepted === 0;
    const ccwRotates = rotation !== "ccw" || accepted >= 1;
    const ok = cwRejectedFirst && ccwRotates;
    if (!ok) failures++;
    console.log(`[${def.id}] ${rotation === "cw" ? "顺时针" : "逆时针"}: ${outcomes.join(" | ")} | 接受${accepted}次 ${ok ? "OK" : "FAIL"}`);
  }
}

console.log(`\n${failures === 0 ? "全部通过" : `失败 ${failures} 项`}`);
process.exit(failures === 0 ? 0 : 1);
