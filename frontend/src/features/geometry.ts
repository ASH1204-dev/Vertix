// All distances are in local SVG coordinates.
export function counterweight(angle: number, compact: boolean) {
  const theta = (angle - (compact ? 45 : 38)) * Math.PI / 180
  if (compact) return [208 + 100 * Math.cos(theta), 104 + 100 * Math.sin(theta)]
  // The disc follows the same ellipse as the long architectural sweep.
  return [640 + 639 * Math.cos(theta), 261 + 254 * Math.sin(theta)]
}

export function waveStrength(speed: number) {
  return Math.sign(speed) * Math.min(1, Math.max(0, (Math.abs(speed) - 25) / 1775))
}

export function paperEdge(amplitude: number, sakura = false) {
  const d = 15 * Math.max(-1, Math.min(1, amplitude))
  if (sakura) {
    // The two crests sit beyond the tabs, leaving a quiet reading edge.
    return [
      'M0', 42 + .5 * d, 'C125', -24 + .8 * d, 182, 64 + .3 * d, 352, 62 + .82 * d,
      'S1050', 60 + 1.22 * d, 1170, 62 + .88 * d,
      'C1286', 64 + .54 * d, 1350, -16 + .9 * d, 1440, 8 + .5 * d, 'V113 H0 Z',
    ].join(' ')
  }
  // Mirrored handles about the central join keep the slope continuous at any speed.
  return [
    'M0 14 C85', 14 + .95 * d, 94, 62 + .85 * d, 720, 60 + d,
    'C1346', 58 + 1.15 * d, 1320, 14 + .95 * d, '1440 20 V113 H0 Z',
  ].join(' ')
}
