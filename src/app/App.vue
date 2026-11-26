<script setup lang="ts">
import { computed, onMounted, onUnmounted, shallowRef } from "vue";
import { Aperture, RotateCcw } from "lucide-vue-next";
import { archive, MapLegend, SceneMap } from "@/features/map";
import { keyboardIntent, PlayerControls } from "@/features/player";
import { PatrolPanel } from "@/features/patrol";
import { AlertPanel } from "@/features/alert";
import { ChamberConsole } from "@/features/chamber";
import { EventLog, MissionPanel, phaseLabels } from "@/features/mission";
import type { Command, Rotation, Stance } from "@/shared/world";
import {
  applyCommand, cancelPreview, chamberAtSwitch, confirmRotation,
  previewVisibility, requestRotation, sessionLevel, sessionVisibility, startSession
} from "./session";

const session = shallowRef(startSession());
const finished = computed(() => session.value.objective.phase === "escaped" || session.value.objective.phase === "caught");

// 预览时渲染旋转后的关卡（门、地形、巡点均为旋转结果），否则渲染当前有效关卡
const level = computed(() => session.value.preview ? session.value.preview.previewLevel : sessionLevel(session.value));
const activeChamber = computed(() => chamberAtSwitch(session.value));
const visibility = computed(() =>
  session.value.preview ? previewVisibility(session.value) : sessionVisibility(session.value));

const mapGuards = computed(() => {
  const source = session.value.preview
    ? session.value.preview.guards.map((guard) => ({
      id: guard.routeId, cell: guard.cell, facing: guard.facing, mode: guard.mode, target: guard.target
    }))
    : session.value.guards.map((guard) => ({
      id: guard.route.id, cell: guard.cell, facing: guard.facing, mode: guard.mode, target: guard.target
    }));
  return source;
});

const orientations = computed(() => Object.fromEntries(
  session.value.chambers.map((state) => [state.id, state.orientation])));

function send(command: Command) {
  session.value = applyCommand(session.value, command);
}

function setStance(stance: Stance) {
  if (finished.value) return;
  session.value = { ...session.value, actor: { ...session.value.actor, stance } };
}

function request(rotation: Rotation) {
  const chamberId = activeChamber.value;
  if (!chamberId || finished.value) return;
  session.value = requestRotation(session.value, chamberId, rotation);
}

function confirm() {
  session.value = confirmRotation(session.value);
}

function cancel() {
  session.value = cancelPreview(session.value);
}

function onKeydown(event: KeyboardEvent) {
  const intent = keyboardIntent(event);
  if (!intent) return;
  if (intent.cancel) { event.preventDefault(); cancel(); return; }
  if (intent.confirm) { event.preventDefault(); confirm(); return; }
  if (intent.rotation) { event.preventDefault(); request(intent.rotation); return; }
  event.preventDefault();
  if (intent.command) send(intent.command);
  if (intent.stance) setStance(intent.stance);
}

onMounted(() => window.addEventListener("keydown", onKeydown));
onUnmounted(() => window.removeEventListener("keydown", onKeydown));
</script>

<template>
  <header class="masthead">
    <div class="masthead-inner">
      <div class="wordmark"><Aperture :size="23" /><span>NIGHT CIRCUIT</span><small>午夜回路</small></div>
      <button class="reset" type="button" @click="session = startSession()"><RotateCcw :size="15" />重开</button>
    </div>
  </header>
  <main class="workspace">
    <div class="heading">
      <h1>{{ archive.name }}</h1>
      <span class="turn" data-turn>回合 <b>{{ String(session.turn).padStart(2, '0') }}</b></span>
    </div>
    <div class="workspace-columns">
      <section class="board" aria-label="行动区">
        <SceneMap :level="level" :player="session.actor" :guards="mapGuards" :visibility="visibility"
          :secured="session.objective.securedAt !== null" :active-chamber="activeChamber"
          :preview="session.preview" :preview-visibility="visibility" :orientations="orientations" />
        <MapLegend />
        <PlayerControls :actor="session.actor" :finished="finished" @command="send" @stance="setStance" />
        <p v-if="finished" class="outcome" :class="session.objective.phase" role="status">{{ phaseLabels[session.objective.phase] }}</p>
      </section>
      <aside class="telemetry" aria-label="任务情报">
        <MissionPanel :objective="session.objective" />
        <ChamberConsole :chambers="archive.chambers" :active-chamber="activeChamber"
          :preview="session.preview" :finished="finished"
          @request="(id, rot) => session = requestRotation(session, id, rot)"
          @confirm="confirm" @cancel="cancel" />
        <AlertPanel :readings="session.readings" />
        <PatrolPanel :guards="session.guards" />
        <EventLog :events="session.log" />
      </aside>
    </div>
  </main>
</template>
