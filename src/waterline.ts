import * as T from 'three'

// A periodic field of water slopes. Each band travels in a different direction
// and the longer swells move faster than the small capillary ripples.
export function waveField() {
  const size = 256
  const data = new Uint8Array(size * size * 4)
  let seed = 226
  const random = () =>
    (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
  const modes = Array.from({ length: 36 }, () => {
    const angle = random() * 2 * Math.PI,
      k = 4 + random() * 9
    const x = Math.round(Math.cos(angle) * k),
      y = Math.round(Math.sin(angle) * k)
    return { x, y, k: Math.hypot(x, y), phase: random() * Math.PI * 2 }
  })
  const encode = (v: number) => Math.min(255, Math.max(0, 128 + v * 17))
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      let u = 0,
        v = 0,
        h = 0
      for (const m of modes) {
        const a = ((x * m.x + y * m.y) * Math.PI * 2) / size + m.phase
        const s = Math.cos(a) / m.k
        u += s * m.x
        v += s * m.y
        h += (Math.sin(a) * 6) / m.k
      }
      const i = (y * size + x) * 4
      data[i] = encode(u)
      data[i + 1] = encode(v)
      data[i + 2] = encode(h)
      data[i + 3] = random() * 256
    }
  const map = new T.DataTexture(data, size, size)
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.magFilter = T.LinearFilter
  map.minFilter = T.LinearMipmapLinearFilter
  map.generateMipmaps = true
  map.needsUpdate = true
  return map
}

// The canopy sits above the water, so its parallax follows the refracted ray.
function canopy() {
  const c = document.createElement('canvas')
  c.width = c.height = 1536
  const g = c.getContext('2d')!
  g.translate(768, 768)
  for (const [x, y, scale] of [
    [-435, -72, 1],
    [347, 254, 0.77],
    [417, -288, 0.9],
    [-236, 428, 0.7],
  ]) {
    g.save()
    g.translate(x, y)
    g.scale(scale, scale)
    for (let i = 0; i < 16; i++) {
      g.rotate(2.4)
      const length = 112 + 92 * Math.sin(1.3 * i) ** 2
      const bend = 30 * Math.sin(i * 9)
      g.fillStyle = i % 2 ? '#173c4b' : '#2b5251'
      g.strokeStyle = '#192f3d'
      g.lineWidth = 3
      g.beginPath()
      g.moveTo(0, 0)
      g.quadraticCurveTo(length * 0.5, 0, length, bend)
      g.stroke()
      for (let j = 0; j < 45; j++) {
        const f = j / 45
        for (const side of [-1, 1]) {
          const w =
            (26 + 8 * Math.sin(j * 12.4 + i)) *
            Math.sin(f * Math.PI) ** 0.6 *
            side
          const u = f * length,
            v = bend * f * f
          g.beginPath()
          g.moveTo(u, v)
          g.quadraticCurveTo(u + 12, v + w * 0.7, u + 32, v + w + 6 * f)
          g.quadraticCurveTo(u + 14, v + w * 0.53, u + 6, v)
          g.fill()
        }
      }
    }
    g.restore()
  }
  return new T.CanvasTexture(c)
}

export function waterline(
  clock: { value: number },
  night: { value: number },
  tiles: T.Texture,
  waves: T.Texture,
) {
  const material = new T.ShaderMaterial({
    uniforms: {
      clock,
      night,
      waves: { value: waves },
      palms: { value: canopy() },
      tiles: { value: tiles },
    },
    side: T.DoubleSide,
    vertexShader: `
      uniform sampler2D waves;
      uniform float clock;
      varying vec3 world;
      void main(){
        world=(modelMatrix*vec4(position,1.)).xyz;
        vec2 p=world.xz;
        float swell=texture2D(waves,p*.19+clock*vec2(.146,.074)).b-.5;
        swell+=.42*(texture2D(waves,p*.37+clock*vec2(-.132,.16)).b-.5);
        world.y+=.068*swell;
        gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
      }`,
    fragmentShader: `
      uniform float clock,night;
      uniform sampler2D waves,palms,tiles;
      varying vec3 world;
      vec2 slope(vec2 p){return texture2D(waves,p).rg-.5;}
      float noise(vec2 p){
        vec2 f=fract(p);
        return texture2D(waves,(floor(p)+f*f*(3.-2.*f)+.5)/256.).a;
      }
      vec3 daylight(vec3 ray){
        vec2 sky=ray.xz/max(.12,ray.y);
        vec2 p=sky*3.1+clock*.013;
        mat2 spin=mat2(.8,-.6,.6,.8);
        p+=.43*vec2(noise(p*1.9),noise(spin*p*2.3));
        float cloud=noise(spin*p)*.5+noise(p*2.4)*.27+noise(spin*p*5.7)*.15+noise(p*12.)*.08;
        vec3 blue=mix(vec3(.8,.92,1.),vec3(.25,.61,.98),smoothstep(.0,.98,ray.y));
        blue=mix(blue,vec3(.95,.99,1.),smoothstep(.44,.77,cloud)*.86);
        vec4 leaf=texture2D(palms,.5+(world.xz+sky*5.4)/32.,-1.);
        blue=mix(blue,leaf.rgb,leaf.a*.93);
        vec3 sun=normalize(vec3(-.5,1.,.333));
        float d=length(ray-sun);
        blue+=vec3(1.,.95,.83)*(.18/(1.+d*d*12.)+.48*exp(-d*d*60.)+2.8*exp(-d*d*1700.));
        return blue;
      }
      // Intersect the reflected ray with the tiled pool instead of painting
      // bright lines on the underside of the water.
      vec3 mirrorPool(vec3 ray){
        vec3 limit=vec3(6.,0.,6.)*sign(ray);
        vec3 dist=abs(limit-world)/max(abs(ray),vec3(.00001));
        float wall=min(dist.x,dist.z);
        float lengthToHit=min(wall,ray.y<0.?dist.y:100.);
        vec3 hit=world+ray*lengthToHit;
        vec2 uv=lengthToHit<wall?hit.xz:vec2(dist.x<dist.z?hit.z:hit.x,hit.y);
        vec3 tint=texture2D(tiles,uv/2.4,-1.).rgb;
        float shimmer=texture2D(waves,uv*.31+clock*.034).b;
        vec3 pool=vec3(.035,.18,.43)+tint*vec3(.23,.46,.57)*(.5+shimmer);
        // The lane ends, wall lamps and patches of sunlight break up grazing reflections.
        float stripe=abs(mod(hit.x+1.5,3.)-1.5);
        float lanes=(1.-smoothstep(.07,.14,stripe))*(1.-smoothstep(5.2,5.28,abs(hit.z)));
        if(lengthToHit==wall){
          lanes=dist.z<dist.x?(1.-smoothstep(.07,.14,stripe))*(1.-smoothstep(3.4,3.47,hit.y)):0.;
          float lamp=length(vec2(abs(mod(hit.z+1.8,3.6)-1.8),hit.y-1.45));
          if(dist.x<dist.z)pool+=vec3(.7,.8,.95)*exp(-28.*lamp*lamp);
        }
        pool*=1.-.48*lanes;
        pool*=.87+.33*texture2D(waves,uv*.12-clock*.014).b;
        return mix(pool,vec3(.27,.53,.91),smoothstep(1.,9.,lengthToHit)*.57);
      }
      void main(){
        vec3 eye=world-cameraPosition;
        vec3 view=normalize(eye);
        vec2 p=world.xz;
        vec2 a=slope(p*.19+clock*vec2(.146,.074));
        vec2 b=slope(p*.37+clock*vec2(-.132,.16));
        vec2 q=p+.059*a+.023*b;
        vec2 tilt=.46*a+.32*b+.21*slope(q*.86+clock*vec2(.29,-.185))
                  +.114*slope(q*1.97-clock*vec2(.42,.28))
                  +.061*slope(q*4.35+clock*vec2(-.18,.63));
        vec3 n=normalize(vec3(tilt.x,-1.,tilt.y));
        float mu=clamp(-dot(n,view),0.,1.);
        // Water to air: Snell's window closes at the critical angle.
        float k=1.-1.333*1.333*(1.-mu*mu);
        float ct=sqrt(max(k,0.));
        vec3 ray=1.333*view+(1.333*mu-ct)*n;
        float rs=(1.333*mu-ct)/max(.001,1.333*mu+ct);
        float rp=(mu-1.333*ct)/max(.001,mu+1.333*ct);
        float transmission=(1.-.5*(rs*rs+rp*rp))*smoothstep(0.,clamp(fwidth(k),.025,.13),k);
        vec3 reflection=mirrorPool(reflect(view,n));
        vec3 sky=daylight(ray);
        vec3 color=mix(reflection,sky,transmission);
        float halo=max(0.,dot(view,normalize(vec3(-.356,1.,.237))));
        color+=vec3(.36,.57,.65)*pow(halo,32.)*.42;
        color=mix(color,vec3(.41,.66,1.),1.-exp(-.048*length(eye)));
        color=mix(color,vec3(.012,.04,.12)+color*.14,night);
        gl_FragColor=vec4(color,1.);
      }`,
  })
  const water = new T.Mesh(new T.PlaneGeometry(12.2, 12.2, 160, 160), material)
  water.rotation.x = Math.PI / 2
  water.position.y = 3.9
  return water
}
