import { surfaceAtlas, surfaceTransforms } from './floats'
import { pool } from './field'

const main = document.querySelector('main')!
const ink = document.createElement('canvas')
const ctx = ink.getContext('2d')!
const date = document.querySelector('time')!
const now = new Date()
date.dateTime = now.toISOString()
const compact = matchMedia('(max-width:650px)')
function updateDate() {
  date.textContent = now.toLocaleString('en-US', {
    dateStyle: compact.matches ? 'medium' : 'full',
    timeStyle: 'short',
  })
}
updateDate()
compact.addEventListener('change', updateDate)

// Use the browser's line breaks and link positions, including inline links.
function typeset() {
  const box = main.getBoundingClientRect()
  const scale = 2.5
  ink.width = Math.ceil(box.width * scale) + 32
  ink.height = Math.ceil(box.height * scale)
  ctx.setTransform(scale, 0, 0, scale, 16 - box.left * scale, -box.top * scale)
  const walker = document.createTreeWalker(main, NodeFilter.SHOW_TEXT)
  const range = new Range()
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node.textContent!
    if (!text.trim()) continue
    const el = node.parentElement!
    const s = getComputedStyle(el)
    ctx.font =
      s.fontStyle + ' ' + s.fontWeight + ' ' + s.fontSize + ' ' + s.fontFamily
    ctx.letterSpacing = s.letterSpacing
    ctx.globalAlpha = Number(s.opacity)
    ctx.fillStyle = s.color
    const metrics = ctx.measureText('Ag')
    for (const word of text.matchAll(/\S+/g)) {
      range.setStart(node, word.index)
      range.setEnd(node, word.index + word[0].length)
      const b = range.getBoundingClientRect()
      const baseline =
        b.y +
        (b.height +
          metrics.fontBoundingBoxAscent -
          metrics.fontBoundingBoxDescent) /
          2
      ctx.fillText(word[0], b.x, baseline)
    }
    if (el.matches('a')) {
      const active = el.matches(':hover,:focus-visible')
      for (const rect of el.getClientRects()) {
        ctx.fillRect(rect.x, rect.bottom - 2, rect.width, active ? 2 : 0.8)
      }
    }
  }
  return {
    ink,
    x: box.left - 16 / scale,
    y: box.top + scrollY,
    width: ink.width / scale,
    height: ink.height / scale,
  }
}

document.fonts.ready.then(() => {
  const refresh = pool(
    document.querySelector('canvas')!,
    typeset,
    surfaceAtlas,
    surfaceTransforms,
  )
  if (!refresh) return
  new ResizeObserver(refresh).observe(main)
  for (const event of ['pointerover', 'pointerout', 'focusin', 'focusout'])
    main.addEventListener(event, refresh)
  document.addEventListener('selectionchange', () =>
    document.body.classList.toggle('live', !window.getSelection()?.toString()),
  )
})
import './dive'
