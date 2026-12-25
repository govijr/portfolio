// Local spring offsets in fractions of garment width. Each row of the GPU
// texture contains one grid row. The three garments are stacked vertically.
export const gridSize = 13
const nodes = gridSize * gridSize
const offsets = new Float32Array(nodes * 3 * 2)
const speeds = new Float32Array(offsets.length)
export const deformation = new Uint8Array(offsets.length).fill(128)

type Garment = {
  angle: number
  diameter: number
  vx: number
  vy: number
  grabX: number
  grabY: number
  pointer: number
}

export function stepCloth(
  body: Garment,
  index: number,
  dt: number,
  seconds: number,
) {
  const angle = (body.angle * Math.PI) / 180
  const c = Math.cos(angle),
    s = Math.sin(angle)
  const speed = Math.hypot(body.vx, body.vy)
  const drag = 0.16 / (410 + speed)
  const pullX = (body.vx * c + body.vy * s) * drag
  const pullY = (body.vy * c - body.vx * s) * drag
  const grip = body.pointer !== -1 ? 1 / Math.max(1, body.diameter) : 0
  const gripX = (body.grabX * c + body.grabY * s) * grip
  const gripY = (body.grabY * c - body.grabX * s) * grip
  const jeans = index === 0
  const phase = seconds * 1.55 + index * 2.4

  for (let row = 0; row < gridSize; row++) {
    const y = row / (gridSize - 1) - 0.5
    for (let col = 0; col < gridSize; col++) {
      const x = col / (gridSize - 1) - 0.5
      const n = 2 * (nodes * index + row * gridSize + col)
      // A firmer waistband and separate currents at the cuffs. The thinner
      // swim fabric yields most near the ties, less around the centre seams.
      const leg = jeans ? Math.max(-1, Math.min(1, x * 5)) : 0
      const flex = jeans
        ? 0.22 + 0.85 * (y + 0.5)
        : 0.42 + 1.35 * Math.abs(x) + Math.abs(y)
      const along = jeans ? y : x
      const across = jeans ? x : y
      const bend = Math.sin(phase - 6 * along + leg * 1.25 + across * 2)
      const flutter = Math.sin(phase * 1.37 - 11 * along - 4 * across)
      const sway = (bend * 0.049 + flutter * 0.014) * flex
      const stretch = 0.018 * Math.cos(phase + along * 5 - across * 3) * flex
      const lag =
        Math.min(1, Math.hypot(x - gripX, y - gripY) * 1.8) *
        (0.55 + 0.42 * flex)
      const tx = (jeans ? sway : stretch) - lag * pullX
      const ty = (jeans ? stretch : sway) - lag * pullY
      for (let k = n; k < n + 2; k++) {
        // Keep the lower legs free to move independently across the inseam.
        const v = offsets[k]
        const split = jeans && y > -0.08
        let tension = 0
        if (col > 0 && !(split && col === 6)) tension += offsets[k - 2] - v
        if (col < gridSize - 1 && !(split && col === 5))
          tension += offsets[k + 2] - v
        if (row > 0) tension += offsets[k - 2 * gridSize] - v
        if (row < gridSize - 1) tension += offsets[k + 2 * gridSize] - v
        speeds[k] +=
          dt * (110 * ((k === n ? tx : ty) - v) + 72 * tension - 15 * speeds[k])
        offsets[k] = v + speeds[k] * dt
        deformation[k] = Math.min(
          255,
          Math.max(0, Math.round(128 + offsets[k] * 640)),
        )
      }
    }
  }
}
