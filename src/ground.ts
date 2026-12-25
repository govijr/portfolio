// Snow and sand: fixed relief from public/art, plus tracks pressed into it.
export const groundCode = `
uniform mediump sampler2DArray relief;
uniform sampler2D tracks;
uniform vec2 sheet;
uniform float scroll;
uniform bvec3 landed;

// A campfire burns just off the page, beyond the lower left corner.
vec2 fire(){return vec2(-.03*screen.x,screen.y*.93);}
vec3 firelight(vec2 px){
  float flicker=.84+.10*sin(t*15.)+.07*sin(t*26.+1.7)+.05*sin(t*41.);
  float d=length(px-fire())/clamp(screen.y,660.,1180.);
  return vec3(1.,.42,.12)*flicker*1.25*exp(-d*d*2.6)*night;
}

float grain(vec2 p){return texelFetch(noiseMap,ivec2(floor(p))&255,0).r;}

// Fir branches or a saguaro stand just outside the page.
float overhead(vec2 uv,vec2 nudge,bool snow){
  float size=clamp(screen.y,660.,1180.);
  float phone=1.-smoothstep(.6,1.15,screen.x/screen.y);
  vec2 sway=snow?.004*vec2(sin(t*1.3),cos(t*1.7)):vec2(0.);
  vec2 right=vec2((uv.x-1.)*screen.x/size+1.,uv.y)+nudge+sway;
  right.x-=phone*(snow?.08:.02);
  vec2 left=vec2(.98-uv.x*screen.x/size,1.16-uv.y)-nudge-sway;
  if(!snow)left=vec2(uv.x*screen.x/size+.44,uv.y-.33)+nudge;
  vec4 a=texture(palm,right)*smoothstep(0.,.05,right.x);
  vec4 b=texture(palm,left)*step(0.,left.y)*(1.-phone);
  return snow?max(a.g,.85*b.g):max(a.b,.9*b.b);
}

vec3 land(vec2 uv,vec2 px,bool snow){
  vec2 w=px+vec2(0.,scroll);
  float size=clamp(screen.y,660.,1180.);
  float c=snow?.92:.94,s=snow?.38:-.33;
  mat2 turn=mat2(c,-s,s,c);
  float zoom=snow?.00072:.00082;
  vec3 r=texture(relief,vec3(turn*w*zoom,snow?0.:1.)).rgb;
  if(!(snow?landed.y:landed.z))r=vec3(.5,.5,1.);
  vec2 slope=(r.rg-.498)*turn;
  float clear=1.-smoothstep(.36,.58,abs((uv.x-.5)*screen.x/size));
  slope*=snow?1.4-.5*clear:1.4-.98*clear;
  float hollow=mix(r.b,1.,snow?.3+.4*clear:.4+.52*clear);

  vec2 at=w/sheet,e=1.3/sheet;
  float h=texture(tracks,at).r;
  vec2 press=vec2(texture(tracks,at+vec2(e.x,0.)).r-texture(tracks,at-vec2(e.x,0.)).r,
                  texture(tracks,at+vec2(0.,e.y)).r-texture(tracks,at-vec2(0.,e.y)).r);
  // Loose grains crumble along the wall of a track.
  float loose=smoothstep(.02,.4,length(press));
  // Whatever was pressed flat loses its ripples.
  float trodden=smoothstep(.04,.3,abs(h));
  slope*=1.-.85*trodden;
  slope+=press*(snow?1.6:1.9)*(1.+.7*(grain(w*.8)-.5));
  float g=grain(w*1.9),g2=grain(w*.9+71.);
  slope+=(vec2(g,g2)-.5)*(snow?.09:.17)*(1.+1.6*loose);

  vec3 n=normalize(vec3(-slope*2.1,1.));
  vec3 sunDir=normalize(vec3(-.62,-.52,snow?.70:.62));
  float lit=max(0.,dot(n,sunDir));
  float shade=overhead(uv,slope*.012,snow);
  // The far wall of a deep track blocks the low sun.
  float wall=texture(tracks,at+vec2(-6.,-5.)/sheet).r-h;
  float open=hollow*(1.-.6*smoothstep(.15,.9,wall));
  float sun=lit*open*(1.-shade*(snow?.86:.80));
  vec3 color;
  if(snow){
    // Light scatters inside snow, so its shadows stay bright and blue.
    vec3 ambient=mix(vec3(.60,.725,.955),vec3(.70,.80,.98),.5+.5*n.y)*(1.+h*vec3(.30,.20,.05));
    ambient*=1.-(slope.x+slope.y)*.13;
    color=ambient*.80+vec3(.69,.565,.40)*(1.+min(0.,h)*vec3(.22,.12,0.))*pow(sun,1.15);
    if(night>0.){
      vec3 dim=ambient*vec3(.115,.150,.270)+vec3(.225,.300,.440)*pow(sun,1.25);
      // Northern lights move slowly over the snow.
      float band=noise(vec2(w.x*.0016+t*.05,w.y*.0007-t*.035)).x+.5*noise(vec2(w.x*.0042-t*.07,w.y*.0012)).y;
      vec3 aurora=mix(vec3(.05,.42,.30),vec3(.26,.14,.46),smoothstep(-.3,.35,noise(w*.0013+7.).y));
      dim+=aurora*.6*smoothstep(-.02,.42,band)*(.35+lit)*(1.-.55*clear);
      color=mix(color,dim,night);
    }
    color+=vec3(.02,.0,.03)*smoothstep(.2,.6,shade)*(1.-shade);
    vec2 cell=floor(w*.62);
    float seed=grain(cell+vec2(17.,91.))*grain(cell.yx+vec2(133.,7.));
    float flash=smoothstep(.93,.99,seed)*pow(.5+.5*sin(t*2.6+seed*900.+cell.x),6.);
    color+=flash*(.10+.5*sun);
    color-=.018*(g-.5);
  }else{
    vec3 body=mix(vec3(.955,.665,.42),vec3(.99,.765,.53),.5+.5*sin(w.x*.0031+w.y*.0042));
    body*=.93+.14*g;
    // A few dark and pale mineral grains.
    body*=1.-.30*step(.965,g2);body+=.10*step(.972,g);
    color=body*(vec3(.52,.445,.50)*(.9-.2*(slope.x+slope.y)*.5+.2*h)+vec3(1.06,.95,.80)*sun);
    color+=.035*clear;
    if(night>0.){
      vec3 dim=body*(vec3(.105,.120,.235)*(1.-.1*(slope.x+slope.y)+.2*h)+vec3(.215,.265,.450)*sun);
      vec2 aim=normalize(fire()-px);
      float glow=max(0.,dot(n,normalize(vec3(aim,.42))));
      dim+=body*firelight(px)*(.25+1.05*glow);
      color=mix(color,dim,night);
    }
    // Thin sheets of sand blow across the ripples.
    vec2 q=turn*w*vec2(.0021,.011)*vec2(1.,1.)-vec2(-t*2.6,t*.35);
    float veil=noise(q).x+.5*noise(q*2.3-vec2(-t*1.7,0.)).x;
    color+=mix(vec3(.12,.075,.035),vec3(.025,.03,.05),night)*smoothstep(.12,.62,veil)*(1.-.5*shade);
  }
  return color;
}

vec3 rest(vec3 color,vec2 px,bool snow){
  vec3 tone=mix(vec3(1.),snow?vec3(.40,.48,.70):vec3(.36,.41,.62),night);
  if(!snow)tone+=firelight(px)*.9;
  for(int i=0;i<6;i++){
    vec4 b=bodies[i];
    b.z*=fit[int(layer)*6+i];
    vec2 d=px-b.xy;
    if(max(abs(d.x),abs(d.y))>b.z*1.1)continue;
    vec2 origin=256.+512.*vec2(i%3,i/3);
    float scale=300./b.z;
    float c=cos(b.w),s=sin(b.w);
    mat2 local=mat2(c,-s,s,c);
    float unit=min(1.,b.z/95.);
    vec2 xy=local*d;
    vec2 away=local*vec2(.77,.64)*unit;
    float cover=0.;
    for(int k=1;k<=4;k++){
      float f=float(k);
      cover=max(cover,sampleBody(origin,xy-away*f*5.,scale,(1.+f*1.7)*unit).a*(1.-.12*f));
    }
    vec3 dusk=snow?vec3(.47,.35,.14):vec3(.50,.52,.42);
    color*=1.-dusk*cover;
    float touch=sampleBody(origin,xy-away*1.5,scale,5.*unit).a;
    color*=1.-(snow?vec3(.30,.22,.10):vec3(.36,.38,.33))*touch;
    vec4 object=sampleBody(origin,xy,scale,screen.x/resolution.x);
    // Grains bank against the lower edge.
    float inner=sampleBody(origin,xy+away*2.,scale,4.*unit).a;
    float bank=smoothstep(.62,.30,inner+.35*(grain(px*.9-b.xy)-.5));
    object*=1.-.8*bank;
    object.rgb*=tone;
    color=color*(1.-object.a)+object.rgb;
  }
  return color;
}

vec3 flakes(vec3 color,vec2 px){
  for(int i=0;i<3;i++){
    float f=float(i),size=mix(74.,170.,f/2.);
    vec2 q=px;
    q.y-=t*(46.+38.*f);
    q.x+=t*(9.+7.*f)+(7.+5.*f)*sin(t*1.1+q.y*.011+f*2.);
    vec2 cell=floor(q/size);
    vec2 seed=texelFetch(noiseMap,ivec2(cell+f*37.)&255,0).rg;
    vec2 d=q-(cell+.2+.6*seed)*size;
    float r=(1.3+f*1.1)*(.7+.6*seed.y);
    color=mix(color,vec3(1.),(1.-smoothstep(r*.45,r*1.35,length(d)))*(.92-.2*f)*(1.-.35*night)*step(.25,seed.x));
  }
  return color;
}`

const count = 24
const trackCode = `#version 300 es
precision highp float;
uniform sampler2D past;
uniform vec2 sheet;
uniform float settle;
uniform vec4 strokes[${count}];
uniform vec2 shapes[${count}];
out vec4 next;
void main(){
  vec2 uv=gl_FragCoord.xy/vec2(textureSize(past,0));
  vec2 p=uv*sheet;
  float h=texture(past,uv).r;
  vec2 e=1./vec2(textureSize(past,0));
  float near=.25*(texture(past,uv+vec2(e.x,0.)).r+texture(past,uv-vec2(e.x,0.)).r
                 +texture(past,uv+vec2(0.,e.y)).r+texture(past,uv-vec2(0.,e.y)).r);
  h=mix(h,near,min(.4,settle*6.))*exp(-settle);
  for(int i=0;i<${count};i++){
    float r=shapes[i].x;
    if(r==0.)break;
    vec2 a=strokes[i].xy,d=strokes[i].zw-a,q=p-a;
    float span=dot(d,d),k=dot(q,d)/max(span,.001);
    float x=length(q-d*clamp(k,0.,1.))/r;
    if(x>1.9)continue;
    float bowl=-shapes[i].y*(1.-smoothstep(.35,1.,x));
    float rim=shapes[i].y*.42*exp(-12.*pow(x-1.22,2.));
    // A pushed-up edge never falls back into a groove that is already there.
    rim*=smoothstep(-.03,-.003,h);
    // Strokes join end to end, so only their sides get an edge.
    if(span>1.)rim*=1.-smoothstep(.1,.95,max(-k,k-1.)*sqrt(span)/r);
    h=x<1.?min(h,bowl):max(h,rim);
  }
  next=vec4(h,0.,0.,1.);
}`

type Stroke = [number, number, number, number, number, number]
let strokes: Stroke[] = []
// Coordinates belong to the page, so tracks scroll away with the letter.
export function press(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  radius: number,
  depth: number,
) {
  strokes.push([x0, y0 + scrollY, x1, y1 + scrollY, radius, depth])
}

export function trackField(
  gl: WebGL2RenderingContext,
  compile: (code: string) => WebGLProgram | undefined,
) {
  if (
    !gl.getExtension('EXT_color_buffer_float') &&
    !gl.getExtension('EXT_color_buffer_half_float')
  )
    return
  const program = compile(trackCode)
  if (!program) return
  const loc = (name: string) => gl.getUniformLocation(program, name)
  const lines = loc('strokes[0]'),
    shapes = loc('shapes[0]'),
    settle = loc('settle'),
    sheet = loc('sheet')
  gl.useProgram(program)
  gl.uniform1i(loc('past'), 6)
  const buffers = [0, 1].map(() => ({
    map: gl.createTexture(),
    target: gl.createFramebuffer(),
  }))
  const lineData = new Float32Array(count * 4),
    shapeData = new Float32Array(count * 2)
  let now = 0,
    w = 0,
    h = 0
  return {
    resize(width: number, height: number) {
      const scale = Math.min(1, 2048 / Math.max(width, height))
      w = Math.ceil(width * scale)
      h = Math.ceil(height * scale)
      strokes = []
      gl.activeTexture(gl.TEXTURE6)
      for (const { map, target } of buffers) {
        gl.bindTexture(gl.TEXTURE_2D, map)
        for (const [key, value] of [
          [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
          [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
          [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
          [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
        ])
          gl.texParameteri(gl.TEXTURE_2D, key, value)
        gl.texImage2D(
          gl.TEXTURE_2D,
          0,
          gl.RGBA16F,
          w,
          h,
          0,
          gl.RGBA,
          gl.HALF_FLOAT,
          null,
        )
        gl.bindFramebuffer(gl.FRAMEBUFFER, target)
        gl.framebufferTexture2D(
          gl.FRAMEBUFFER,
          gl.COLOR_ATTACHMENT0,
          gl.TEXTURE_2D,
          map,
          0,
        )
        gl.clearColor(0, 0, 0, 1)
        gl.clear(gl.COLOR_BUFFER_BIT)
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null)
      gl.activeTexture(gl.TEXTURE0)
      gl.useProgram(program)
      gl.uniform2f(sheet, width, height)
    },
    // Leaves its own program bound. The caller restores the page's.
    update(rate: number) {
      const batch = strokes.splice(0, count)
      shapeData.fill(0)
      batch.forEach((s, i) => {
        lineData.set(s.slice(0, 4), i * 4)
        shapeData.set(s.slice(4), i * 2)
      })
      if (strokes.length > 120) strokes.length = 120
      gl.useProgram(program)
      gl.uniform4fv(lines, lineData)
      gl.uniform2fv(shapes, shapeData)
      gl.uniform1f(settle, rate)
      gl.activeTexture(gl.TEXTURE6)
      gl.bindTexture(gl.TEXTURE_2D, buffers[now].map)
      now = 1 - now
      gl.bindFramebuffer(gl.FRAMEBUFFER, buffers[now].target)
      gl.viewport(0, 0, w, h)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      gl.bindFramebuffer(gl.FRAMEBUFFER, null)
      gl.bindTexture(gl.TEXTURE_2D, buffers[now].map)
      gl.activeTexture(gl.TEXTURE0)
    },
  }
}

// The three stacked grey tiles become one RGB tile: x slope, y slope, shadow.
export async function reliefTile(index: number) {
  const image = new Image()
  image.src = index === 1 ? '/art/drifts.webp' : '/art/dunes.webp'
  await image.decode()
  const n = 1024
  const canvas = document.createElement('canvas')
  canvas.width = n
  canvas.height = n * 3
  const g = canvas.getContext('2d', { willReadFrequently: true })!
  g.drawImage(image, 0, 0)
  const from = g.getImageData(0, 0, n, n * 3).data
  const to = new Uint8Array(n * n * 4)
  for (let i = 0; i < n * n; i++)
    for (let k = 0; k < 3; k++) to[i * 4 + k] = from[(k * n * n + i) * 4]
  return to
}

export function firShadow(g: CanvasRenderingContext2D) {
  // Each bough is a stem with side twigs, and every twig carries needles.
  const twig = (length: number, needles: number) => {
    g.lineWidth = 4
    g.beginPath()
    g.moveTo(0, 0)
    g.quadraticCurveTo(length * 0.5, length * 0.05, length, 0)
    for (let i = 0; i < needles; i++) {
      const f = i / needles
      const reach = (30 + 8 * Math.sin(i * 7.3)) * (1 - 0.55 * f * f)
      for (const side of [-1, 1]) {
        g.moveTo(length * f, 0)
        g.lineTo(length * f + reach * 0.72, side * reach * 0.74)
      }
    }
    g.stroke()
  }
  const bough = (
    x: number,
    y: number,
    angle: number,
    length: number,
    scale = 1,
  ) => {
    g.save()
    g.translate(x, y)
    g.rotate(angle)
    g.scale(scale, scale)
    twig(length, length / 15)
    for (let i = 1; i < 7; i++)
      for (const side of [-1, 1]) {
        const f = i / 7 + (side > 0 ? 0.04 : 0)
        g.save()
        g.translate(length * f, 0)
        g.rotate(side * (0.82 - 0.2 * f))
        const reach = length * 0.47 * (1.05 - f)
        twig(reach, reach / 13)
        g.restore()
      }
    g.restore()
  }
  g.lineCap = 'round'
  bough(1080, 40, 2.72, 560)
  bough(1090, 400, 3.0, 430)
  bough(1090, 760, 3.02, 540)
}

export function cactusShadow(g: CanvasRenderingContext2D) {
  // Low sun stretches a saguaro across the sand, away from the light.
  const limb = (width: number, ...p: number[]) => {
    g.lineWidth = width
    g.beginPath()
    g.moveTo(p[0], p[1])
    for (let i = 2; i < p.length; i += 4)
      g.quadraticCurveTo(p[i], p[i + 1], p[i + 2], p[i + 3])
    g.stroke()
  }
  g.lineCap = 'round'
  g.lineJoin = 'round'
  g.save()
  g.translate(330, -60)
  g.rotate(-0.72)
  limb(70, 0, -80, 5, 300, 0, 640)
  limb(42, 0, 250, 118, 262, 122, 340, 124, 420, 120, 500)
  limb(40, 0, 340, -108, 340, -114, 410, -118, 480, -114, 570)
  g.restore()
}
