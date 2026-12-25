import { sunlight } from './caustics'
import { waterline, waveField } from './waterline'
import { swimmer } from './swim'
import * as T from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'

const rand = Math.random
const PI = Math.PI
function texture(
  w: number,
  h: number,
  paint: (c: CanvasRenderingContext2D) => void,
) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  paint(canvas.getContext('2d')!)
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  return map
}

export function createDepth(canvas: HTMLCanvasElement) {
  const renderer = new T.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
  })
  const swim = swimmer(canvas)
  const scene = new T.Scene()
  const camera = new T.PerspectiveCamera(52, 1, 0.03, 40)
  scene.background = new T.Color(0x76acff)
  scene.fog = new T.FogExp2(0x76acff, 0.164)
  const time = { value: 0 },
    night = { value: 0 }
  const waves = waveField()
  const caustics = sunlight(waves, time)
  const sun = new T.DirectionalLight(0xf5f8ff, 2.2)
  sun.position.set(-2.14, 6, 1.43)
  const ambient = new T.HemisphereLight(0xbddaff, 0x4878ee, 1.45)
  scene.add(sun, ambient)
  // All solid objects are stationary. Bake one shadow map and animate only the light field.
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap
  renderer.shadowMap.autoUpdate = false
  renderer.shadowMap.needsUpdate = true
  sun.castShadow = true
  sun.shadow.mapSize.set(1536, 1536)
  Object.assign(sun.shadow.camera, {
    left: -3,
    right: 3,
    top: 3,
    bottom: -3,
    near: 0.1,
    far: 14,
  })
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.normalBias = 0.004
  sun.shadow.radius = 4
  const glow = new T.PointLight(0x72bcff, 0.18, 1.55)
  glow.position.set(0, 0.48, 0.46)
  scene.add(glow)

  // Project moving bands of concentrated light in world space across every material.
  function wet(color: number, map: T.Texture | null = null, shine = 18) {
    const mat = new T.MeshPhongMaterial({
      color,
      map,
      shininess: shine,
      specular: 0x17272b,
    })
    mat.onBeforeCompile = (s) => {
      s.uniforms.lightMapSun = { value: caustics.map }
      s.vertexShader =
        'varying vec3 world;\n' +
        s.vertexShader.replace(
          '#include <project_vertex>',
          `
        #include <project_vertex>
        world=(modelMatrix*vec4(transformed,1.)).xyz;
      `,
        )
      s.fragmentShader =
        'varying vec3 world; uniform sampler2D lightMapSun;\n' +
        s.fragmentShader
          .replace(
            '#include <lights_fragment_end>',
            `
        #include <lights_fragment_end>
        vec2 hit=world.xz+world.y*vec2(.357,-.238);
        vec2 uvSun=hit/13.+.5;
        float concentration=texture2D(lightMapSun,uvSun).r*7.2;
        float edge=max(abs(hit.x),abs(hit.y));
        float strength=(1.-smoothstep(5.97,6.46,edge))*(1.-smoothstep(1.2,3.9,world.y));
        float sunlight=mix(.69,.22+.49*concentration,strength);
        reflectedLight.directDiffuse*=sunlight;
        reflectedLight.directSpecular*=sunlight;
        `,
          )
          .replace(
            '#include <opaque_fragment>',
            `
          outgoingLight*=vec3(.68,.84,1.11);
          #include <opaque_fragment>
        `,
          )
    }
    return mat
  }
  function mesh(
    g: T.BufferGeometry,
    m: T.Material,
    x: number,
    y: number,
    z: number,
    parent: T.Object3D = scene,
  ) {
    const o = new T.Mesh(g, m)
    o.position.set(x, y, z)
    o.receiveShadow = m instanceof T.MeshPhongMaterial
    o.castShadow = o.receiveShadow && !(g instanceof T.PlaneGeometry)
    parent.add(o)
    return o
  }
  function box(
    m: T.Material,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    r = 0,
    parent: T.Object3D = scene,
  ) {
    return mesh(
      r ? new RoundedBoxGeometry(w, h, d, 3, r) : new T.BoxGeometry(w, h, d),
      m,
      x,
      y,
      z,
      parent,
    )
  }
  function tube(m: T.Material, r: number, points: number[][]) {
    const curve = new T.CatmullRomCurve3(
      points.map(([x, y, z]) => new T.Vector3(x, y, z)),
    )
    return mesh(new T.TubeGeometry(curve, 80, r, 10), m, 0, 0, 0)
  }
  const tiles = texture(1024, 1024, (c) => {
    c.fillStyle = '#668eca'
    c.fillRect(0, 0, 1024, 1024)
    for (let y = 0; y < 1024; y += 64)
      for (let x = 0; x < 1024; x += 128) {
        c.fillStyle = 'hsl(216 83% ' + (71 + rand() * 13) + '%)'
        c.beginPath()
        c.roundRect(x + 1, y + 1, 126, 62, 3)
        c.fill()
        c.fillStyle = '#ffffff66'
        c.fillRect(x + 3, y + 1, 122, 1)
        c.fillStyle = '#16385044'
        c.fillRect(x + 2, y + 61, 124, 2)
      }
    for (let i = 0; i < 95000; i++) {
      c.fillStyle = 'rgba(5,30,26,' + rand() * 0.17 + ')'
      c.fillRect(rand() * 1024, rand() * 1024, rand() * 3, rand() * 3)
    }
  })
  tiles.wrapS = tiles.wrapT = T.RepeatWrapping
  tiles.repeat.set(10, 10)
  tiles.anisotropy = 8
  const ceramic = wet(0xffffff, tiles)
  mesh(new T.PlaneGeometry(24, 24), ceramic, 0, 0, 0).rotation.x = -PI / 2
  const wall = new T.PlaneGeometry(24, 24)
  for (let i = 0; i < 4; i++) {
    const angle = (i * PI) / 2
    mesh(
      wall,
      ceramic,
      -6 * Math.sin(angle),
      0,
      -6 * Math.cos(angle),
    ).rotation.y = angle
  }
  const metal = wet(0x99b8bf, null, 85),
    dark = wet(0x192725),
    rubber = wet(0x353931)
  for (const x of [-3.2, -2.4])
    tube(metal, 0.043, [
      [x, 0.5, -6],
      [x, 0.55, -5.55],
      [x, 1, -5.46],
      [x, 4.8, -5.46],
    ])
  for (let y = 0.75; y < 4; y += 0.37)
    box(metal, -2.8, y, -5.46, 0.81, 0.05, 0.18, 0.02)
  const lane = wet(0x224fba)
  for (const x of [-3, 0, 3]) {
    box(lane, x, 0.003, 0, 0.18, 0.004, 10.4)
    for (const sign of [-1, 1]) {
      box(lane, x, 0.003, sign * 5.2, 1.12, 0.004, 0.19)
      box(lane, x, 1.72, sign * 5.995, 0.18, 3.44, 0.008)
      box(lane, x, 1.08, sign * 5.994, 1.12, 0.18, 0.01)
    }
  }
  // Recessed lamps around the walls give the swimmer landmarks at night.
  const lens = new T.MeshBasicMaterial({ color: 0xe4f3ff })
  for (const sign of [-1, 1])
    for (const z of [-3.6, 0, 3.6]) {
      mesh(
        new T.CylinderGeometry(0.19, 0.19, 0.06, 40),
        metal,
        sign * 5.98,
        1.45,
        z,
      ).rotation.z = PI / 2
      mesh(
        new T.SphereGeometry(0.15, 32, 16),
        lens,
        sign * 5.95,
        1.45,
        z,
      ).scale.x = 0.22
    }
  const shadowMap = texture(256, 256, (c) => {
    const g = c.createRadialGradient(128, 128, 0, 128, 128, 128)
    g.addColorStop(0, '#00131fff')
    g.addColorStop(0.48, '#001c29cf')
    g.addColorStop(1, '#001a2800')
    c.fillStyle = g
    c.fillRect(0, 0, 256, 256)
  })
  function shadow(x: number, z: number, w: number, d: number, opacity: number) {
    const m = new T.MeshBasicMaterial({
      map: shadowMap,
      transparent: true,
      opacity,
      depthWrite: false,
    })
    mesh(new T.PlaneGeometry(w, d), m, x, 0.007, z).rotation.x = -PI / 2
  }
  shadow(0.34, -0.54, 2.8, 2.3, 0.76)
  shadow(0, -0.32, 1.76, 1.56, 1)
  shadow(0, 0.37, 1.65, 0.68, 0.84)

  // Pitted ABS housing, mineral deposits and algae along the lower edge.
  const patina = texture(768, 768, (c) => {
    c.fillStyle = '#e4d8b9'
    c.fillRect(0, 0, 768, 768)
    for (let i = 0; i < 470; i++) {
      let x = rand() * 768,
        y = rand() * 768
      const r = rand() ** 3 * 54 + 2
      for (let j = 0; j < 85; j++) {
        c.fillStyle = rand() > 0.45 ? '#5b4c211c' : '#4b502017'
        c.fillRect(
          x + (rand() - rand()) * r,
          y + (rand() - rand()) * r,
          r * rand() * 0.24,
          r * rand() * 0.22,
        )
      }
    }
    for (let i = 0; i < 80000; i++) {
      c.fillStyle = rand() > 0.1 ? '#36331322' : '#44311766'
      c.fillRect(rand() * 768, rand() * 768, rand() * 2, rand() * 3)
    }
    for (let i = 0; i < 13000; i++) {
      const x = rand() * 768
      c.fillStyle = rand() > 0.5 ? '#3b412347' : '#58603253'
      c.fillRect(
        x,
        768 - rand() ** 3 * (68 + 28 * Math.sin(x * 0.04)),
        rand() * 6,
        rand() * 9,
      )
    }
  })
  const shell = wet(0xffffff, patina),
    trim = wet(0x948870, patina)
  box(trim, 0, 0.53, -0.46, 1.07, 1.01, 0.75, 0.075)
  box(dark, 0, 0.54, -0.128, 1.1, 1.044, 0.065, 0.035)
  box(shell, 0, 0.54, -0.045, 1.14, 1.08, 0.16, 0.045)
  box(trim, 0, 0.639, 0.034, 0.985, 0.775, 0.042, 0.021)
  box(dark, 0, 0.639, 0.056, 0.938, 0.724, 0.052, 0.026)
  for (let i = 0; i < 28; i++)
    box(dark, 0.537, 0.78, -0.21 - i * 0.018, 0.006, 0.26, 0.009)
  for (let i = 0; i < 33; i++)
    box(dark, -0.36 + i * 0.022, 1.037, -0.42, 0.011, 0.003, 0.24)
  for (let i = 0; i < 15; i++)
    box(dark, 0.237 + i * 0.016, 0.146, 0.036, 0.008, 0.084, 0.006)
  box(dark, -0.063, 0.15, 0.036, 0.32, 0.022, 0.012, 0.006)
  box(trim, -0.29, 0.15, 0.039, 0.061, 0.03, 0.014, 0.006)
  box(
    new T.MeshBasicMaterial({ color: 0x75ffaf }),
    0.16,
    0.15,
    0.041,
    0.018,
    0.009,
    0.008,
  )
  const badge = texture(192, 98, (c) => {
    c.fillStyle = '#343534'
    c.font = 'bold 52px monospace'
    c.fillText('G/01', 21, 64)
  })
  mesh(
    new T.PlaneGeometry(0.158, 0.08),
    new T.MeshBasicMaterial({ map: badge, transparent: true }),
    -0.435,
    0.15,
    0.037,
  )
  const glass = new T.MeshPhongMaterial({
    color: 0x031b19,
    emissive: 0x032521,
    shininess: 80,
    specular: 0x28686a,
  })
  box(glass, 0, 0.639, 0.079, 0.898, 0.68, 0.032, 0.016)
  const boot = texture(720, 540, (c) => {
    const phosphor = c.createRadialGradient(360, 258, 40, 360, 258, 439)
    phosphor.addColorStop(0, '#0b352d')
    phosphor.addColorStop(0.77, '#031916')
    phosphor.addColorStop(1, '#000606')
    c.fillStyle = phosphor
    c.fillRect(0, 0, 720, 540)
    const reflection = c.createLinearGradient(10, 12, 40, 180)
    reflection.addColorStop(0, '#a6f9ff40')
    reflection.addColorStop(1, '#bfffff00')
    c.fillStyle = reflection
    c.beginPath()
    c.roundRect(20, 12, 680, 330, 50)
    c.fill()
    c.shadowColor = '#44ffae'
    c.shadowBlur = 18
    c.fillStyle = '#93ffbf'
    c.font = 'bold 96px monospace'
    c.textAlign = 'center'
    c.fillText('>_', 360, 277)
    c.font = '23px monospace'
    c.fillText('PRESS TO BOOT', 360, 348)
    c.fillStyle = '#0003'
    for (let i = 0; i < 540; i += 4) c.fillRect(0, i, 720, 1)
  })
  const screen = mesh(
    new T.PlaneGeometry(0.863, 0.64),
    new T.MeshBasicMaterial({ map: boot }),
    0,
    0.639,
    0.096,
  )
  const marine = wet(0x405639)
  const pebble = new T.IcosahedronGeometry(1, 0)
  for (let i = 0; i < 38; i++) {
    const a = rand() * PI * 2,
      r = 0.68 + rand() ** 2 * 1.75
    const stone = mesh(
      pebble,
      i % 3 ? marine : trim,
      Math.cos(a) * r,
      0.007,
      Math.sin(a) * r - 0.36,
    )
    stone.rotation.y = a
    const size = 0.006 + rand() ** 3 * 0.037
    stone.scale.set(size, size * 0.42, size * 0.66)
  }
  const keys = new T.Group()
  scene.add(keys)
  keys.position.set(-0.04, 0.06, 0.39)
  keys.rotation.y = -0.12
  box(trim, 0, 0, 0, 0.97, 0.075, 0.34, 0.021, keys)
  const keyGeometry = new RoundedBoxGeometry(0.049, 0.036, 0.044, 1, 0.005)
  for (let j = 0; j < 5; j++)
    for (let i = 0; i < 16; i++) {
      if (j === 4 && i >= 4 && i < 11) continue
      mesh(
        keyGeometry,
        i > 12 || j === 0 ? trim : shell,
        (i - 7.5) * 0.057,
        0.053,
        (j - 2) * 0.058,
        keys,
      )
    }
  box(shell, -0.03, 0.053, 0.116, 0.38, 0.036, 0.045, 0.005, keys)
  tube(rubber, 0.011, [
    [-0.45, 0.06, 0.25],
    [-0.73, 0.035, 0.28],
    [-0.87, 0.013, 0.13],
    [-0.8, 0.026, -0.15],
    [-0.49, 0.13, -0.33],
  ])
  tube(dark, 0.016, [
    [0.5, 0.21, -0.61],
    [0.86, 0.022, -0.78],
    [1.32, 0.018, -0.55],
    [1.18, 0.018, 0.15],
    [1.69, 0.019, 0.27],
    [2.45, 0.017, -0.19],
    [4, 0.024, 0.25],
  ])
  // The ceiling is the pool surface seen from below.
  const vertexShader = `varying vec2 v; void main(){v=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`
  scene.add(waterline(time, night, tiles, waves))
  // Soft sunbeams and drifting silt at several distances from the lens.
  const shafts = new T.ShaderMaterial({
    uniforms: { clock: time, night },
    vertexShader,
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    fragmentShader: `
    varying vec2 v;uniform float clock,night;
    void main(){
      float x=v.x*36.+v.y*10.;
      float a=.5+.5*sin(x*2.+sin(x*4.+clock*.43)+clock*.35);
      float b=.5+.5*sin(x*8.+clock*.4+sin(x*3.-clock*.3));
      gl_FragColor=vec4(.73,.87,1.,(.026+.14*a*a+.08*b*b)*smoothstep(0.,.85,v.y)*(1.-smoothstep(.65,.96,v.y))*(1.-night)*smoothstep(.12,2.,cameraPosition.z+1.7));
    }`,
  })
  const rays = mesh(new T.PlaneGeometry(17, 4), shafts, 0, 2, -1.7)
  const dust = new T.BufferGeometry()
  const positions = Array.from({ length: 2200 }, () => [
    (rand() - 0.5) * 10,
    rand() * 4,
    rand() * 8 - 5,
  ]).flat()
  dust.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  const mote = texture(32, 32, (c) => {
    const g = c.createRadialGradient(16, 16, 0, 16, 16, 16)
    g.addColorStop(0, 'white')
    g.addColorStop(1, '#ffffff00')
    c.fillStyle = g
    c.fillRect(0, 0, 32, 32)
  })
  const specks = new T.Points(
    dust,
    new T.PointsMaterial({
      map: mote,
      color: 0xdceaff,
      size: 0.012,
      transparent: true,
      opacity: 0.38,
      depthWrite: false,
    }),
  )
  scene.add(specks)
  const bubbleMat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    vertexShader,
    fragmentShader: `
    varying vec2 v;
    void main(){
      vec2 p=v*2.-1.;float r=length(p);
      if(r>1.)discard;
      float edge=smoothstep(.69,1.,r);
      float flash=exp(-65.*dot(p-vec2(-.34,.56),p-vec2(-.34,.56)));
      vec3 color=mix(vec3(.09,.22,.5),vec3(.85,1.,1.),smoothstep(.76,.98,r)+flash);
      gl_FragColor=vec4(color,(.045+edge*.62+flash)*(1.-smoothstep(.96,1.,r)));
    }`,
  })
  const bubbles = Array.from({ length: 112 }, (_, i) => {
    const size = 0.009 + rand() ** 3 * (i < 18 ? 0.04 : 0.105)
    const o = mesh(new T.PlaneGeometry(size, size * 0.93), bubbleMat, 0, 0, 0)
    return { o, seed: rand(), x: rand() - 0.5, z: rand() }
  })
  const waterColor = new T.Color(0x76acff),
    deepColor = new T.Color(0x041441)
  const point = new T.Vector3()
  function draw(
    t: number,
    dive: number,
    zoom: number,
    mx: number,
    my: number,
    midnight: number,
    dt: number,
    canMove: boolean,
  ) {
    const w = canvas.clientWidth,
      h = canvas.clientHeight
    const ratio = Math.min(devicePixelRatio, 1.75, Math.sqrt(2300000 / (w * h)))
    if (
      canvas.width !== Math.floor(w * ratio) ||
      canvas.height !== Math.floor(h * ratio)
    )
      renderer.setSize(w * ratio, h * ratio, false)
    time.value = t
    night.value = midnight
    sun.intensity = 2.2 - midnight * 2.12
    ambient.intensity = 1.45 - midnight * 1.26
    scene.fog!.color.copy(waterColor).lerp(deepColor, midnight)
    ;(scene.background as T.Color).copy(scene.fog!.color)
    camera.aspect = w / h
    const fit = Math.max(1, Math.min(2.2, 0.76 / camera.aspect))
    const near = Math.max(0.435, 0.485 / camera.aspect)
    const drift = (1 - zoom) * dive
    camera.position.set(
      (0.66 + mx * 0.38 + Math.sin(t * 0.54) * 0.038) * drift,
      0.639 +
        (0.24 + my * 0.36 + Math.cos(t * 0.78) * 0.036) * drift +
        3.17 * (1 - dive),
      T.MathUtils.lerp(
        2.42 * fit,
        0.096 + near / Math.tan((26 * PI) / 180),
        zoom,
      ) +
        1.15 * (1 - dive),
    )
    camera.lookAt(0, 0.639 + 0.045 * drift, -0.04)
    swim(camera, dt, dive, zoom, canMove)
    // Keep the shaft layer away from the near plane during a swim.
    rays.visible = camera.position.z > -1.58

    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    screen.visible = zoom < 0.94
    specks.position.set(0.13 * Math.sin(t * 0.32), 0.07 * Math.sin(t * 0.48), 0)
    bubbles.forEach(({ o, seed, x, z }, i) => {
      const vent = i < 18
      const y = ((seed + t * (0.12 + seed * 0.16)) % 1) * 3.9
      o.visible = vent || i < 34 || dive < 0.99
      o.position.set(
        (vent ? 0.44 + x * 0.12 : x * 5) + 0.067 * Math.sin(y * 4 + seed * 12),
        y + (vent ? 0.98 : 0),
        vent ? -0.15 : z * 2.4,
      )
      if (i >= 34) {
        // Entry bubbles stay close to the lens while the camera pitches forward.
        o.position.set(
          x * 2.65,
          (((seed + t * 0.75) % 1) - 0.5) * 1.8,
          -0.35 - z * 1.4,
        )
        o.position.applyQuaternion(camera.quaternion).add(camera.position)
      }
      o.quaternion.copy(camera.quaternion)
      o.scale.setScalar(vent || i < 34 ? 1 : Math.min(1, (1 - dive) * 5))
    })
    caustics.update(renderer)
    renderer.render(scene, camera)
    const p = point.set(0, 0.639, 0.096).project(camera)
    const cx = ((p.x + 1) * w) / 2,
      cy = ((1 - p.y) * h) / 2
    const visible =
      camera.position.z > 0.11 &&
      p.z < 1 &&
      p.z > 0 &&
      Math.abs(p.x) < 1.3 &&
      Math.abs(p.y) < 1.3
    const width =
      (0.86 * h * camera.projectionMatrix.elements[5]) /
      (2 *
        Math.max(0.3, camera.position.distanceTo(point.set(0, 0.639, 0.096))))
    return { cx, cy, width, visible }
  }
  return draw
}
