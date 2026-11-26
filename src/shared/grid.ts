export type Cell = Readonly<{ x: number; y: number }>;

export const directions = {
  north: { x: 0, y: -1 },
  east: { x: 1, y: 0 },
  south: { x: 0, y: 1 },
  west: { x: -1, y: 0 }
} as const;

export type Direction = keyof typeof directions;

export function cellKey(cell: Cell) {
  return `${cell.x},${cell.y}`;
}

export function sameCell(first: Cell, second: Cell) {
  return first.x === second.x && first.y === second.y;
}

export function addCell(cell: Cell, offset: Cell): Cell {
  return { x: cell.x + offset.x, y: cell.y + offset.y };
}

export function facingBetween(from: Cell, to: Cell): Direction {
  if (from.x < to.x) return "east";
  if (from.x > to.x) return "west";
  return from.y < to.y ? "south" : "north";
}

export type Rotation = "cw" | "ccw";

const facingOrder = ["north", "east", "south", "west"] as const;

/** 朝向跟随一次四分之一圈旋转（朝向存在于旋转体内部时使用） */
export function rotateFacing(facing: Direction, rotation: Rotation): Direction {
  const index = facingOrder.indexOf(facing);
  const next = rotation === "cw" ? (index + 1) % 4 : (index + 3) % 4;
  return facingOrder[next];
}

/**
 * 舱室内局部坐标 (lx, ly) 顺时针旋转 quarter 个四分之一圈后的局部坐标。
 * 以舱室左上角为原点、size 见方。
 */
export function rotateLocal(lx: number, ly: number, size: number, quarter: number): { x: number; y: number } {
  const turns = ((quarter % 4) + 4) % 4;
  let x = lx;
  let y = ly;
  for (let i = 0; i < turns; i++) {
    const nextX = size - 1 - y;
    const nextY = x;
    x = nextX;
    y = nextY;
  }
  return { x, y };
}

/** 反向旋转：给出旋转后的局部坐标，求旋转前局部坐标 */
export function unrotateLocal(lx: number, ly: number, size: number, quarter: number): { x: number; y: number } {
  return rotateLocal(lx, ly, size, -((((quarter % 4) + 4) % 4)));
}
