<script setup lang="ts">
import { computed } from "vue";
import { Check, DoorClosed, DoorOpen, Eye, RotateCcw, RotateCw, ShieldAlert, X } from "lucide-vue-next";
import type { RotationPreview } from "../model/rotation";
import type { ChamberDef } from "@/shared/world";

const props = defineProps<{
  chambers: readonly ChamberDef[];
  activeChamber: string | null;
  preview: RotationPreview | null;
  finished: boolean;
}>();

const emit = defineEmits<{
  request: [chamberId: string, rotation: "cw" | "ccw"];
  confirm: [];
  cancel: [];
}>();

const activeDef = computed(() =>
  props.chambers.find((def) => def.id === props.activeChamber) ?? null);

const orientationLabel = (value: number) => ["原位", "顺时针 90°", "180°", "逆时针 90°"][value] ?? `${value * 90}°`;
</script>

<template>
  <section class="status-section chamber-section" aria-labelledby="chamber-heading">
    <div class="section-heading">
      <h2 id="chamber-heading">舱室旋转</h2>
      <span class="chamber-hint" v-if="activeDef">已接入 {{ activeDef.label }} 开关</span>
      <span class="chamber-hint muted" v-else>站上外侧开关以操作舱室</span>
    </div>

    <div v-if="!activeDef" class="chamber-idle">
      <p>两座方形舱室可独立旋转四分之一圈。站到舱外开关上，先预览再确认。</p>
    </div>

    <div v-else class="chamber-body">
      <fieldset class="rotation-group" :disabled="finished || !!preview">
        <legend class="sr-only">选择旋转方向</legend>
        <button type="button" @click="emit('request', activeDef.id, 'ccw')" :title="`逆时针旋转 ${activeDef.label} (Q)`">
          <RotateCcw :size="15" />逆时针
        </button>
        <button type="button" @click="emit('request', activeDef.id, 'cw')" :title="`顺时针旋转 ${activeDef.label} (E)`">
          <RotateCw :size="15" />顺时针
        </button>
      </fieldset>

      <div v-if="preview" class="preview-card" :class="{ invalid: !preview.valid }" role="status" aria-live="polite">
        <header class="preview-head">
          <strong>旋转预览 · 将转为 {{ orientationLabel(preview.orientation) }}</strong>
          <span class="preview-verdict" :class="preview.valid ? 'ok' : 'bad'">
            {{ preview.valid ? "可执行" : "已拒绝" }}
          </span>
        </header>

        <ul class="door-list">
          <li v-for="door in preview.doors" :key="`${door.cell.x},${door.cell.y}`" :class="{ blocked: !door.connected }">
            <component :is="door.connected ? DoorOpen : DoorClosed" :size="14" />
            <span>舱门 ({{ door.cell.x + 1 }},{{ door.cell.y + 1 }})</span>
            <em>{{ door.connected ? `接通外侧 (${door.exterior!.x + 1},${door.exterior!.y + 1})` : "无法接通" }}</em>
          </li>
        </ul>

        <p class="affected-lines">
          <ShieldAlert :size="14" />
          受影响巡线：{{ preview.affectedRoutes.length ? preview.affectedRoutes.join("、") : "无" }}
        </p>
        <p class="vision-hint">
          <Eye :size="14" /> 地图红色区域为旋转后的新视野边界，橙色描边为受影响巡点。
        </p>

        <ul v-if="preview.reasons.length" class="reject-reasons">
          <li v-for="(reason, i) in preview.reasons" :key="i">{{ reason }}</li>
        </ul>

        <div class="preview-actions">
          <button type="button" class="confirm-btn" :disabled="!preview.valid" @click="emit('confirm')">
            <Check :size="15" />确认旋转
          </button>
          <button type="button" class="cancel-btn" @click="emit('cancel')">
            <X :size="15" />取消
          </button>
        </div>
        <p v-if="!preview.valid" class="reject-note">操作被拒绝，守卫与任务保持原样。</p>
      </div>
    </div>
  </section>
</template>
