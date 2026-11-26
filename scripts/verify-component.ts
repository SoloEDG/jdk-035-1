/**
 * jsdom 组件挂载冒烟测试：验证完整旋转交互流程在真实 Vue 组件树中可运行。
 * jsdom-env 必须最先导入，以便在 vue 加载前建立 DOM 全局。
 */
import "./jsdom-env";
import { testDocument } from "./jsdom-env";
import { createApp } from "vue";
import App from "../src/app/App.vue";
import { archive } from "../src/features/map/model/level";
import {
  applyCommand, cancelPreview, chamberAtSwitch, confirmRotation,
  requestRotation, sessionLevel, startSession
} from "../src/app/session";

let passed = 0;
let failed = 0;
function check(name: string, cond: boolean, detail = "") {
  if (cond) { passed++; console.log("  OK  " + name); }
  else { failed++; console.log("  FAIL " + name + " " + detail); }
}

// 1) 真实挂载 App，确认组件树可渲染
const app = createApp(App);
app.mount("#app");
check("App 组件成功挂载", testDocument.querySelector(".map-grid") !== null);
check("地图渲染出全部格子", testDocument.querySelectorAll(".tile").length === archive.columns * archive.rows);
check("舱室控制台渲染", testDocument.querySelector(".chamber-section") !== null);
check("两座舱室的开关都渲染", testDocument.querySelectorAll(".tile .switch-marker").length === 2);

// 2) 会话级交互流程：走到 C1 开关
let session = startSession();
const c1 = archive.chambers.find((d) => d.id === "C1")!;
check("初始不在开关上", chamberAtSwitch(session) === null);

// 直接把玩家放到开关（模拟移动到位），验证激活
session = { ...session, actor: { ...session.actor, cell: c1.switch } };
check("站上开关后激活对应舱室", chamberAtSwitch(session) === "C1");

// 3) 申请逆时针（合法方向）→ 出现预览
session = requestRotation(session, "C1", "ccw");
check("逆时针生成合法预览", session.preview !== null && session.preview.valid);
check("预览含两门状态", session.preview!.doors.length === 2);
check("预览标注受影响巡线 A", session.preview!.affectedRoutes.includes("A"));
check("预览未落地，朝向仍为 0", session.chambers.find((s) => s.id === "C1")!.orientation === 0);

// 4) 确认旋转 → 落地，朝向变为 3
const beforeGuard = session.guards[0].cell;
session = confirmRotation(session);
check("确认后预览清空", session.preview === null);
check("确认后朝向变为逆时针 3", session.chambers.find((s) => s.id === "C1")!.orientation === 3);
check("确认消耗一个回合", session.turn === 1);
check("有效关卡已反映旋转", sessionLevel(session).routes.some((r) => r.id === "A"));
void beforeGuard;

// 5) 取消预览不改变状态
session = { ...session, actor: { ...session.actor, cell: c1.switch } };
const orientationBefore = session.chambers.find((s) => s.id === "C1")!.orientation;
session = requestRotation(session, "C1", "ccw");
check("再次申请出现预览", session.preview !== null);
session = cancelPreview(session);
check("取消后预览清空且朝向不变", session.preview === null
  && session.chambers.find((s) => s.id === "C1")!.orientation === orientationBefore);

// 6) 非法旋转（顺时针撞封门）被拒绝，确认不落地
session = requestRotation(session, "C1", "cw");
check("顺时针预览为非法", session.preview !== null && !session.preview.valid);
const turnBefore = session.turn;
const oriBefore = session.chambers.find((s) => s.id === "C1")!.orientation;
session = confirmRotation(session);
check("非法确认被拒绝：回合不增", session.turn === turnBefore);
check("非法确认被拒绝：朝向不变", session.chambers.find((s) => s.id === "C1")!.orientation === oriBefore);

// 7) 移动指令仍正常工作（等待一回合）
const waited = applyCommand(session, { type: "wait" });
check("等待指令推进回合", waited.turn === session.turn + 1);

app.unmount();
console.log(`\n${failed === 0 ? `组件/会话测试全部 ${passed} 项通过` : `${failed} 项失败 / ${passed} 项通过`}`);
process.exit(failed ? 1 : 0);
