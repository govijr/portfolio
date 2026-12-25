import { Euler, Quaternion, PerspectiveCamera, Vector3, MathUtils } from 'three'

const movement = new Set([
  'KeyW',
  'KeyA',
  'KeyS',
  'KeyD',
  'KeyQ',
  'KeyE',
  'ArrowLeft',
  'ArrowRight',
  'ArrowUp',
  'ArrowDown',
])

export function swimmer(canvas: HTMLCanvasElement) {
  const dialog = canvas.closest('dialog')!
  const stick = dialog.querySelector<HTMLElement>('.stick')!
  const home = dialog.querySelector<HTMLButtonElement>('.home')!
  const controls = dialog.querySelector<HTMLElement>('.swim')!
  const monitor = dialog.querySelector<HTMLButtonElement>('.monitor')!
  const keys = new Set<string>()
  const position = new Vector3(),
    velocity = new Vector3(),
    desired = new Vector3()
  const view = new Euler(0, 0, 0, 'YXZ')
  let active = false,
    enabled = false,
    turn = -1,
    pad = -1,
    lastX = 0,
    lastY = 0,
    dx = 0,
    dy = 0
  let side = 0,
    forward = 0,
    thrust = 0,
    dragged = false,
    returnTime = 0
  function release() {
    keys.clear()
    turn = pad = -1
    dx = dy = side = forward = thrust = 0
    velocity.setScalar(0)
    stick.style.removeProperty('--offset')
  }
  function reset() {
    release()
    active = enabled = false
    returnTime = 0
    controls.hidden = home.hidden = true
    canvas.style.opacity = ''
  }
  dialog.addEventListener('close', reset)
  window.addEventListener('blur', release)
  function goHome() {
    if (!enabled || !active) return
    release()
    returnTime = matchMedia('(prefers-reduced-motion: reduce)').matches
      ? 0.001
      : 0.52
  }
  home.onclick = goHome
  window.addEventListener('keydown', (e) => {
    if (
      !enabled ||
      returnTime ||
      e.metaKey ||
      e.altKey ||
      e.ctrlKey ||
      e.target instanceof HTMLInputElement
    )
      return
    if (e.code === 'KeyR') goHome()
    if (!movement.has(e.code) || (e.repeat && !keys.has(e.code))) return
    e.preventDefault()
    keys.add(e.code)
  })
  window.addEventListener('keyup', (e) => keys.delete(e.code))
  function steer(e: PointerEvent) {
    const rect = stick.getBoundingClientRect()
    const x = e.clientX - rect.left - rect.width / 2,
      y = e.clientY - rect.top - rect.height / 2
    const radius = Math.max(28, Math.hypot(x, y))
    side = x / radius
    forward = -y / radius
    stick.style.setProperty(
      '--offset',
      side * 27 + 'px ' + -forward * 27 + 'px',
    )
  }
  dialog.addEventListener('pointerdown', (e) => {
    if (!enabled || returnTime || e.button !== 0) return
    const target = e.target as HTMLElement
    if (target === stick && pad === -1) {
      pad = e.pointerId
      steer(e)
    } else if ((target === canvas || target === monitor) && turn === -1) {
      turn = e.pointerId
      lastX = e.clientX
      lastY = e.clientY
      dragged = false
    } else return
    target.setPointerCapture(e.pointerId)
  })
  dialog.addEventListener('pointermove', (e) => {
    if (e.pointerId === pad) steer(e)
    if (e.pointerId !== turn) return
    const x = e.clientX - lastX,
      y = e.clientY - lastY
    if (!dragged && Math.hypot(x, y) < 4) return
    if (!dragged && e.target === monitor) canvas.setPointerCapture(e.pointerId)
    dragged = true
    const scale = 2.9 / Math.min(innerWidth, innerHeight)
    dx += x * scale
    dy += y * scale
    lastX = e.clientX
    lastY = e.clientY
  })
  monitor.addEventListener(
    'click',
    (e) => {
      if (dragged && e.detail > 0) e.stopImmediatePropagation()
    },
    true,
  )
  dialog.addEventListener('lostpointercapture', (e) => {
    if (e.pointerId === turn && !(e.target === monitor && dragged)) turn = -1
    if (e.pointerId === pad) {
      pad = -1
      side = forward = 0
      stick.style.removeProperty('--offset')
    }
  })
  dialog.addEventListener(
    'wheel',
    (e) => {
      if (!enabled || returnTime || e.ctrlKey) return
      e.preventDefault()
      thrust = MathUtils.clamp(
        thrust - e.deltaY * (e.deltaMode ? 0.1 : 0.006),
        -1.6,
        1.6,
      )
    },
    { passive: false },
  )

  const key = (code: string) => Number(keys.has(code))
  function update(
    camera: PerspectiveCamera,
    dt: number,
    dive: number,
    zoom: number,
    canMove: boolean,
  ) {
    enabled = canMove
    controls.hidden = !enabled
    if (!enabled) release()
    if (returnTime) {
      returnTime = Math.max(0, returnTime - dt)
      canvas.style.opacity = String(
        Math.min(1, Math.abs(returnTime - 0.26) * 4),
      )
      if (returnTime <= 0.26) active = false
    }
    home.hidden = !active
    if (!active) {
      position.copy(camera.position)
      view.setFromQuaternion(camera.quaternion, 'YXZ')
      if (
        !enabled ||
        returnTime ||
        !(keys.size || dx || dy || side || forward || thrust)
      )
        return
      active = true
    }
    if (enabled && !returnTime) {
      view.y += dx + dt * 1.65 * (key('ArrowLeft') - key('ArrowRight'))
      view.x = MathUtils.clamp(
        view.x + dy + dt * 1.4 * (key('ArrowUp') - key('ArrowDown')),
        -1.54,
        1.54,
      )
      dx = dy = 0
      desired
        .set(
          side + key('KeyD') - key('KeyA'),
          0,
          key('KeyS') - key('KeyW') - forward - thrust,
        )
        .applyEuler(view)
      desired.y += key('KeyE') - key('KeyQ')
      thrust *= Math.exp(-5 * dt)
      velocity.lerp(
        desired.clampLength(0, 1).multiplyScalar(2.25),
        1 - Math.exp(-6 * dt),
      )
      // Slide along the walls, the ladder and the computer instead of crossing them.
      const blocked = (x: number, y: number, z: number) =>
        (Math.abs(x) < 0.77 && y < 1.29 && z > -1.04 && z < 0.46) ||
        (Math.abs(x) < 0.7 && y < 0.34 && z >= 0.46 && z < 0.76) ||
        (x > -3.42 && x < -2.18 && z < -5.23)
      for (const axis of ['x', 'z', 'y'] as const) {
        const prev = position[axis]
        const min = axis === 'y' ? 0.23 : -5.76,
          max = axis === 'y' ? 3.68 : 5.76
        position[axis] = MathUtils.clamp(prev + velocity[axis] * dt, min, max)
        if (blocked(position.x, position.y, position.z)) position[axis] = prev
      }
    }
    // Return to the same swimming position after the close-up.
    if (dive < 1) {
      // Surface vertically from wherever the swimmer is, including behind the CRT.
      camera.position.copy(position)
      camera.position.y = MathUtils.lerp(3.86, position.y, dive)
      camera.rotation.copy(view)
    } else {
      camera.position.lerp(position, 1 - zoom)
      camera.quaternion.slerp(rotation.setFromEuler(view), 1 - zoom)
    }
  }
  const rotation = new Quaternion()
  return update
}
