import { stepCloth } from './cloth'
import { ripple } from './field'
import { fit, names, onPlace, place, sprites, things } from './places'
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
const layer = document.createElement('div')
layer.className = 'surface'
layer.setAttribute('aria-hidden', 'true')

document.body.append(layer)

function splash(x: number, y: number) {
  if (reduced.matches) return
  for (let i = 0; i < 8; i++) {
    const drop = document.createElement('span')
    drop.className = i ? 'bubble spray' : 'wave'
    const angle = i * 2.4
    const r = 22 + Math.random() * 39
    drop.style.left = x + 'px'
    drop.style.top = y + 'px'
    document.body.append(drop)
    const animation = drop.animate(
      [
        { transform: 'scale(.15)', opacity: 0.9 },
        {
          transform: i
            ? 'translate(' +
              Math.cos(angle) * r +
              'px,' +
              (Math.sin(angle) * r - 20) +
              'px) scale(1)'
            : 'scale(1)',
          opacity: 0,
        },
      ],
      { duration: 560 + Math.random() * 400, easing: 'ease-out' },
    )
    animation.onfinish = () => drop.remove()
  }
}

for (const link of document.querySelectorAll('a')) {
  link.addEventListener('pointerenter', (e) => {
    if (e.pointerType === 'mouse') {
      splash(e.clientX, e.clientY)
      ripple(e.clientX, e.clientY, 0.55)
    }
  })
}

// Each position is measured in viewport pixels, velocities in pixels/second.
let width = 0,
  height = 0
class FloatBody {
  el = document.createElement('div')
  x = 0
  y = 0
  vx = 0
  vy = 0
  spin = 0
  r = 0
  diameter = 0
  lift = 0
  lastWake = 0
  pointer = -1
  grabX = 0
  grabY = 0
  lastMove = 0
  samples: { x: number; y: number; t: number }[] = []
  slot = -1
  constructor(
    public kind: string,
    public bank: number,
    public level: number,
    public size: number,
    public angle: number,
    public mobile = 0,
  ) {
    const el = this.el
    el.className = 'toy'
    el.dataset.kind = kind
    el.innerHTML =
      kind === 'bubble'
        ? '<div class="bubble"></div>'
        : '<img alt="" draggable="false" src="' + sprites[kind] + '">'
    layer.append(el)
    el.onpointerdown = (e) => {
      if (e.button !== 0 || this.pointer !== -1) return
      el.setPointerCapture(e.pointerId)
      this.pointer = e.pointerId
      this.grabX = e.clientX - this.x
      this.grabY = e.clientY - this.y
      this.vx = this.vy = this.spin = 0
      this.lastMove = e.timeStamp
      this.samples = [{ x: this.x, y: this.y, t: e.timeStamp }]
      el.classList.add('held')
    }
    el.onpointermove = (e) => {
      if (e.pointerId !== this.pointer) return
      this.x = e.clientX - this.grabX
      this.y = e.clientY - this.grabY
      this.lastMove = e.timeStamp
      const history = this.samples
      history.push({ x: this.x, y: this.y, t: e.timeStamp })
      while (history.length > 2 && e.timeStamp - history[0].t > 90)
        history.shift()
      const first = history[0]
      const dx = this.x - first.x,
        dy = this.y - first.y
      const rate = Math.min(
        1000 / Math.max(10, e.timeStamp - first.t),
        1850 / Math.max(1, Math.hypot(dx, dy)),
      )
      this.vx = dx * rate
      this.vy = dy * rate
      this.paint()
    }
    const release = (e: PointerEvent) => {
      if (e.pointerId !== this.pointer) return
      this.pointer = -1
      el.classList.remove('held')
      const decay =
        e.type === 'pointerup' && !reduced.matches
          ? Math.exp(-Math.max(0, e.timeStamp - this.lastMove - 25) / 35)
          : 0
      this.vx *= decay
      this.vy *= decay
      this.spin =
        ((this.grabX * this.vy - this.grabY * this.vx) /
          Math.max(100, this.r * this.r)) *
        5
      ripple(this.x, this.y, 0.85)
      if (kind === 'bubble') {
        splash(this.x, this.y)
        if (!reduced.matches)
          el.animate(
            [{ opacity: 0 }, { opacity: 0, offset: 0.8 }, { opacity: 1 }],
            { duration: 3000 },
          )
      }
    }
    el.onpointerup = el.onpointercancel = el.onlostpointercapture = release
  }
  // Pool fabric drags behind and bends. Nothing else does.
  get cloth() {
    return !place.index && ['top', 'jeans', 'bottom'].includes(this.kind)
  }
  become() {
    if (this.slot < 0) return
    const thing = things[place.name][this.slot]
    this.el.dataset.kind = thing
    this.el.querySelector('img')!.src = sprites[thing]
  }
  layout(oldW: number, oldH: number) {
    const small = width <= 880
    const base = small
      ? Math.min(this.size, width * 0.15, 58)
      : Math.min(this.size, (width - 594) * 0.26, height * 0.21)
    const d = this.slot < 0 ? base : base * fit[place.name][this.slot]
    this.el.hidden = small && !this.mobile
    this.el.style.width = d + 'px'
    this.diameter = base
    this.r =
      d * (!place.index && ['top', 'bottom'].includes(this.kind) ? 0.32 : 0.44)
    if (oldW && small === oldW <= 880) {
      this.x *= width / oldW
      this.y *= height / oldH
    } else {
      const margin = (width - 594) * 0.005
      this.x = small
        ? (Math.abs(this.mobile) * width) / 100
        : this.bank > 0
          ? margin * this.bank
          : width + margin * this.bank
      this.y = small
        ? this.mobile > 0
          ? 42
          : height - 66
        : (this.level * height) / 100
    }
    this.paint()
  }
  paint() {
    this.el.style.transform =
      'translate3d(' +
      this.x +
      'px,' +
      this.y +
      'px,0) rotate(' +
      this.angle +
      'deg)'
  }
  get inverseMass() {
    return this.pointer !== -1 ? 0 : 1 / Math.max(300, this.r * this.r)
  }
  step(dt: number, now: number) {
    const speed = Math.hypot(this.vx, this.vy)
    if (speed > 75 && now - this.lastWake > 85 && this.kind !== 'bubble') {
      ripple(this.x, this.y, Math.min(0.72, speed / 900))
      this.lastWake = now
    }
    if (this.pointer !== -1) {
      if (now - this.lastMove > 80) this.vx = this.vy = 0
      return
    }
    if (!reduced.matches) {
      const drag = place.index ? 3.4 : this.cloth ? 2.9 : 1.45
      const damping = Math.exp(-dt * drag)
      this.vx *= damping
      this.vy *= damping
      this.spin *= Math.exp(-dt * 2)
      const phase = now * 0.001 + this.level
      // Only water keeps things moving once they come to rest.
      const float = place.index ? 0 : 1
      this.vx += Math.sin(phase * 0.8) * dt * 6 * float
      this.vy += Math.cos(phase) * dt * 7 * float
      this.angle += (this.spin + Math.sin(phase) * 4 * float) * dt
      // A gentle current clears the reading area only after a throw slows.
      if (speed < 110 && this.kind !== 'bubble') {
        if (width > 880 && Math.abs(this.x - width / 2) < 292 + this.r)
          this.vx += (this.x < width / 2 ? -1 : 1) * dt * 125
        if (width <= 880 && this.y > 60 && this.y < height - 103)
          this.vy += (this.y < height / 2 ? -1 : 1) * dt * 130
      }
      this.x += this.vx * dt
      this.y += this.vy * dt
    }
  }
  contain() {
    if (this.pointer !== -1) return
    const r = this.r * 1.1
    if (this.x < r || this.x > width - r) {
      this.vx = (this.x < r ? 1 : -1) * Math.abs(this.vx) * 0.63
      this.x = Math.max(r, Math.min(width - r, this.x))
      if (Math.abs(this.vx) > 80) ripple(this.x, this.y)
    }
    if (this.y < r || this.y > height - r) {
      this.vy = (this.y < r ? 1 : -1) * Math.abs(this.vy) * 0.63
      this.y = Math.max(r, Math.min(height - r, this.y))
      if (Math.abs(this.vy) > 80) ripple(this.x, this.y)
    }
  }
}

function collide(a: FloatBody, b: FloatBody) {
  const dx = b.x - a.x,
    dy = b.y - a.y
  const distance = Math.hypot(dx, dy)
  const overlap = a.r + b.r - distance
  if (overlap <= 0) return
  const total = a.inverseMass + b.inverseMass
  if (!total) return
  const nx = distance ? dx / distance : 1,
    ny = distance ? dy / distance : 0
  const share = a.inverseMass / total
  a.x -= nx * overlap * share
  a.y -= ny * overlap * share
  b.x += nx * overlap * (1 - share)
  b.y += ny * overlap * (1 - share)
  const approach = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny
  if (approach <= 0) return
  const impulse = approach * 1.58
  const twist = ((a.vy - b.vy) * nx - (a.vx - b.vx) * ny) * 0.16
  a.vx -= nx * impulse * share
  a.vy -= ny * impulse * share
  b.vx += nx * impulse * (1 - share)
  b.vy += ny * impulse * (1 - share)
  a.spin -= twist * share
  b.spin += twist * (1 - share)
  if (approach > 65)
    ripple(a.x + nx * a.r, a.y + ny * a.r, Math.min(1.25, approach / 450))
}

// Signed bank offsets count in from the left (+) or right (-).
const floats = [
  new FloatBody('buoy', -51, 20, 119, -21, 13),
  new FloatBody('ball', 57, 74, 102, -14, -15),
  new FloatBody('cup', -55, 83, 150, 12, -84),
  new FloatBody('jeans', -46, 51, 159, 24),
  new FloatBody('top', 42, 24, 153, -13, 32),
  new FloatBody('bottom', 61, 42, 134, 12, 51),
]
floats.forEach((body, i) => {
  body.slot = i
  body.become()
})
for (const side of [-1, 1])
  for (const [x, y, d] of [
    [24, 57, 13],
    [31, 60, 7],
    [75, 88, 12],
  ])
    floats.push(new FloatBody('bubble', side * x, side > 0 ? y : 100 - y, d, 0))

// Each sprite has a transparent gutter so the shader can sample adjacent
// water and soft, lower-resolution silhouettes without bleeding across cells.
export async function surfaceAtlas(index: number) {
  const atlas = document.createElement('canvas')
  atlas.width = 1536
  atlas.height = 1024
  const ctx = atlas.getContext('2d')!
  await Promise.all(
    things[names[index]].map(async (thing, i) => {
      const img = new Image()
      img.src = sprites[thing]
      await img.decode()
      ctx.save()
      ctx.translate((i % 3) * 512 + 256, Math.floor(i / 3) * 512 + 256)
      const scale = 300 / Math.max(img.naturalWidth, img.naturalHeight)
      ctx.scale(scale, scale)
      if (thing === 'top' || thing === 'bottom') {
        // The right-hand ties cross at an angle in the original flat lay.
        const top = thing === 'top'
        ctx.translate(-150, top ? -79 : -231)
        const cut = new Path2D('M0 159 H205 L228 154 L255 127 H300 V0 H0 Z')
        if (!top) cut.rect(0, 0, 300, 309)
        ctx.clip(cut, 'evenodd')
      } else {
        if (thing.endsWith('-left')) ctx.scale(-1, 1)
        ctx.translate(-img.naturalWidth / 2, -img.naturalHeight / 2)
      }
      ctx.drawImage(img, 0, 0)
      ctx.restore()
    }),
  )
  return atlas
}
const transforms = new Float32Array(24)
export function surfaceTransforms() {
  for (let i = 0; i < 6; i++) {
    const body = floats[i]
    const target =
      body.pointer !== -1 ? 0.07 : body.el.matches(':hover') ? 0.035 : 0
    body.lift += (target - body.lift) * 0.32
    transforms.set(
      [
        body.x,
        body.y,
        body.el.hidden ? 0 : body.diameter * (1 + body.lift),
        (body.angle * Math.PI) / 180,
      ],
      i * 4,
    )
  }
  return transforms
}

let active: FloatBody[] = []
function layout() {
  const w = width,
    h = height
  width = layer.clientWidth
  height = layer.clientHeight
  for (const item of floats) item.layout(w, h)
  active = floats.filter((item) => !item.el.hidden)
}
layout()
new ResizeObserver(layout).observe(layer)
onPlace(() => {
  for (const item of floats) item.become()
  layout()
})
let previous = performance.now()
function tick(now: number) {
  if (document.documentElement.classList.contains('below')) {
    requestAnimationFrame(tick)
    return
  }
  let elapsed = Math.min(0.065, (now - previous) / 1000)
  previous = now
  while (elapsed > 0) {
    // Short substeps keep fast throws from skipping across small objects.
    const dt = Math.min(elapsed, 1 / 150)
    for (const a of active) a.step(dt, now)
    for (let i = 0; i < active.length; i++) {
      const a = active[i]
      if (a.kind !== 'bubble')
        for (let j = i + 1; j < active.length; j++) {
          const b = active[j]
          if (b.kind !== 'bubble') collide(a, b)
        }
      a.contain()
    }
    if (!reduced.matches && !place.index)
      for (let i = 0; i < 3; i++) stepCloth(floats[i + 3], i, dt, now * 0.001)
    elapsed -= dt
  }
  for (const a of active) a.paint()
  requestAnimationFrame(tick)
}
requestAnimationFrame(tick)
