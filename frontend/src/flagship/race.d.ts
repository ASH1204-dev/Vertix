type Bounds = { x: number; y: number; w: number; h: number }
export type Targets = { paper: Bounds; btn: Bounds; lines: number[][] }
export function createRace(): {
  draw(c: CanvasRenderingContext2D, time: number, targets: Targets): void
  duration: number
}
