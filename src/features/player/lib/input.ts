import type { Rotation, Stance } from "@/shared/world";
import type { Command } from "@/shared/world";

const commands: Record<string, Command> = {
  arrowup: { type: "move", direction: "north" },
  w: { type: "move", direction: "north" },
  arrowright: { type: "move", direction: "east" },
  d: { type: "move", direction: "east" },
  arrowdown: { type: "move", direction: "south" },
  s: { type: "move", direction: "south" },
  arrowleft: { type: "move", direction: "west" },
  a: { type: "move", direction: "west" },
  " ": { type: "wait" },
  ".": { type: "wait" }
};

const modes: Record<string, Stance> = { "1": "crouch", "2": "walk", "3": "dash" };

const rotations: Record<string, Rotation> = {
  q: "ccw",
  e: "cw"
};

export interface KeyboardIntent {
  command?: Command;
  stance?: Stance;
  rotation?: Rotation;
  confirm?: boolean;
  cancel?: boolean;
}

export function keyboardIntent(event: KeyboardEvent): KeyboardIntent | null {
  if (event.repeat || event.altKey || event.ctrlKey || event.metaKey || event.defaultPrevented) return null;
  if (event.target instanceof HTMLElement && event.target.closest("input, textarea, select, [contenteditable]")) return null;
  if (event.key === " " && event.target instanceof HTMLElement && event.target.closest("button")) return null;
  const key = event.key.toLowerCase();
  if (key === "enter") return { confirm: true };
  if (key === "escape" || key === "esc") return { cancel: true };
  return { command: commands[key], stance: modes[key], rotation: rotations[key] };
}
