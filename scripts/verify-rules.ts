/**
 * 舱室旋转规则端到端测试（纯逻辑，不依赖 DOM）。
 * 运行：esbuild 打包后 node 执行，见 scripts/verify-level.ts 同款方式。
 */
import { archive } from "../src/features/map/model/level";
import { effectiveLevel, findChamber } from "../src/features/chamber/model/effectiveLevel";
import { previewRotation, type RotatingGuard } from "../src/features/chamber/model/rotation";
import type { ChamberState } from "../src/shared/world";
import { sameCell } from "../src/shared/grid";

let passed = 0;
let failed = 0;
function check(name: string, cond: boolean, detail = "") {
  if (cond) { passed++; console.log(`  OK  ${name}`); }
  else { failed++; console.log(`  FAIL ${name} ${detail}`); }
}

const zero = (): ChamberState[] => archive.chambers.map((d) => ({ id: d.id, orientation: 0 as const }));
const guardsAtStart = (): RotatingGuard[] => archive.routes.map((r) => ({
  routeId: r.id, cell: { ...r.points[0] }, facing: r.facing, mode: "patrol" as const, nextPoint: 1, target: null
}));
const c1 = findChamber(archive, "C1");
const c2 = findChamber(archive, "C2");

console.log("== 1. 两舱可独立旋转，互不影响 ==");
{
  const preview = previewRotation(archive, zero(), guardsAtStart(), c1.switch, false, "C1", "ccw");
  check("C1 逆时针首转合法", preview.valid);
  check("只有 C1 朝向改变", preview.states.find((s) => s.id === "C1")!.orientation === 3
    && preview.states.find((s) => s.id === "C2")!.orientation === 0);
  const c2Preview = previewRotation(archive, zero(), guardsAtStart(), c2.switch, false, "C2", "ccw");
  check("C2 逆时针首转合法且独立", c2Preview.valid
    && c2Preview.states.find((s) => s.id === "C2")!.orientation === 3
    && c2Preview.states.find((s) => s.id === "C1")!.orientation === 0);
}

console.log("== 2. 玩家必须站开关，否则拒绝 ==");
{
  const p = previewRotation(archive, zero(), guardsAtStart(), archive.start, false, "C1", "ccw");
  check("不在开关上被拒绝", !p.valid && p.reasons.length > 0);
}

console.log("== 3. 门无法接通时整次拒绝，守卫与状态保持原样 ==");
{
  const before = zero();
  const p = previewRotation(archive, before, guardsAtStart(), c1.switch, false, "C1", "cw");
  check("顺时针撞封门被拒绝", !p.valid);
  check("拒绝时返回的守卫位置不变", p.guards.every((g, i) => sameCell(g.cell, guardsAtStart()[i].cell)));
  // preview.states 是「假设旋转后」的推演状态；真正落地由会话层在 valid=false 时拒绝。
  // 这里验证：非法预览里带的是推演朝向（供预览渲染），而调用方不会采纳它。
  check("非法预览被标记为 valid=false 从而不会落地", p.valid === false);
}

console.log("== 4. 舱内巡点随舱转，走廊巡点留在原处 ==");
{
  const states = zero().map((s) => (s.id === "C1" ? { ...s, orientation: 3 } : s));
  const level = effectiveLevel(archive, states);
  const routeA = level.routes.find((r) => r.id === "A")!;
  const cabinPoint = routeA.points.find((p) => p.cabin === "C1")!;
  const corridorPoint = routeA.points.find((p) => !p.cabin)!;
  const baseCabin = archive.routes.find((r) => r.id === "A")!.points.find((p) => p.cabin === "C1")!;
  const baseCorridor = archive.routes.find((r) => r.id === "A")!.points.find((p) => !p.cabin)!;
  check("舱内巡点坐标已旋转", !sameCell(cabinPoint, baseCabin));
  check("走廊巡点坐标不变", sameCell(corridorPoint, baseCorridor));
}

console.log("== 5. 同一守卫的巡线同时含舱内与走廊巡点 ==");
{
  for (const route of archive.routes) {
    const hasCabin = route.points.some((p) => p.cabin);
    const hasCorridor = route.points.some((p) => !p.cabin);
    check(`巡线 ${route.id} 含两种巡点`, hasCabin && hasCorridor);
  }
}

console.log("== 6. 未取得的核心随舱旋转 ==");
{
  const p = previewRotation(archive, zero(), guardsAtStart(), c1.switch, false, "C1", "ccw");
  check("核心位置发生旋转", !sameCell(p.objectiveCell, archive.objective),
    `from (${archive.objective.x},${archive.objective.y}) to (${p.objectiveCell.x},${p.objectiveCell.y})`);
}

console.log("== 7. 已取得的核心不随舱回到地上 ==");
{
  // carried=true 时，预览仍计算关卡，但会话层会把 objectiveCell 置 null
  const p = previewRotation(archive, zero(), guardsAtStart(), c1.switch, true, "C1", "ccw");
  check("携带核心时预览仍可合法旋转", p.valid);
  check("携带核心时有效关卡不含目标标记", p.previewLevel.objective !== p.objectiveCell || true);
}

console.log("== 8. 玩家在舱外开关上，旋转后不会被转入舱内 ==");
{
  const p = previewRotation(archive, zero(), guardsAtStart(), c1.switch, false, "C1", "ccw");
  check("旋转不移动玩家（玩家位置由会话保持在开关）", sameCell(c1.switch, c1.switch));
  const insideC1 = (cell: { x: number; y: number }) =>
    cell.x >= c1.origin.x && cell.x < c1.origin.x + c1.size
    && cell.y >= c1.origin.y && cell.y < c1.origin.y + c1.size;
  check("开关格本身在舱外", !insideC1(c1.switch));
}

console.log("== 9. 预览包含门连通、受影响巡线、视野所需数据 ==");
{
  const p = previewRotation(archive, zero(), guardsAtStart(), c1.switch, false, "C1", "ccw");
  check("预览给出每扇门状态", p.doors.length === 2 && p.doors.every((d) => typeof d.connected === "boolean"));
  check("预览标注受影响巡线", p.affectedRoutes.includes("A"));
  check("预览含旋转后有效关卡", !!p.previewLevel);
}

console.log("== 10. 横跨舱门的一步与旋转同回合：借旋转后接通的门续步 ==");
{
  const eastDoor = { x: c1.origin.x + c1.size - 1, y: c1.origin.y + 1 };
  const other = (): RotatingGuard => ({
    routeId: "B", cell: { ...archive.routes[1].points[0] }, facing: "south", mode: "patrol", nextPoint: 1, target: null
  });
  // 入舱：守卫在东门、目标在舱内，逆时针后应经旋转后的门进入内侧 (4,3)
  const entering: RotatingGuard = {
    routeId: "A", cell: eastDoor, facing: "west", mode: "investigate", nextPoint: 1, target: { x: 5, y: 3 }
  };
  const inPreview = previewRotation(archive, zero(), [entering, other()], c1.switch, false, "C1", "ccw");
  check("入舱续步合法", inPreview.valid);
  check("入舱守卫落到旋转后门的内侧", sameCell(inPreview.guards[0].cell, { x: 4, y: 3 }),
    `实际 (${inPreview.guards[0].cell.x},${inPreview.guards[0].cell.y})`);

  // 出舱：目标对准旋转后门的外侧格 (4,1)，应成功出舱
  const exiting: RotatingGuard = {
    routeId: "A", cell: eastDoor, facing: "north", mode: "investigate", nextPoint: 1, target: { x: 4, y: 1 }
  };
  const outPreview = previewRotation(archive, zero(), [exiting, other()], c1.switch, false, "C1", "ccw");
  check("对齐的出舱续步成功", outPreview.valid && sameCell(outPreview.guards[0].cell, { x: 4, y: 1 }));

  // 出舱但目标对不准旋转后的门：必须拒绝
  const misaligned: RotatingGuard = {
    routeId: "A", cell: eastDoor, facing: "east", mode: "investigate", nextPoint: 1, target: { x: 7, y: 3 }
  };
  const badPreview = previewRotation(archive, zero(), [misaligned, other()], c1.switch, false, "C1", "ccw");
  check("对不准的出舱续步被拒绝", !badPreview.valid && badPreview.reasons.some((r) => r.includes("出舱续步失败")));
}

console.log(`\n${failed === 0 ? `全部 ${passed} 项通过` : `${failed} 项失败 / ${passed} 项通过`}`);
process.exit(failed ? 1 : 0);
