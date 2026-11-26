import { cellKey, sameCell } from "@/shared/grid";
import type { ChamberState, Command, GuardPerception, Rotation, RunEvent } from "@/shared/world";
import { archive } from "@/features/map";
import { effectiveLevel, previewRotation, type RotatingGuard } from "@/features/chamber";
import { createActor, resolveCommand, stances, type Actor } from "@/features/player";
import { advanceGuards, createGuards, respondToClues, type Guard } from "@/features/patrol";
import { measure, visibleCells } from "@/features/alert";
import { describeTurn, initialEvent, markObjective, type Objective } from "@/features/mission";
import type { RotationPreview } from "@/features/chamber";

export interface Session {
  readonly turn: number;
  readonly actor: Actor;
  readonly guards: readonly Guard[];
  readonly readings: readonly GuardPerception[];
  readonly chambers: readonly ChamberState[];
  /** 档案核心的当前位置；未被取得时随舱旋转，取得后固定为 null（在玩家手中） */
  readonly objectiveCell: import("@/shared/grid").Cell | null;
  readonly objective: Objective;
  readonly log: readonly RunEvent[];
  /** 待确认的旋转预览；null 表示当前没有预览 */
  readonly preview: RotationPreview | null;
}

function initialChambers(): ChamberState[] {
  return archive.chambers.map((def) => ({ id: def.id, orientation: 0 }));
}

function toRotating(guards: readonly Guard[]): RotatingGuard[] {
  return guards.map((guard) => ({
    routeId: guard.route.id,
    cell: guard.cell,
    facing: guard.facing,
    mode: guard.mode,
    nextPoint: guard.nextPoint,
    target: guard.target
  }));
}

function fromRotating(guards: readonly Guard[], rotated: readonly RotatingGuard[]): Guard[] {
  return guards.map((guard, index) => {
    const next = rotated[index];
    return { ...guard, cell: next.cell, facing: next.facing, mode: next.mode,
      nextPoint: next.nextPoint, target: next.target };
  });
}

export function startSession(): Session {
  return {
    turn: 0,
    actor: createActor(archive.start),
    guards: createGuards(archive),
    readings: [],
    chambers: initialChambers(),
    objectiveCell: archive.objective,
    objective: { phase: "retrieve", securedAt: null },
    log: [initialEvent],
    preview: null
  };
}

/** 当前会话对应的有效关卡（旋转后的地形、舱门、巡点） */
export function sessionLevel(session: Session) {
  const carried = session.objective.securedAt !== null;
  return effectiveLevel(archive, session.chambers, carried ? undefined : (session.objectiveCell ?? undefined));
}

function guardSensors(guards: readonly Guard[]) {
  return guards.map((guard) => ({ id: guard.route.id, cell: guard.cell, facing: guard.facing }));
}

export function applyCommand(session: Session, command: Command): Session {
  if (session.objective.phase === "escaped" || session.objective.phase === "caught") return session;
  const level = sessionLevel(session);
  const movement = resolveCommand(level, session.actor, command, session.guards.map((guard) => guard.cell));
  if (!movement) return session;

  const turn = session.turn + 1;
  const contactBefore = session.guards.some((guard) => sameCell(guard.cell, movement.actor.cell));
  const moved = contactBefore ? session.guards : advanceGuards(level, session.guards);
  const trace = movement.crossed.length ? movement.crossed : [movement.actor.cell];
  const readings = measure(level, guardSensors(moved), trace, movement.footsteps,
    session.readings, stances[movement.actor.stance].sightGain);
  const guards = respondToClues(moved, readings);
  const caught = contactBefore || guards.some((guard) => sameCell(guard.cell, movement.actor.cell))
    || readings.some((reading) => reading.points >= 100);
  const objective = markObjective(level, session.objective, trace, caught, turn);
  // 取得核心的这一回合起，核心从地图上移除，不再随舱回到地上
  const objectiveCell = objective.securedAt !== null ? null : session.objectiveCell;
  const identified = guards.filter((guard, index) => guard.mode === "investigate" && moved[index].mode !== guard.mode)
    .map((guard) => guard.route.id);
  const log = describeTurn({ turn, before: session.objective, after: objective, observations: readings, identified });
  return {
    ...session, turn, actor: movement.actor, guards, readings, objective, objectiveCell,
    log: [...session.log, ...log].slice(-24), preview: null
  };
}

/** 玩家站到外侧开关后申请旋转：只生成预览，不改动守卫与任务 */
export function requestRotation(session: Session, chamberId: string, rotation: Rotation): Session {
  if (session.objective.phase === "escaped" || session.objective.phase === "caught") return session;
  const carried = session.objective.securedAt !== null;
  const preview = previewRotation(
    archive, session.chambers, toRotating(session.guards), session.actor.cell,
    carried, chamberId, rotation
  );
  return { ...session, preview };
}

export function cancelPreview(session: Session): Session {
  return session.preview ? { ...session, preview: null } : session;
}

/** 确认旋转：仅当预览合法时落地；非法操作被拒绝，守卫与任务保持原样 */
export function confirmRotation(session: Session): Session {
  const preview = session.preview;
  if (!preview || !preview.valid) return { ...session, preview: null };
  if (session.objective.phase === "escaped" || session.objective.phase === "caught") return session;

  const turn = session.turn + 1;
  const guards = fromRotating(session.guards, preview.guards);
  // 旋转后的有效关卡，供本回合守卫推进与感知使用
  const carried = session.objective.securedAt !== null;
  const level = effectiveLevel(archive, preview.states, carried ? undefined : preview.objectiveCell);

  const moved = advanceGuards(level, guards);
  const readings = measure(
    level, guardSensors(moved), [session.actor.cell], [], session.readings,
    stances[session.actor.stance].sightGain
  );
  const responded = respondToClues(moved, readings);
  const caught = responded.some((guard) => sameCell(guard.cell, session.actor.cell))
    || readings.some((reading) => reading.points >= 100);
  const objective = caught
    ? { ...session.objective, phase: "caught" as const }
    : session.objective;

  const chamberLabel = archive.chambers.find((def) => def.id === preview.chamberId)?.label ?? preview.chamberId;
  const event: RunEvent = {
    turn,
    tone: "objective",
    text: `${chamberLabel}${preview.rotation === "cw" ? "顺时针" : "逆时针"}旋转四分之一圈，舱内守卫、核心与巡点同步转动`
  };
  return {
    ...session,
    turn,
    guards: responded,
    readings,
    chambers: preview.states,
    // 已取得的核心保持 null；未取得则跟随到旋转后的位置
    objectiveCell: carried ? null : preview.objectiveCell,
    objective,
    log: [...session.log, event].slice(-24),
    preview: null
  };
}

/** 当前会话的守卫视野集合（供地图渲染） */
export function sessionVisibility(session: Session) {
  return visibleCells(sessionLevel(session), guardSensors(session.guards));
}

/** 预览状态下的视野集合：展示旋转后的新视野边界 */
export function previewVisibility(session: Session) {
  const preview = session.preview;
  if (!preview) return new Set<string>();
  const sensors = preview.guards.map((guard) => ({
    id: guard.routeId, cell: guard.cell, facing: guard.facing
  }));
  return visibleCells(preview.previewLevel, sensors);
}

export function chamberAtSwitch(session: Session): string | null {
  const match = archive.chambers.find((def) => sameCell(def.switch, session.actor.cell));
  return match?.id ?? null;
}

export function switchCells(): ReadonlySet<string> {
  return new Set(archive.chambers.map((def) => cellKey(def.switch)));
}
