// Grow the desert and snow relief once, then ship it as small images.
// Each image stacks three 1024px tiles: the x slope, the y slope, and shadow.
import { execFileSync } from 'node:child_process'
import { rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'

const n = 1024,
  mask = n - 1
let seed = 91
const random = () =>
  (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
const at = (x, y) => ((y & mask) << 10) | (x & mask)

// Periodic gradient-free noise. The period divides the tile so edges join.
function noise(cells, sx = 1, sy = 1) {
  const w = cells * sx,
    h = cells * sy
  const grid = Float32Array.from({ length: w * h }, random)
  const out = new Float32Array(n * n)
  const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10)
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const u = (x * w) / n,
        v = (y * h) / n
      const i = Math.floor(u),
        j = Math.floor(v)
      const a = fade(u - i),
        b = fade(v - j)
      const g = (p, q) => grid[(q % h) * w + (p % w)]
      out[y * n + x] =
        (g(i, j) * (1 - a) + g(i + 1, j) * a) * (1 - b) +
        (g(i, j + 1) * (1 - a) + g(i + 1, j + 1) * a) * b -
        0.5
    }
  return out
}
function add(target, source, gain) {
  for (let i = 0; i < target.length; i++) target[i] += source[i] * gain
}
function relax(h, amount) {
  const out = new Float32Array(h.length)
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const near =
        h[at(x - 1, y)] + h[at(x + 1, y)] + h[at(x, y - 1)] + h[at(x, y + 1)]
      const far =
        h[at(x - 1, y - 1)] +
        h[at(x + 1, y - 1)] +
        h[at(x - 1, y + 1)] +
        h[at(x + 1, y + 1)]
      const i = y * n + x
      out[i] = h[i] + amount * (near / 6 + far / 12 - h[i])
    }
  return out
}

// Wind lifts a little sand from every point and drops it downwind. Grains
// leaving a crest fly further, which is enough for ripples to form and fork.
function desert() {
  let h = new Float32Array(n * n).map(() => random() * 0.4)
  const reach = noise(3),
    drift = noise(2)
  for (let step = 0; step < 1500; step++) {
    const next = h.slice()
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const i = y * n + x
        const hop = Math.max(1, 17 + 2 * reach[i] + 2.4 * h[i])
        const side = 6 * drift[i]
        const px = x + side,
          py = y + hop
        const ix = Math.floor(px),
          iy = Math.floor(py)
        const fx = px - ix,
          fy = py - iy,
          q = 0.16
        next[i] -= q
        next[at(ix, iy)] += q * (1 - fx) * (1 - fy)
        next[at(ix + 1, iy)] += q * fx * (1 - fy)
        next[at(ix, iy + 1)] += q * (1 - fx) * fy
        next[at(ix + 1, iy + 1)] += q * fx * fy
      }
    h = relax(next, 0.42)
    // Grains also roll along a crest, joining short ripples into long ones.
    for (let y = 0; y < n; y++) {
      let left = h[at(-1, y)]
      const first = h[y * n]
      for (let x = 0; x < n; x++) {
        const i = y * n + x,
          v = h[i]
        const right = x === mask ? first : h[i + 1]
        h[i] = v + 0.27 * (left + right - 2 * v)
        left = v
      }
    }
  }
  let sum = 0
  for (const v of h) sum += v * v
  const mean = h.reduce((a, b) => a + b) / h.length
  const deviation = Math.sqrt(sum / h.length - mean * mean)
  console.log('ripple deviation', deviation)
  for (let i = 0; i < h.length; i++) h[i] = ((h[i] - mean) / deviation) * 2.5
  add(h, noise(3), 34)
  add(h, noise(7), 9)
  return relax(h, 0.6)
}

// Settled powder: broad drifts, wind-packed shelves and soft clumps.
function snow() {
  const h = new Float32Array(n * n)
  add(h, noise(3), 95)
  add(h, noise(6), 34)
  add(h, noise(13), 11)
  add(h, noise(24), 5)
  // A few low, wind-cut ledges that face away from the light.
  const ledge = noise(4, 1, 2),
    broken = noise(10, 1, 2)
  for (let i = 0; i < h.length; i++) {
    const v = ledge[i] + broken[i] * 0.4
    h[i] += 5 * Math.max(0, v) ** 0.8
  }
  const clump = noise(64),
    small = noise(128),
    where = noise(9)
  for (let i = 0; i < h.length; i++) {
    const rough = Math.max(0, 0.35 + where[i] * 1.5)
    h[i] += rough * (4.6 * Math.max(0, clump[i]) + 2 * Math.max(0, small[i]))
  }
  add(h, noise(256), 0.35)
  return relax(relax(h, 0.8), 0.8)
}

function save(name, h, slope, climb) {
  const image = Buffer.alloc(n * n * 3)
  const byte = (v) => Math.max(0, Math.min(255, Math.round(v)))
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const i = y * n + x
      image[i] = byte(127.5 + (h[at(x + 1, y)] - h[at(x - 1, y)]) * slope)
      image[n * n + i] = byte(
        127.5 + (h[at(x, y + 1)] - h[at(x, y - 1)]) * slope,
      )
      // March towards the sun, top left, and keep a soft penumbra.
      let shade = 0
      for (let s = 1; s < 46; s++) {
        const over = h[at(x - Math.round(s * 0.78), y - Math.round(s * 0.62))]
        shade = Math.max(shade, (over - h[i] - s * climb) / (0.5 + s * 0.07))
      }
      image[2 * n * n + i] = byte(255 * (1 - Math.min(1, shade)))
    }
  const raw = tmpdir() + '/' + name + '.pgm'
  writeFileSync(
    raw,
    Buffer.concat([Buffer.from('P5\n' + n + ' ' + 3 * n + '\n255\n'), image]),
  )
  const out = 'public/art/' + name + '.webp'
  execFileSync('cwebp', ['-quiet', '-q', '74', raw, '-o', out])
  rmSync(raw)
}

save('dunes', desert(), 62, 0.52)
save('drifts', snow(), 52, 0.42)
