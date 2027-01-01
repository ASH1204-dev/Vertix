export function createSurvey(
  width: number,
  height: number,
  stacked?: boolean,
): (
  context: CanvasRenderingContext2D,
  focus: number,
  x: number,
  y: number,
  only?: number,
  progress?: number,
) => void
