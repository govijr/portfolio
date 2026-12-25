// The same letter can lie in a pool, on snow or on desert sand.
export const names = ['pool', 'snow', 'desert'] as const
type Name = (typeof names)[number]

// Six floats keep their positions, but each place gives them a new body.
export const things: Record<Name, string[]> = {
  pool: ['buoy', 'ball', 'cup', 'jeans', 'top', 'bottom'],
  snow: ['beanie', 'bauble', 'cocoa', 'sled', 'mitten', 'mitten-left'],
  desert: ['hat', 'barrel', 'boots', 'skull', 'shades', 'canteen'],
}
// Diameters relative to the pool toys, also used by the shader.
export const fit: Record<Name, number[]> = {
  pool: [1, 1, 1, 1, 1, 1],
  snow: [1.02, 0.98, 0.78, 1.03, 0.8, 0.88],
  desert: [1.3, 1.08, 0.94, 0.98, 0.84, 0.98],
}
export const sprites: Record<string, string> = {
  buoy: '/art/buoy.webp',
  ball: '/art/ball.webp',
  cup: '/art/cup.webp',
  jeans: '/art/jeans.webp',
  top: '/art/bikini.webp',
  bottom: '/art/bikini.webp',
  beanie: '/art/beanie.webp',
  bauble: '/art/bauble.webp',
  cocoa: '/art/cocoa.webp',
  sled: '/art/sled.webp',
  mitten: '/art/mitten.webp',
  'mitten-left': '/art/mitten.webp',
  hat: '/art/hat.webp',
  barrel: '/art/barrel.webp',
  boots: '/art/boots.webp',
  skull: '/art/skull.webp',
  shades: '/art/shades.webp',
  canteen: '/art/canteen.webp',
}
const tints: Record<Name, [day: string, night: string]> = {
  pool: ['#90c5ff', '#061d49'],
  snow: ['#e3ebf8', '#2b3a5e'],
  desert: ['#e2a66c', '#2e2a3a'],
}

const root = document.documentElement
const inputs = [
  ...document.querySelectorAll<HTMLInputElement>('.places input'),
]
export const place = {
  name: (names.find((n) => n === root.dataset.place) ?? 'pool') as Name,
  get index() {
    return names.indexOf(this.name)
  },
}

type Listener = (x: number, y: number) => void
const listeners: Listener[] = []
export const onPlace = (f: Listener) => listeners.push(f)

// Night follows the system until someone picks a side.
const dark = matchMedia('(prefers-color-scheme: dark)')
const lamp = document.querySelector<HTMLButtonElement>('.places button')!
export const sky = { night: root.dataset.sky === 'night' }
const watchers: (() => void)[] = []
export const onSky = (f: () => void) => watchers.push(f)
export function setNight(night: boolean, chosen = true) {
  sky.night = night
  if (chosen) remember('sky', night ? 'night' : 'day')
  show()
  for (const f of watchers) f()
}
lamp.addEventListener('click', () => setNight(!sky.night))
dark.addEventListener('change', () => {
  if (!recall('sky')) setNight(dark.matches, false)
})

// Private windows can refuse storage. The switches still work.
function remember(key: string, value: string) {
  try {
    localStorage.setItem(key, value)
  } catch {}
}
function recall(key: string) {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function show() {
  root.dataset.sky = sky.night ? 'night' : 'day'
  lamp.setAttribute('aria-pressed', String(sky.night))
  root.dataset.place = place.name
  for (const input of inputs) input.checked = input.value === place.name
  document
    .querySelector<HTMLMetaElement>('meta[name=theme-color]')!
    .setAttribute('content', tints[place.name][sky.night ? 1 : 0])
}
show()
for (const input of inputs)
  input.addEventListener('change', () => {
    place.name = input.value as Name
    remember('place', place.name)
    show()
    const box = input.parentElement!.getBoundingClientRect()
    for (const f of listeners)
      f(box.x + box.width / 2, box.y + box.height / 2)
  })
