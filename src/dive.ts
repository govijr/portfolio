import { ripple, plunge } from './field'
import { setNight, sky } from './places'
import { terminal } from './terminal'

const still = matchMedia('(prefers-reduced-motion: reduce)')
const surfaceCanvas = document.querySelector('canvas')!
const dialog = document.createElement('dialog')
dialog.className = 'depth'
dialog.setAttribute('aria-label', 'The deep end')
dialog.innerHTML = `
  <canvas aria-hidden="true"></canvas>
  <button class="monitor" aria-label="Boot sunken terminal"></button>
  <section hidden aria-label="Terminal">
    <div role="log"></div>
    <label>$ <input aria-label="Command" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" maxlength="90" enterkeyhint="go"></label>
  </section>
  <button class="back" hidden>← Back</button>
  <div class="swim" hidden>
    <button class="home" hidden>↺ Terminal</button>
    <div class="stick" aria-hidden="true"></div>
    <span></span>
  </div>
  <button class="up">↑ Surface</button>`
document.body.append(dialog)
const canvas = dialog.querySelector('canvas')!
const hint = dialog.querySelector('.swim span')!
hint.textContent = matchMedia('(any-pointer: coarse), (max-width:650px)')
  .matches
  ? 'Drag to look · Use the stick to swim'
  : 'Drag to look · WASD to swim · E / Q up & down'
const monitor = dialog.querySelector<HTMLButtonElement>('.monitor')!
const panel = dialog.querySelector('section')!
const up = dialog.querySelector<HTMLButtonElement>('.up')!
const back = dialog.querySelector<HTMLButtonElement>('.back')!
let draw: ReturnType<typeof import('./depth').createDepth> | undefined
let loading: Promise<void> | undefined
function prepare() {
  return (loading ??= import('./depth')
    .then((m) => {
      draw = m.createDepth(canvas)
    })
    .catch((err) => {
      console.error(err)
      loading = undefined
    }))
}
let diving = false,
  booted = false,
  progress = 0,
  focus = 0,
  light = 0,
  last = 0
let mx = 0,
  my = 0,
  x = 0,
  y = 0
const ease = (v: number) => v * v * (3 - 2 * v)
const clamp = (v: number) => Math.max(0, Math.min(1, v))
const { input, dance } = terminal(panel, ascend, () => setNight(!sky.night))
function ascend() {
  dance.stop()
  diving = false
  booted = false
  input.blur()
}
function leave() {
  dance.stop()
  booted = false
  input.blur()
  monitor.hidden = false
  monitor.focus()
}
back.onclick = leave
up.onclick = ascend
monitor.onclick = () => {
  if (!diving || progress < 0.85) return
  booted = true
  monitor.hidden = true
  panel.hidden = false
  input.focus({ preventScroll: true })
}
dialog.oncancel = (e) => {
  e.preventDefault()
  if (booted) leave()
  else ascend()
}
dialog.onpointermove = (e) => {
  if (e.pointerType === 'mouse') {
    mx = e.clientX / innerWidth - 0.5
    my = 0.5 - e.clientY / innerHeight
  }
}
// A browser can dismiss the native modal independently of the ascent animation.
dialog.onclose = () => {
  if (dialog.open) return
  diving = booted = false
  progress = focus = plunge[2] = 0
  document.documentElement.classList.remove('below')
  surfaceCanvas.style.removeProperty('transform')
  surfaceCanvas.style.removeProperty('transform-origin')
  surfaceCanvas.style.removeProperty('filter')
  ripple(innerWidth / 2, innerHeight / 2, 2)
  window.dispatchEvent(new Event('scroll'))
}
function animate(now: number) {
  if (!dialog.open) return
  const dt = Math.min(0.07, (now - last) / 1000)
  last = now
  const step = still.matches ? 3 : dt
  focus = clamp(focus + (booted ? 1 : -1) * step * 1.4)
  if (diving || !focus)
    progress = clamp(
      progress + (diving ? 1 : -1) * step * (diving ? 0.48 : 0.68),
    )
  if (!progress && !diving) {
    dialog.close()
    return
  }
  light = clamp(light + (sky.night ? 1 : -1) * step * 1.6)
  x += (mx - x) * dt * 3
  y += (my - y) * dt * 3
  const d = ease(progress),
    zoom = ease(focus)
  const crossing = ease(clamp((progress - 0.08) / 0.32))
  const foam = Math.sin(crossing * Math.PI)
  plunge[2] = still.matches ? 0 : crossing
  dialog.style.opacity = String(crossing)
  canvas.style.filter =
    foam > 0.01
      ? 'blur(' + foam * 8 + 'px) brightness(' + (1 + foam * 0.8) + ')'
      : ''
  surfaceCanvas.style.transform = 'scale(' + (1 + crossing * 0.52) + ')'
  surfaceCanvas.style.filter = foam > 0.01 ? 'blur(' + foam * 5 + 'px)' : ''
  document.documentElement.classList.toggle('below', crossing === 1)
  const { cx, cy, width, visible } = draw!(
    still.matches ? 0 : now / 1000,
    d,
    zoom,
    still.matches ? 0 : x,
    still.matches ? 0 : y,
    light,
    dt,
    diving && progress === 1 && !booted && focus === 0,
  )
  monitor.hidden = booted || !visible
  const target = booted ? panel : monitor
  target.style.left = (visible ? cx : 0) + 'px'
  target.style.top = (visible ? cy : 0) + 'px'
  target.style.width = width + 'px'
  panel.style.opacity = String(clamp((zoom - 0.93) * 15))
  panel.hidden = !booted
  back.hidden = !booted
  up.style.opacity = String(ease(clamp((progress - 0.66) * 3)))
  requestAnimationFrame(animate)
}
async function descend(px = innerWidth / 2, py = innerHeight / 2) {
  if (dialog.open || diving) return
  diving = true
  await prepare()
  if (!draw || !diving) {
    diving = false
    return
  }
  light = sky.night ? 1 : 0
  plunge.set([px, py, 0])
  surfaceCanvas.style.transformOrigin = px + 'px ' + py + 'px'
  monitor.hidden = false
  dialog.classList.remove('keyboard')
  dialog.showModal()
  last = performance.now()
  animate(last)
}
canvas.addEventListener('webglcontextlost', ascend)
let hold = 0,
  pulse = 0,
  pointer = -1,
  startX = 0,
  startY = 0
function cancel() {
  clearTimeout(hold)
  clearInterval(pulse)
  pointer = -1
}
addEventListener('pointerdown', (e) => {
  cancel()
  if (
    dialog.open ||
    !e.isPrimary ||
    e.button !== 0 ||
    (e.target as Element).closest('a,.toy,article,header,button,.places')
  )
    return
  pointer = e.pointerId
  startX = e.clientX
  startY = e.clientY
  let n = 0
  pulse = window.setInterval(() => {
    if (++n === 2) void prepare()
    ripple(startX, startY, 1 + n * 0.35)
  }, 315)
  hold = window.setTimeout(() => {
    cancel()
    void descend(startX, startY)
  }, 1850)
})
addEventListener('pointermove', (e) => {
  if (
    pointer === e.pointerId &&
    Math.hypot(e.clientX - startX, e.clientY - startY) > 12
  )
    cancel()
})
for (const event of [
  'pointerup',
  'pointercancel',
  'blur',
  'scroll',
  'contextmenu',
])
  addEventListener(event, cancel)
addEventListener('keydown', (e) => {
  if (e.key === 'Tab') dialog.classList.add('keyboard')
  if (e.key === 'Escape') {
    cancel()
    if (dialog.open) {
      e.preventDefault()
      if (e.repeat) return
      if (booted) leave()
      else ascend()
    } else diving = false
  }
  if (
    !dialog.open &&
    e.code === 'KeyD' &&
    !e.repeat &&
    !e.metaKey &&
    !e.ctrlKey &&
    !e.altKey &&
    !getSelection()?.toString()
  )
    void descend()
})
