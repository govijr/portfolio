import * as T from 'three'

// Project equal-energy samples of sunlight through the same waves seen from
// below. Overlapping rays concentrate light, while diverging rays leave shade.
export function sunlight(waves: T.Texture, clock: { value: number }) {
  const mobile = matchMedia('(pointer:coarse)').matches
  const size = mobile ? 640 : 1152
  const count = mobile ? 512 : 960
  const target = new T.WebGLRenderTarget(size, size, {
    depthBuffer: false,
    generateMipmaps: true,
    minFilter: T.LinearMipmapLinearFilter,
  })
  const material = new T.ShaderMaterial({
    uniforms: { waves: { value: waves }, clock },
    depthTest: false,
    depthWrite: false,
    transparent: true,
    blending: T.AdditiveBlending,
    vertexShader: `
      uniform sampler2D waves;
      uniform float clock;
      const int samples=${count};
      void main(){
        vec2 grid=vec2(gl_VertexID%samples,gl_VertexID/samples);
        vec2 center=((grid+.5)/float(samples)-.5)*13.;
        vec3 incident=normalize(vec3(.5,-1.,-.333));
        vec3 flatRay=refract(incident,vec3(0.,1.,0.),1./1.333);
        vec2 p=center+flatRay.xz*(3.9/flatRay.y);
        // Filter out capillary ripples smaller than the footprint of the sun.
        vec3 a=textureLod(waves,p*.19+clock*vec2(.146,.074),.65).rgb-.5;
        vec3 b=textureLod(waves,p*.37+clock*vec2(-.132,.16),1.6).rgb-.5;
        vec2 q=p+.059*a.xy+.023*b.xy;
        vec2 fine=textureLod(waves,q*.86+clock*vec2(.29,-.185),3.).rg-.5;
        vec2 tilt=.46*a.xy+.20*b.xy+.026*fine;
        vec3 n=normalize(vec3(-tilt.x,1.,-tilt.y));
        vec3 ray=refract(incident,n,1./1.333);
        vec2 hit=p-ray.xz*(3.9+.068*(a.z+.42*b.z))/ray.y;
        gl_Position=vec4(hit/6.5,0.,1.);
        gl_PointSize=3.8;
      }`,
    fragmentShader: `
      void main(){
        vec2 r=gl_PointCoord*2.-1.;
        float kernel=max(0.,1.-dot(r,r));
        gl_FragColor=vec4(vec3(.053*kernel*kernel),1.);
      }`,
  })
  const geometry = new T.BufferGeometry()
  geometry.setDrawRange(0, count * count)
  const rays = new T.Points(geometry, material)
  rays.frustumCulled = false
  const camera = new T.Camera()
  let last = -1
  return {
    map: target.texture,
    update(renderer: T.WebGLRenderer) {
      if (clock.value === last) return
      last = clock.value
      const shadows = renderer.shadowMap.needsUpdate
      renderer.setRenderTarget(target)
      renderer.render(rays, camera)
      renderer.setRenderTarget(null)
      renderer.shadowMap.needsUpdate = shadows
    },
  }
}
