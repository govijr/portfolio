import { deformation, gridSize } from './cloth'
import {
  cactusShadow,
  firShadow,
  groundCode,
  press,
  reliefTile,
  trackField,
} from './ground'
import { fit, names, onPlace, onSky, place, sky } from './places'

const disturbances: {
  x: number
  y: number
  start: number
  strength: number
}[] = []
const waveData = new Float32Array(14 * 4)
export function ripple(x: number, y: number, strength = 1) {
  disturbances.unshift({ x, y, strength, start: performance.now() })
  if (disturbances.length > 14) disturbances.pop()
  if (place.index) press(x, y, x, y, 11 + 9 * strength, 0.45 + 0.4 * strength)
}

export const plunge = new Float32Array(3)
const fragment = `#version 300 es
precision highp float;
uniform sampler2D letters, palm, noiseMap;
uniform vec2 screen,resolution;
uniform vec4 paper;
uniform sampler2D clothMap;
uniform mediump sampler2DArray atlas;
uniform vec4 bodies[6];
uniform bvec3 ready;
// The old and new place, and the circle that turns one into the other.
uniform ivec2 places;
uniform vec3 front;
float layer=0.;
const float fit[18]=float[18](${names
  .flatMap((name) => fit[name])
  .map((v) => v.toFixed(2))
  .join()});
uniform vec4 waves[14];
uniform float t,visible,night;
// How bright the floating toys are, set per pixel at night.
vec3 tone=vec3(1.);
uniform vec3 plunge;
out vec4 pixel;

vec2 noise(vec2 p){
  vec2 f=fract(p);
  return texture(noiseMap,(floor(p)+f*f*(3.-2.*f)+.5)/256.).rg-.5;
}
vec2 flow(vec2 p,float time){
  vec2 a=noise(p+vec2(.34,-.19)*time);
  vec2 b=noise(mat2(.8,.6,-.6,.8)*p*1.55+vec2(-.24,.38)*time);
  return a+.57*b;
}
float light(vec2 p,float time){
  vec2 f=flow(p*.8,time);
  vec2 d=noise(p+f*.78+time*.16);
  float r=min(abs(d.x),abs(d.y)*1.6);
  return .43*exp(-r*35.)+.57*exp(-r*7.);
}
// Use the alpha mip levels as progressively softer outlines, in world pixels.
vec4 sampleBody(vec2 origin,vec2 local,float scale,float blur){
  vec2 uv=(origin+clamp(local*scale,vec2(-247.),vec2(247.)))/vec2(1536.,1024.);
  return textureLod(atlas,vec3(uv,layer),clamp(log2(scale*blur),0.,5.));
}
// Invert the spring grid to find the fabric passing under this pixel.
vec2 fabricUV(vec2 point, int garment, float diameter){
  vec2 uv=point/diameter;
  vec2 rest=uv;
  for(int k=0;k<2;k++){
    vec2 cell=clamp(rest+.5,0.,1.)*12.+.5;
    cell.y+=float(garment)*13.;
    vec2 offset=(textureLod(clothMap,cell/vec2(13.,39.),0.).rg*255.-128.)/640.;
    rest=uv-offset;
  }
  return rest*diameter;
}
vec3 composite(vec3 water,vec2 point,vec2 bend,vec2 fine, float sun){
  for(int i=0;i<6;i++){
    vec4 b=bodies[i];
    vec2 d=point-b.xy;
    if(max(abs(d.x),abs(d.y))>b.z*.86)continue;
    vec2 origin=256.+512.*vec2(i%3,i/3);
    float scale=300./b.z;
    float c=cos(b.w),s=sin(b.w);
    mat2 local=mat2(c,-s,s,c);
    float cloth=step(3.,float(i));
    float unit=min(1.,b.z/95.);
    vec2 chop=fine+noise(point*.067+vec2(t,-t))*.58;
    vec2 slope=(bend*82.+chop*1.8)*unit;
    vec2 xy=local*d;
    // The pool floor receives a broad, offset shadow distorted by surface waves.
    vec2 projection=local*(d-unit*vec2(10.,20.)+slope*2.5);
    float fold=0.;
    if(i>=3){
      xy=fabricUV(xy,i-3,b.z);
      projection=fabricUV(projection,i-3,b.z);
      // Soft traveling folds follow the same local water slope as the tiles.
      float ridge=dot(xy/b.z,i==3?vec2(18.,8.):vec2(9.,21.))+4.*t+chop.x;
      fold=sin(ridge);
      xy+=local*slope*.62+vec2(.5,1.)*unit*fold;
    }
    float floorShade=sampleBody(origin,projection,scale,14.*unit).a;
    water*=1.-vec3(.43,.32,.12)*floorShade;
    float body=sampleBody(origin,xy,scale,6.*unit).a;
    float edge=4.*body*(1.-body);
    vec2 wet=xy+local*slope*(.035+.46*cloth+.5*edge);
    vec4 object=sampleBody(origin,wet,scale,screen.x/resolution.x);
    float contact=sampleBody(origin,wet-local*vec2(1.,2.)*unit,scale,3.8*unit).a;
    water*=1.-vec3(.77,.58,.30)*contact;
    // The submerged lip refracts a little of the object's color back out.
    vec4 reflected=sampleBody(origin,wet*.955+local*slope,scale,1.6*unit);
    water=mix(water,reflected.rgb*tone+water*(1.-reflected.a),.49*edge);
    float line=sampleBody(origin,wet,scale,2.4*unit).a;
    float glint=clamp((line-object.a)*3.,0.,1.);
    water+=tone*vec3(.65,.89,1.)*glint*clamp(.49+chop.x+fine.y,0.,1.);
    vec3 fabric=object.rgb*(1.+fold*.078+(sun-.42)*(.09+.34*cloth));
    float film=clamp(.03+cloth*.14+edge*.22+chop.y*.09,0.,.54);
    vec3 color=mix(fabric,object.a*vec3(.44,.78,1.),film);
    water=water*(1.-object.a)+color*tone;
  }
  return water;
}
${groundCode}

void main(){
  vec2 uv=vec2(gl_FragCoord.x/resolution.x,1.-gl_FragCoord.y/resolution.y);
  if(plunge.z>0.){
    vec2 delta=uv*screen-plunge.xy;
    float r=length(delta)/screen.y;
    float ring=exp(-36.*pow(abs(r-.65*plunge.z),2.));
    uv-=delta/screen*plunge.z*(.29*ring+.08*sin(48.*r-13.*plunge.z));
  }
  vec2 px=uv*screen;
  int here=places.y;
  float seam=0.;
  if(places.x!=places.y){
    // The edge creeps unevenly, like frost or drifting sand.
    vec2 rough=noise(px*.011)*130.+noise(px*.043)*42.+noise(px*.19)*13.;
    float gap=front.z-length(px-front.xy)+rough.x;
    if(gap<0.)here=places.x;
    seam=exp(-gap*gap*.0011);
  }
  layer=float(here);
  if(here>0){
    bool snow=here==1;
    vec3 color=land(uv,px,snow);
    vec2 bump=snow?vec2(0.):.55*noise(px*.02+vec2(t*3.,-t*5.));
    vec2 at=(px-paper.xy+bump)/paper.zw;
    float ink=texture(letters,at,-.55).a*visible;
    // A lit lower lip makes the letters look pressed into the ground.
    float lip=texture(letters,at-vec2(.9,1.)/paper.zw,-.2).a*visible;
    color+=(snow?.10:.20)*(1.-.7*night)*max(0.,lip-ink);
    color=mix(color,mix(snow?vec3(.055,.125,.29):vec3(.235,.075,.035),
                        snow?vec3(.90,.945,1.):vec3(1.,.925,.82),night),ink*.96);
    if(here==1?ready.y:ready.z)color=rest(color,px,snow);
    if(snow)color=flakes(color,px);
    pixel=vec4(color+seam*(snow?.16:.10)*(1.-.6*night),1.);
    return;
  }
  float size=clamp(screen.y,660.,1180.);
  vec2 p=(uv-.5)*screen/size;
  vec2 broad=flow(p*vec2(5.,7.),t);
  vec2 fine=flow(p*vec2(15.,28.)+broad*.45,t*1.25);
  vec2 wake=vec2(0.);
  for(int i=0;i<14;i++){
    vec4 wave=waves[i];
    if(wave.w==0.) break;
    vec2 delta=uv*screen-wave.xy;
    float r=length(delta);
    float crest=r-wave.z*148.;
    if(abs(crest)>55.) continue;
    float pulse=sin(crest*.17)*exp(-crest*crest*.00145-wave.z*1.58);
    wake+=delta/(1.+r)*pulse*wave.w;
  }
  vec2 bend=broad*vec2(.027,.032)+fine*.009+wake*.012;
  vec2 q=p+bend;
  vec2 grid=q*vec2(20.,43.)+vec2(.31,.19);
  vec2 edge=abs(fract(grid)-.5);
  float tile=(1.-smoothstep(.38,.49,edge.x))*(1.-smoothstep(.32,.49,edge.y));
  float shade=texture(noiseMap,(floor(grid)+.5)/256.).r;
  vec2 coord=vec2((uv.x-1.)*screen.x/size,q.y)+vec2(bend.x,0.);
  float phone=1.-smoothstep(.6,1.15,screen.x/screen.y);
  coord.x-=phone*.095;
  float shadow=texture(palm,coord+vec2(1.,.5)).r*smoothstep(-1.,-.88,coord.x);
  vec2 left=vec2(1.06-uv.x*screen.x/size-bend.x, .29-q.y);
  shadow=max(shadow,.72*(1.-phone)*texture(palm,left).r*smoothstep(0.,.15,left.x)*smoothstep(0.,.1,left.y));
  float clear=1.-smoothstep(.29,.47,abs(p.x));
  shadow*=1.-clear*mix(.76,.53,phone);
  float sun=light(p*vec2(7.,10.)+fine*.27,t)+.42*light(p*vec2(19.,27.)+broad*.7,-t*.8);
  float rim=smoothstep(.27,.58,length((uv-.5)*vec2(.77,1.)));
  vec3 water=mix(vec3(.56,.774,1.),vec3(.14,.35,.98),shadow);
  water+=vec3(1.,.68,.2)*(.045*(tile*(.65+.6*shade)-.56)+.048*broad.x+.032*fine.y-.12*rim+.04*clear);
  water+=.14*(wake.x+wake.y);
  water+=vec3(.15,.11,.085)*(sun-.26);
  if(night>0.){
    // Lamps set into the walls light the water from the sides.
    vec2 wide=vec2(.5*screen.x/size,.5);
    float lamps=0.;
    for(int i=0;i<4;i++){
      vec2 at=vec2(i<2?-wide.x-.03:wide.x+.03,(i&1)==0?-.24:.30);
      vec2 d=(p+bend*2.2-at)*vec2(.80,1.15);
      lamps+=exp(-dot(d,d)*7.)+.55*exp(-dot(d,d)*55.);
    }
    // On a narrow screen the lamps sit close to the text, so they burn lower.
    lamps*=mix(.26,1.,smoothstep(.45,1.3,screen.x/screen.y));
    vec3 deep=mix(vec3(.022,.105,.270),vec3(.010,.040,.150),shadow);
    deep+=vec3(.05,.40,.58)*lamps*(.72+.34*tile*(.6+.6*shade))*(1.-.45*shadow);
    deep+=vec3(.10,.30,.40)*(sun-.24)*(.30+1.1*lamps);
    deep+=vec3(.03,.09,.14)*(tile*shade-.3)+.05*(wake.x+wake.y);
    water=mix(water,deep,night);
    tone=mix(vec3(1.),vec3(.46,.56,.80)+vec3(.10,.38,.42)*lamps,night);
  }
  // Give the type the same wave front as the water. Limit displacement
  // where several wakes meet to keep links aligned with their hit areas.
  vec2 drift=(bend-wake*.012)*size*.14;
  vec2 letterWave=5.8*wake/(1.+.62*length(wake));
  // Words bob on a slow swell, while a smaller ripple bends their edges.
  vec2 swell=noise(px/vec2(105.,58.)+vec2(.5,-.34)*t)*vec2(2.2,7.);
  vec2 chop=noise(px/vec2(27.,19.)+vec2(-.7,.9)*t)*vec2(1.5,2.1);
  vec2 pos=px-paper.xy+drift+letterWave;
  // Their shadow falls on the tiles, bent by more water on the way down.
  vec2 below=(pos+swell*1.7+chop*2.-vec2(6.,12.))/paper.zw;
  float shaded=.5*textureLod(letters,below,3.3).a+.5*textureLod(letters,below,4.5).a;
  water*=1.-vec3(.54,.37,.10)*shaded*visible;
  float ink=texture(letters,(pos+swell+chop)/paper.zw,-.55).a;
  water=mix(water,mix(vec3(.018,.118,.32),vec3(.86,.95,1.),night)+sun*.065,ink*visible);
  if(ready.x)water=composite(water,uv*screen,bend,fine,sun);
  pixel=vec4(water+seam*.16*(1.-.6*night),1.);
}`

function shadow() {
  const c = document.createElement('canvas')
  c.width = c.height = 1024
  const g = c.getContext('2d')!
  g.fillRect(0, 0, 1024, 1024)
  // One channel for each place: palm, fir and saguaro.
  g.globalCompositeOperation = 'lighter'
  g.fillStyle = '#f00'
  g.filter = 'blur(20px)'
  g.beginPath()
  g.moveTo(1000, 1110)
  g.quadraticCurveTo(770, 830, 723, 525)
  g.quadraticCurveTo(835, 840, 1100, 1060)
  g.fill()
  for (const [angle, length, width, curve] of [
    [-1.27, 650, 48, -10],
    [-2, 400, 68, -60],
    [-2.67, 450, 43, 42],
    [-3.25, 630, 58, 80],
    [2.65, 540, 62, -55],
    [1.86, 310, 40, -45],
    [-0.63, 480, 58, -38],
    [0.02, 500, 72, 12],
    [0.57, 410, 46, 20],
  ]) {
    g.save()
    g.translate(730, 510)
    g.rotate(angle)
    g.beginPath()
    g.moveTo(-20, 0)
    g.bezierCurveTo(
      length * 0.34,
      -width + curve,
      length * 0.7,
      -width + curve,
      length,
      0,
    )
    g.bezierCurveTo(
      length * 0.7,
      width + curve,
      length * 0.34,
      width + curve,
      -20,
      0,
    )
    g.fill()
    g.restore()
  }
  g.filter = 'blur(3px)'
  g.strokeStyle = '#0f0'
  firShadow(g)
  g.filter = 'blur(6px)'
  g.strokeStyle = '#00f'
  cactusShadow(g)
  return c
}

type Sheet = {
  ink: HTMLCanvasElement
  x: number
  y: number
  width: number
  height: number
}
export function pool(
  canvas: HTMLCanvasElement,
  typeset: () => Sheet,
  atlas: (index: number) => Promise<HTMLCanvasElement>,
  transforms: () => Float32Array,
) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false })
  if (!gl) return
  const compile = (code: string) => {
    const program = gl.createProgram()!
    for (const [kind, source] of [
      [
        gl.VERTEX_SHADER,
        `#version 300 es
 void main(){gl_Position=vec4(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.,0.,1.);}`,
      ],
      [gl.FRAGMENT_SHADER, code],
    ] as const) {
      const shader = gl.createShader(kind)!
      gl.shaderSource(shader, source)
      gl.compileShader(shader)
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        console.error(gl.getShaderInfoLog(shader))
        return
      }
      gl.attachShader(program, shader)
    }
    gl.linkProgram(program)
    if (gl.getProgramParameter(program, gl.LINK_STATUS)) return program
  }
  const program = compile(fragment)
  if (!program) {
    canvas.hidden = true
    return
  }
  const trail = trackField(gl, compile)
  gl.useProgram(program)
  const loc = (name: string) => gl.getUniformLocation(program, name)
  const lens = loc('plunge')
  const bodies = loc('bodies[0]')
  const visible = loc('visible'),
    clock = loc('t'),
    waves = loc('waves[0]'),
    paper = loc('paper'),
    screen = loc('screen')
  for (const [index, name] of ['letters', 'palm', 'noiseMap'].entries()) {
    gl.activeTexture(gl.TEXTURE0 + index)
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture())
    gl.uniform1i(loc(name), index)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    if (index !== 2) {
      for (const param of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
        gl.texParameteri(gl.TEXTURE_2D, param, gl.CLAMP_TO_EDGE)
    }
    if (index === 1)
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        shadow(),
      )
    if (index === 2) {
      const noise = new Uint8Array(256 * 256 * 2)
      for (let i = 0; i < noise.length; i++) noise[i] = Math.random() * 256
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RG8,
        256,
        256,
        0,
        gl.RG,
        gl.UNSIGNED_BYTE,
        noise,
      )
    }
  }
  gl.activeTexture(gl.TEXTURE4)
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture())
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
  gl.texImage2D(
    gl.TEXTURE_2D,
    0,
    gl.RG8,
    gridSize,
    gridSize * 3,
    0,
    gl.RG,
    gl.UNSIGNED_BYTE,
    deformation,
  )
  gl.uniform1i(loc('clothMap'), 4)
  gl.activeTexture(gl.TEXTURE0)
  gl.texParameteri(
    gl.TEXTURE_2D,
    gl.TEXTURE_MIN_FILTER,
    gl.LINEAR_MIPMAP_LINEAR,
  )
  // Every place has a layer of toys, and the two dry ones a layer of relief.
  for (const [unit, name, w, h, layers] of [
    [3, 'atlas', 1536, 1024, 3],
    [5, 'relief', 1024, 1024, 2],
  ] as const) {
    gl.activeTexture(gl.TEXTURE0 + unit)
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, gl.createTexture())
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, unit === 3 ? 6 : 8, gl.RGBA8, w, h, layers)
    gl.texParameteri(
      gl.TEXTURE_2D_ARRAY,
      gl.TEXTURE_MIN_FILTER,
      gl.LINEAR_MIPMAP_LINEAR,
    )
    gl.uniform1i(loc(name), unit)
  }
  gl.uniform1i(loc('tracks'), 6)
  gl.activeTexture(gl.TEXTURE0)
  const ready = [0, 0, 0],
    landed = [0, 0, 0]
  let dusk = sky.night ? 1 : 0
  const change = { from: place.index, to: place.index, x: 0, y: 0, start: 0 }
  let sheet: Sheet,
    frame = 0,
    last = -100,
    time = 0
  const still = matchMedia('(prefers-reduced-motion: reduce)')
  const draw = (now: number) => {
    frame = still.matches ? 0 : requestAnimationFrame(draw)
    if (document.documentElement.classList.contains('below')) return
    if (!still.matches && now - last < 30) return
    const dt = still.matches ? 0.03 : Math.min(50, now - last) / 1000
    if (!still.matches) time += dt * 0.62
    last = now
    if (trail && (change.from || change.to)) {
      const bodies = transforms()
      if (ready[change.to])
        for (let i = 0; i < 6; i++) {
          // A dragged or scrolled object ploughs a furrow.
          const [x, y, size] = bodies.subarray(i * 4)
          const top = y + scrollY,
            old = furrows[i]
          const far = old ? Math.hypot(x - old[0], top - old[1]) : 0
          if (!old || far > 1.5) {
            if (old && far < 400 && size)
              press(old[0], old[1] - scrollY, x, y, size * 0.31, 0.8)
            furrows[i] = [x, top]
          }
        }
      trail.update(dt / (change.to === 1 ? 26 : 13))
      gl.useProgram(program)
      gl.viewport(0, 0, canvas.width, canvas.height)
    }
    // The new place spreads out from the switch.
    const farthest = Math.hypot(innerWidth, innerHeight) + 260
    const part = still.matches ? 1 : Math.min(1, (now - change.start) / 1700)
    if (part === 1) change.from = change.to
    gl.uniform2i(loc('places'), change.from, change.to)
    gl.uniform3f(
      loc('front'),
      change.x,
      change.y,
      part * part * (3 - 2 * part) * farthest - 90,
    )
    gl.uniform1f(loc('scroll'), scrollY)
    // Dusk and dawn take about a second.
    const goal = sky.night ? 1 : 0
    const move = still.matches ? 1 : dt * 1.1
    dusk += Math.max(-move, Math.min(move, goal - dusk))
    gl.uniform1f(loc('night'), dusk * dusk * (3 - 2 * dusk))
    gl.uniform1f(clock, time)
    gl.uniform3fv(lens, plunge)
    gl.uniform1f(visible, document.body.classList.contains('live') ? 1 : 0)
    waveData.fill(0)
    if (!still.matches)
      disturbances.forEach((w, i) => {
        const age = (now - w.start) / 1000
        if (age < 1.45)
          waveData.set([w.x, w.y, Math.max(0, age), w.strength], i * 4)
      })
    gl.uniform4fv(waves, waveData)
    gl.uniform4f(paper, sheet.x, sheet.y - scrollY, sheet.width, sheet.height)
    gl.activeTexture(gl.TEXTURE4)
    gl.texSubImage2D(
      gl.TEXTURE_2D,
      0,
      0,
      0,
      gridSize,
      gridSize * 3,
      gl.RG,
      gl.UNSIGNED_BYTE,
      deformation,
    )
    gl.activeTexture(gl.TEXTURE0)
    gl.uniform4fv(bodies, transforms())
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }
  const request = () => {
    last = -100
    if (!frame) frame = requestAnimationFrame(draw)
  }
  const load = async (index: number) => {
    const [image, tile] = await Promise.all([
      ready[index] ? null : atlas(index),
      index && !landed[index] ? reliefTile(index) : null,
    ])
    if (gl.isContextLost()) return
    gl.useProgram(program)
    if (image && !ready[index]) {
      gl.activeTexture(gl.TEXTURE3)
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)
      gl.texSubImage3D(
        gl.TEXTURE_2D_ARRAY,
        0,
        0,
        0,
        index,
        1536,
        1024,
        1,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        image,
      )
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
      gl.generateMipmap(gl.TEXTURE_2D_ARRAY)
      ready[index] = 1
      gl.uniform3iv(loc('ready'), ready)
      document.body.classList.add('submerged')
    }
    if (tile && !landed[index]) {
      gl.activeTexture(gl.TEXTURE5)
      gl.texSubImage3D(
        gl.TEXTURE_2D_ARRAY,
        0,
        0,
        0,
        index - 1,
        1024,
        1024,
        1,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        tile,
      )
      gl.generateMipmap(gl.TEXTURE_2D_ARRAY)
      landed[index] = 1
      gl.uniform3iv(loc('landed'), landed)
    }
    gl.activeTexture(gl.TEXTURE0)
    request()
  }
  load(place.index).catch(console.error)
  onPlace(async (x, y) => {
    const index = place.index
    await load(index).catch(console.error)
    // Someone may have picked another place while this one loaded.
    if (index !== place.index || index === change.to) return
    Object.assign(change, { from: change.to, to: index, x, y })
    change.start = performance.now()
    // Things that floated here left no furrow behind them.
    if (!change.from) furrows.length = 0
    request()
  })
  onSky(request)
  const furrows: [number, number][] = []
  let mouse: [number, number] | undefined
  addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return
    const target = e.target as Element
    if (
      place.index &&
      mouse &&
      target.closest &&
      !target.closest('.toy,.places,.reply,.depth') &&
      Math.hypot(e.clientX - mouse[0], e.clientY - mouse[1]) < 260
    )
      press(
        mouse[0],
        mouse[1],
        e.clientX,
        e.clientY,
        e.buttons ? 13 : 8,
        target.closest('article,header') ? 0.3 : 0.62,
      )
    mouse = [e.clientX, e.clientY]
  })
  let lastTrail = 0
  addEventListener('pointermove', (e) => {
    if (still.matches) return request()
    if (
      e.pointerType === 'mouse' &&
      !e.buttons &&
      e.timeStamp - lastTrail > 105 &&
      !place.index &&
      (e.target as Element).closest('article,header')
    ) {
      ripple(e.clientX, e.clientY, 0.38)
      lastTrail = e.timeStamp
    }
  })
  let tall = 0,
    wide = 0
  const refresh = () => {
    sheet = typeset()
    const height = Math.max(innerHeight, document.documentElement.scrollHeight)
    if (height !== tall || canvas.width !== wide) {
      tall = height
      wide = canvas.width
      trail?.resize(innerWidth, height)
      gl.useProgram(program)
      gl.uniform2f(loc('sheet'), innerWidth, height)
    }
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      sheet.ink,
    )
    gl.generateMipmap(gl.TEXTURE_2D)
    request()
  }
  const resize = () => {
    const ratio = Math.min(
      devicePixelRatio,
      2,
      Math.sqrt(3600000 / (innerWidth * innerHeight)),
    )
    canvas.width = innerWidth * ratio
    canvas.height = innerHeight * ratio
    gl.useProgram(program)
    gl.viewport(0, 0, canvas.width, canvas.height)
    gl.uniform2f(screen, innerWidth, innerHeight)
    gl.uniform2f(loc('resolution'), canvas.width, canvas.height)
    refresh()
  }
  addEventListener('resize', resize)
  addEventListener('scroll', request)
  document.addEventListener('selectionchange', request)
  addEventListener('pointerdown', (e) => {
    if (!(e.target as Element).closest('.places')) ripple(e.clientX, e.clientY)
  })
  still.onchange = request
  canvas.addEventListener('webglcontextlost', () => {
    cancelAnimationFrame(frame)
    document.body.classList.remove('live', 'submerged')
    canvas.hidden = true
  })
  resize()
  document.body.classList.add('live')
  return refresh
}
