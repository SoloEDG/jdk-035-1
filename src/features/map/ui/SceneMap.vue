<script setup lang="ts">
import { computed } from "vue";
import { ChevronUp, Cpu, Flag, Power, Radio, ScanLine } from "lucide-vue-next";
import { cellKey, sameCell, type Cell, type Direction } from "@/shared/grid";
import type { GuardMode, Level } from "@/shared/world";
import type { RotationPreview } from "@/features/chamber";

const props = defineProps<{
  level: Level;
  player: { cell: Cell; facing: Direction };
  guards: readonly { id: string; cell: Cell; facing: Direction; mode: GuardMode; target: Cell | null }[];
  visibility: Set<string>;
  secured: boolean;
  activeChamber: string | null;
  preview: RotationPreview | null;
  /** 预览状态下的视野边界 */
  previewVisibility?: Set<string>;
  /** 当前各舱朝向，用于舱体上的方向标记 */
  orientations?: Record<string, number>;
}>();

const facingAngle: Record<Direction, number> = { north: 0, east: 90, south: 180, west: 270 };

const chamberCells = computed(() => {
  const map = new Map<string, string>();
  for (const def of props.level.chambers) {
    for (let ly = 0; ly < def.size; ly++) {
      for (let lx = 0; lx < def.size; lx++) {
        map.set(cellKey({ x: def.origin.x + lx, y: def.origin.y + ly }), def.id);
      }
    }
  }
  return map;
});

const switchSet = computed(() => new Set(props.level.chambers.map((def) => cellKey(def.switch))));

const doorSet = computed(() => {
  const doors = new Set<string>();
  for (const def of props.level.chambers) {
    for (let ly = 0; ly < def.size; ly++) {
      for (let lx = 0; lx < def.size; lx++) {
        if (lx !== 0 && ly !== 0 && lx !== def.size - 1 && ly !== def.size - 1) continue;
        const cell = { x: def.origin.x + lx, y: def.origin.y + ly };
        if (props.level.tiles[cell.y * props.level.columns + cell.x] === "door") doors.add(cellKey(cell));
      }
    }
  }
  return doors;
});

const previewDoors = computed(() => {
  if (!props.preview) return new Map<string, boolean>();
  return new Map(props.preview.doors.map((door: { cell: Cell; connected: boolean }) => [cellKey(door.cell), door.connected]));
});

const affectedRouteCells = computed(() => {
  if (!props.preview) return new Set<string>();
  const ids = new Set(props.preview.affectedRoutes);
  const cells = new Set<string>();
  for (const route of props.preview.previewLevel.routes) {
    if (!ids.has(route.id)) continue;
    for (const point of route.points) cells.add(cellKey(point));
  }
  return cells;
});

const cells = computed(() => props.level.tiles.map((tile, i) => {
  const cell = { x: i % props.level.columns, y: Math.floor(i / props.level.columns) };
  const key = cellKey(cell);
  const chamberId = chamberCells.value.get(key);
  return {
    key, tile, chamberId,
    isSwitch: switchSet.value.has(key),
    isDoor: doorSet.value.has(key),
    isRoutePoint: affectedRouteCells.value.has(key),
    previewDoor: previewDoors.value.get(key),
    guard: props.guards.find((guard) => sameCell(guard.cell, cell)),
    signal: props.guards.some((guard) => guard.target && sameCell(guard.target, cell)),
    visible: props.visibility.has(key),
    previewSight: props.previewVisibility?.has(key) ?? false,
    player: sameCell(props.player.cell, cell),
    objective: !props.secured && sameCell(props.level.objective, cell),
    exit: sameCell(props.level.exit, cell)
  };
}));
</script>

<template>
  <div class="map-frame">
    <div class="map-ruler map-ruler-x" aria-hidden="true">
      <span v-for="column in level.columns" :key="column">{{ String(column).padStart(2, '0') }}</span>
    </div>
    <div class="map-ruler map-ruler-y" aria-hidden="true">
      <span v-for="row in level.rows" :key="row">{{ String.fromCharCode(64 + row) }}</span>
    </div>
    <div class="map-grid" :style="{ '--columns': level.columns }" role="img" :aria-label="`行动地图，玩家位于 ${String.fromCharCode(65 + player.cell.y)}${player.cell.x + 1}`">
      <div v-for="cell in cells" :key="cell.key" class="tile"
        :class="[cell.tile, {
          'in-sight': cell.visible,
          'preview-sight': cell.previewSight,
          'chamber-tile': !!cell.chamberId,
          'chamber-active': cell.chamberId === activeChamber,
          'route-point': cell.isRoutePoint,
          'door-ok': cell.previewDoor === true,
          'door-bad': cell.previewDoor === false
        }]"
        :data-cell="cell.key" :data-terrain="cell.tile" :data-chamber="cell.chamberId || undefined"
        :data-visible="cell.visible || undefined">
        <i v-if="cell.tile === 'shelf'" class="shelf-lines" aria-hidden="true" />
        <ScanLine v-if="cell.exit" class="tile-icon exit-marker" :class="{ ready: secured }" />
        <Flag v-if="cell.exit" class="tile-icon exit-flag" :class="{ ready: secured }" />
        <Cpu v-if="cell.objective" class="tile-icon objective-marker" />
        <Power v-if="cell.isSwitch" class="tile-icon switch-marker" :class="{ live: cell.chamberId === activeChamber }" />
        <span v-if="cell.isDoor" class="door-glyph" aria-hidden="true" />
        <Radio v-if="cell.signal" class="tile-icon clue-marker" />
        <div v-if="cell.guard" class="unit guard" :class="cell.guard.mode" :data-guard="cell.guard.id"
          :style="{ '--facing': `${facingAngle[cell.guard.facing]}deg` }">
          <ChevronUp class="indicator" aria-hidden="true" /><span>{{ cell.guard.id }}</span>
        </div>
        <div v-if="cell.player" class="unit player" :style="{ '--facing': `${facingAngle[player.facing]}deg` }" data-player>
          <ChevronUp class="indicator" aria-hidden="true" /><span />
        </div>
      </div>
    </div>
  </div>
</template>
