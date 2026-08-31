// The spectral functions mirror Saqoosha/Spectral-Glass's Cauchy + Abbe,
// Wyman CIE 1931, XYZ-to-sRGB, and per-wavelength Fresnel pipeline. The scene
// is intentionally narrowed to one analytic sphere so the portfolio can use
// the technique without pulling in the upstream demo, controls, photos, HDRIs,
// persistence, or multi-shape renderer.

export const WEBGPU_SHADER = /* wgsl */ `
struct Frame {
  resolution: vec2<f32>,
  time: f32,
  progress: f32,
  velocity: f32,
  activity: f32,
  opposite: f32,
  applySrgbOetf: f32,
};

@group(0) @binding(0) var<uniform> frame: Frame;

struct VertexOut {
  @builtin(position) position: vec4<f32>,
};

@vertex
fn vertexMain(@builtin(vertex_index) index: u32) -> VertexOut {
  let positions = array<vec2<f32>, 3>(
    vec2<f32>(-1.0, -1.0),
    vec2<f32>( 3.0, -1.0),
    vec2<f32>(-1.0,  3.0),
  );
  var out: VertexOut;
  out.position = vec4<f32>(positions[index], 0.0, 1.0);
  return out;
}

fn hash21(p: vec2<f32>) -> f32 {
  var p3 = fract(vec3<f32>(p.xyx) * 0.1031);
  p3 = p3 + vec3<f32>(dot(p3, p3.yzx + vec3<f32>(33.33)));
  return fract((p3.x + p3.y) * p3.z);
}

fn gaussian(value: f32, width: f32) -> f32 {
  let t = value / max(width, 0.0001);
  return exp(-0.5 * t * t);
}

fn gLobe(lambda: f32, mu: f32, s1: f32, s2: f32) -> f32 {
  let sigma = select(s2, s1, lambda < mu);
  let t = (lambda - mu) / sigma;
  return exp(-0.5 * t * t);
}

fn cieXyz(lambda: f32) -> vec3<f32> {
  let x = 0.362 * gLobe(lambda, 442.0, 16.0, 26.7)
    + 1.056 * gLobe(lambda, 599.8, 37.9, 31.0)
    - 0.065 * gLobe(lambda, 501.1, 20.4, 26.2);
  let y = 0.821 * gLobe(lambda, 568.8, 46.9, 40.5)
    + 0.286 * gLobe(lambda, 530.9, 16.3, 31.1);
  let z = 1.217 * gLobe(lambda, 437.0, 11.8, 36.0)
    + 0.681 * gLobe(lambda, 459.0, 26.0, 13.8);
  return vec3<f32>(x, y, z);
}

fn xyzToSrgb(color: vec3<f32>) -> vec3<f32> {
  let matrix = mat3x3<f32>(
     3.2404542, -0.9692660,  0.0556434,
    -1.5371385,  1.8760108, -0.2040259,
    -0.4985314,  0.0415560,  1.0572252,
  );
  return matrix * color;
}

fn cauchyIor(lambda: f32, nD: f32, vD: f32) -> f32 {
  return max(nD + (nD - 1.0) / vD * (523655.0 / (lambda * lambda) - 1.5168), 1.0);
}

fn schlickFresnel(cosTheta: f32, ior: f32) -> f32 {
  let f0 = pow((ior - 1.0) / (ior + 1.0), 2.0);
  let k = 1.0 - clamp(cosTheta, 0.0, 1.0);
  return f0 + (1.0 - f0) * k * k * k * k * k;
}

fn environment(uv: vec2<f32>, opposite: f32, activity: f32) -> vec3<f32> {
  let centred = uv - vec2<f32>(0.5);
  let vignette = clamp(dot(centred, centred) * 0.16, 0.0, 0.08);
  var color = vec3<f32>(0.965, 0.978, 0.985) - vec3<f32>(vignette);

  let coolCenter = vec2<f32>(0.48, 0.69 + opposite * 0.12);
  let coolDelta = (uv - coolCenter) / vec2<f32>(0.34, 0.15);
  let cool = exp(-dot(coolDelta, coolDelta) * 1.7) * (0.2 + activity * 0.8);
  color = mix(color, vec3<f32>(0.20, 0.63, 1.0), cool * 0.54);

  let violetCenter = vec2<f32>(0.76, 0.64 + opposite * 0.08);
  let violetDelta = (uv - violetCenter) / vec2<f32>(0.25, 0.22);
  let violet = exp(-dot(violetDelta, violetDelta) * 2.1) * activity;
  color = mix(color, vec3<f32>(0.52, 0.28, 1.0), violet * 0.22);

  let warmCenter = vec2<f32>(0.27, 0.20);
  let warmDelta = (uv - warmCenter) / vec2<f32>(0.24, 0.18);
  let warm = exp(-dot(warmDelta, warmDelta) * 2.0);
  color += vec3<f32>(0.045, 0.032, 0.018) * warm;

  let softBands = sin((uv.x * 1.1 + uv.y * 0.7) * 18.0 + frame.time * 0.12) * 0.5 + 0.5;
  color += vec3<f32>(0.008, 0.013, 0.017) * softBands * activity;
  return color;
}

fn reflectionColor(direction: vec3<f32>, p: vec2<f32>, activity: f32) -> vec3<f32> {
  let upward = smoothstep(-0.9, 0.8, direction.y);
  let side = smoothstep(0.2, 0.95, abs(direction.x));
  var color = mix(vec3<f32>(0.74, 0.90, 0.98), vec3<f32>(0.99), upward);
  color = mix(color, vec3<f32>(0.10, 0.50, 1.0), side * (0.18 + activity * 0.34));
  let violet = smoothstep(0.22, 0.95, p.x) * smoothstep(-0.2, 0.75, -p.y);
  return mix(color, vec3<f32>(0.42, 0.20, 1.0), violet * activity * 0.22);
}

fn linearToSrgb(color: vec3<f32>) -> vec3<f32> {
  let low = color * 12.92;
  let high = 1.055 * pow(max(color, vec3<f32>(0.0)), vec3<f32>(1.0 / 2.4)) - vec3<f32>(0.055);
  return select(high, low, color <= vec3<f32>(0.0031308));
}

@fragment
fn fragmentMain(@builtin(position) fragCoord: vec4<f32>) -> @location(0) vec4<f32> {
  let uv = fragCoord.xy / frame.resolution;
  var p = vec2<f32>(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0);
  let speed = min(abs(frame.velocity), 1.0);
  p.x = p.x * (1.0 + speed * 0.012);
  p.y = p.y + sin(p.x * 4.8 + frame.time * 0.32) * frame.activity * 0.006;

  let radius2 = dot(p, p);
  if (radius2 > 1.03) {
    discard;
  }

  let radius = sqrt(max(radius2, 0.0));
  let z = sqrt(max(1.0 - min(radius2, 1.0), 0.0));
  let normal = normalize(vec3<f32>(p, z));
  let edgeLight = pow(1.0 - z, 1.25);
  let nD = 1.42;
  let vD = mix(30.0, 7.5, frame.activity);
  let sampleJitter = (hash21(floor(fragCoord.xy)) - 0.5) * 0.28;

  var film = vec3<f32>(0.0);
  var filmWeight = 0.0;
  const samples = 12;

  // The reference is an open caustic smile, not a second circular lens.
  // A parabola keeps the centre low while allowing the shoulders to climb.
  let curveY = -0.69 - frame.opposite * 0.13 + p.x * p.x * 0.56;
  let curveDistance = p.y - curveY;
  let sideGate = 1.0 - smoothstep(0.80, 1.02, abs(p.x));
  let lowerGate = 1.0 - smoothstep(0.08, 0.42, p.y);

  for (var index: i32 = 0; index < samples; index = index + 1) {
    let wavelengthT = (f32(index) + 0.5 + sampleJitter) / f32(samples);
    let lambda = mix(390.0, 700.0, wavelengthT);
    let ior = cauchyIor(lambda, nD, vD);
    let wavelengthRgb = max(xyzToSrgb(cieXyz(lambda)), vec3<f32>(0.0));
    let dispersion = (ior - nD) * 2.8;
    let band = gaussian(
      curveDistance - dispersion,
      0.062 + frame.activity * 0.012,
    ) * sideGate * lowerGate;
    film = film + wavelengthRgb * band;
    filmWeight = filmWeight + band;
  }

  let filmRaw = film / max(filmWeight, 0.0001);
  let blueBias = mix(
    vec3<f32>(0.16, 0.28, 1.0),
    vec3<f32>(0.02, 0.92, 1.0),
    smoothstep(-0.62, 0.42, p.x),
  );
  let violetEdge = smoothstep(0.52, 0.91, abs(p.x));
  let filmColor = mix(
    mix(filmRaw, blueBias, 0.86),
    vec3<f32>(0.49, 0.18, 1.0),
    violetEdge * 0.22,
  );

  let edgeWidth = max(fwidth(radius) * 1.5, 0.0025);
  let mask = 1.0 - smoothstep(1.0 - edgeWidth, 1.0 + edgeWidth, radius);
  let core = gaussian(curveDistance, 0.064 + frame.activity * 0.012) * sideGate * lowerGate;
  let cyanBloom = gaussian(curveDistance - 0.035, 0.13) * sideGate * lowerGate;
  let violetBloom = gaussian(curveDistance + 0.085, 0.16) * sideGate * lowerGate;
  let motionStrength = mix(0.50, 1.0, frame.activity);
  let filmAlpha = clamp(
    (core * 0.72 + cyanBloom * 0.22 + violetBloom * 0.16) * motionStrength,
    0.0,
    0.88,
  );

  // A glass sphere is readable through changing surface depth: a cool light
  // lobe floats inside the upper half while a very thin open reflection arc
  // hints at the far side of the shell. Neither is a filled inner disc.
  let lightDirection = normalize(vec3<f32>(-0.42, 0.58, 0.70));
  let facingLight = max(dot(normal, lightDirection), 0.0);
  let lightLobe = pow(facingLight, 2.35);
  let innerGlowPoint = (p - vec2<f32>(-0.04, 0.30)) / vec2<f32>(0.66, 0.35);
  let innerGlow = exp(-dot(innerGlowPoint, innerGlowPoint) * 1.35) * (0.56 + z * 0.44);
  let reflectionArcY = 0.15 + p.x * p.x * 0.18;
  let reflectionArc = gaussian(p.y - reflectionArcY, 0.014)
    * sideGate
    * smoothstep(-0.02, 0.24, p.y);
  let interiorAlpha = innerGlow * (0.022 + frame.activity * 0.024) + lightLobe * 0.030;
  let reflectionArcAlpha = reflectionArc * (0.014 + frame.activity * 0.018);

  let rim = gaussian(radius - 0.986, 0.011);
  let softShell = gaussian(radius - 0.945, 0.045);
  let topWeight = smoothstep(-0.42, 0.88, p.y);
  let topGlintPoint = (p - vec2<f32>(-0.22, 0.73)) / vec2<f32>(0.44, 0.12);
  let topGlint = exp(-dot(topGlintPoint, topGlintPoint) * 1.8);
  let shellAlpha = rim * (0.10 + topWeight * 0.13 + edgeLight * 0.08)
    + softShell * (0.012 + topWeight * 0.026)
    + topGlint * 0.09;
  let bodyAlpha = 0.008 + smoothstep(-1.0, 0.74, p.y) * 0.006;
  let haloAlpha = cyanBloom * frame.activity * 0.07;
  let alpha = mask * clamp(
    bodyAlpha
      + interiorAlpha
      + reflectionArcAlpha
      + shellAlpha
      + filmAlpha
      + haloAlpha,
    0.0,
    0.92,
  );

  let shellColor = mix(
    vec3<f32>(0.72, 0.91, 1.0),
    vec3<f32>(1.0, 0.985, 0.98),
    topWeight,
  );
  let bodyColor = mix(
    vec3<f32>(0.94, 0.985, 1.0),
    vec3<f32>(0.28, 0.78, 1.0),
    innerGlow * 0.72,
  );
  let reflectionColor = mix(
    vec3<f32>(0.22, 0.88, 1.0),
    vec3<f32>(1.0, 0.99, 0.98),
    topWeight,
  );
  let haloColor = vec3<f32>(0.10, 0.74, 1.0);
  var color = (
    bodyColor * bodyAlpha
    + bodyColor * interiorAlpha
    + reflectionColor * reflectionArcAlpha
    + shellColor * shellAlpha
    + filmColor * filmAlpha
    + haloColor * haloAlpha
  ) / max(alpha, 0.0001);
  color = clamp(color, vec3<f32>(0.0), vec3<f32>(1.25));
  if (frame.applySrgbOetf > 0.5) {
    color = linearToSrgb(color);
  }

  return vec4<f32>(color * alpha, alpha);
}
`;

export const WEBGL_VERTEX_SHADER = `#version 300 es
in vec2 a_position;

void main() {
  gl_Position = vec4(a_position, 0.0, 1.0);
}`;

export const WEBGL_FRAGMENT_SHADER = `#version 300 es
precision highp float;

out vec4 outColor;

uniform vec4 u_frame0;
uniform vec4 u_frame1;

#define resolution u_frame0.xy
#define time u_frame0.z
#define progress u_frame0.w
#define velocity u_frame1.x
#define activity u_frame1.y
#define opposite u_frame1.z

float hash21(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += vec3(dot(p3, p3.yzx + 33.33));
  return fract((p3.x + p3.y) * p3.z);
}

float gaussian(float value, float width) {
  float t = value / max(width, 0.0001);
  return exp(-0.5 * t * t);
}

float gLobe(float lambda, float mu, float s1, float s2) {
  float sigma = lambda < mu ? s1 : s2;
  float t = (lambda - mu) / sigma;
  return exp(-0.5 * t * t);
}

vec3 cieXyz(float lambda) {
  float x = 0.362 * gLobe(lambda, 442.0, 16.0, 26.7)
    + 1.056 * gLobe(lambda, 599.8, 37.9, 31.0)
    - 0.065 * gLobe(lambda, 501.1, 20.4, 26.2);
  float y = 0.821 * gLobe(lambda, 568.8, 46.9, 40.5)
    + 0.286 * gLobe(lambda, 530.9, 16.3, 31.1);
  float z = 1.217 * gLobe(lambda, 437.0, 11.8, 36.0)
    + 0.681 * gLobe(lambda, 459.0, 26.0, 13.8);
  return vec3(x, y, z);
}

vec3 xyzToSrgb(vec3 color) {
  return mat3(
     3.2404542, -0.9692660,  0.0556434,
    -1.5371385,  1.8760108, -0.2040259,
    -0.4985314,  0.0415560,  1.0572252
  ) * color;
}

float cauchyIor(float lambda, float nD, float vD) {
  return max(nD + (nD - 1.0) / vD * (523655.0 / (lambda * lambda) - 1.5168), 1.0);
}

float schlickFresnel(float cosTheta, float ior) {
  float f0 = pow((ior - 1.0) / (ior + 1.0), 2.0);
  float k = 1.0 - clamp(cosTheta, 0.0, 1.0);
  return f0 + (1.0 - f0) * k * k * k * k * k;
}

vec3 environment(vec2 uv, float oppositeValue, float activityValue) {
  vec2 centred = uv - 0.5;
  float vignette = clamp(dot(centred, centred) * 0.16, 0.0, 0.08);
  vec3 color = vec3(0.965, 0.978, 0.985) - vec3(vignette);

  vec2 coolCenter = vec2(0.48, 0.69 + oppositeValue * 0.12);
  vec2 coolDelta = (uv - coolCenter) / vec2(0.34, 0.15);
  float cool = exp(-dot(coolDelta, coolDelta) * 1.7) * (0.2 + activityValue * 0.8);
  color = mix(color, vec3(0.20, 0.63, 1.0), cool * 0.54);

  vec2 violetCenter = vec2(0.76, 0.64 + oppositeValue * 0.08);
  vec2 violetDelta = (uv - violetCenter) / vec2(0.25, 0.22);
  float violet = exp(-dot(violetDelta, violetDelta) * 2.1) * activityValue;
  color = mix(color, vec3(0.52, 0.28, 1.0), violet * 0.22);

  vec2 warmDelta = (uv - vec2(0.27, 0.20)) / vec2(0.24, 0.18);
  float warm = exp(-dot(warmDelta, warmDelta) * 2.0);
  color += vec3(0.045, 0.032, 0.018) * warm;

  float softBands = sin((uv.x * 1.1 + uv.y * 0.7) * 18.0 + time * 0.12) * 0.5 + 0.5;
  color += vec3(0.008, 0.013, 0.017) * softBands * activityValue;
  return color;
}

vec3 reflectionColor(vec3 direction, vec2 p, float activityValue) {
  float upward = smoothstep(-0.9, 0.8, direction.y);
  float side = smoothstep(0.2, 0.95, abs(direction.x));
  vec3 color = mix(vec3(0.74, 0.90, 0.98), vec3(0.99), upward);
  color = mix(color, vec3(0.10, 0.50, 1.0), side * (0.18 + activityValue * 0.34));
  float violet = smoothstep(0.22, 0.95, p.x) * smoothstep(-0.2, 0.75, -p.y);
  return mix(color, vec3(0.42, 0.20, 1.0), violet * activityValue * 0.22);
}

vec3 linearToSrgb(vec3 color) {
  vec3 low = color * 12.92;
  vec3 high = 1.055 * pow(max(color, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055;
  return mix(high, low, lessThanEqual(color, vec3(0.0031308)));
}

void main() {
  vec2 uv = vec2(
    gl_FragCoord.x / resolution.x,
    1.0 - gl_FragCoord.y / resolution.y
  );
  vec2 p = vec2(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0);
  float speed = min(abs(velocity), 1.0);
  p.x *= 1.0 + speed * 0.012;
  p.y += sin(p.x * 4.8 + time * 0.32) * activity * 0.006;

  float radius2 = dot(p, p);
  if (radius2 > 1.03) discard;

  float radius = sqrt(max(radius2, 0.0));
  float z = sqrt(max(1.0 - min(radius2, 1.0), 0.0));
  vec3 normal = normalize(vec3(p, z));
  float edgeLight = pow(1.0 - z, 1.25);
  float nD = 1.42;
  float vD = mix(30.0, 7.5, activity);
  float sampleJitter = (hash21(floor(gl_FragCoord.xy)) - 0.5) * 0.28;

  vec3 film = vec3(0.0);
  float filmWeight = 0.0;
  const int samples = 12;

  float curveY = -0.69 - opposite * 0.13 + p.x * p.x * 0.56;
  float curveDistance = p.y - curveY;
  float sideGate = 1.0 - smoothstep(0.80, 1.02, abs(p.x));
  float lowerGate = 1.0 - smoothstep(0.08, 0.42, p.y);

  for (int index = 0; index < samples; index += 1) {
    float wavelengthT = (float(index) + 0.5 + sampleJitter) / float(samples);
    float lambda = mix(390.0, 700.0, wavelengthT);
    float ior = cauchyIor(lambda, nD, vD);
    vec3 wavelengthRgb = max(xyzToSrgb(cieXyz(lambda)), vec3(0.0));
    float dispersion = (ior - nD) * 2.8;
    float band = gaussian(curveDistance - dispersion, 0.062 + activity * 0.012) * sideGate * lowerGate;
    film += wavelengthRgb * band;
    filmWeight += band;
  }

  vec3 filmRaw = film / max(filmWeight, 0.0001);
  vec3 blueBias = mix(vec3(0.16, 0.28, 1.0), vec3(0.02, 0.92, 1.0), smoothstep(-0.62, 0.42, p.x));
  float violetEdge = smoothstep(0.52, 0.91, abs(p.x));
  vec3 filmColor = mix(mix(filmRaw, blueBias, 0.86), vec3(0.49, 0.18, 1.0), violetEdge * 0.22);

  float edgeWidth = max(fwidth(radius) * 1.5, 0.0025);
  float mask = 1.0 - smoothstep(1.0 - edgeWidth, 1.0 + edgeWidth, radius);
  float core = gaussian(curveDistance, 0.064 + activity * 0.012) * sideGate * lowerGate;
  float cyanBloom = gaussian(curveDistance - 0.035, 0.13) * sideGate * lowerGate;
  float violetBloom = gaussian(curveDistance + 0.085, 0.16) * sideGate * lowerGate;
  float motionStrength = mix(0.50, 1.0, activity);
  float filmAlpha = clamp((core * 0.72 + cyanBloom * 0.22 + violetBloom * 0.16) * motionStrength, 0.0, 0.88);

  vec3 lightDirection = normalize(vec3(-0.42, 0.58, 0.70));
  float facingLight = max(dot(normal, lightDirection), 0.0);
  float lightLobe = pow(facingLight, 2.35);
  vec2 innerGlowPoint = (p - vec2(-0.04, 0.30)) / vec2(0.66, 0.35);
  float innerGlow = exp(-dot(innerGlowPoint, innerGlowPoint) * 1.35) * (0.56 + z * 0.44);
  float reflectionArcY = 0.15 + p.x * p.x * 0.18;
  float reflectionArc = gaussian(p.y - reflectionArcY, 0.014)
    * sideGate
    * smoothstep(-0.02, 0.24, p.y);
  float interiorAlpha = innerGlow * (0.022 + activity * 0.024) + lightLobe * 0.030;
  float reflectionArcAlpha = reflectionArc * (0.014 + activity * 0.018);

  float rim = gaussian(radius - 0.986, 0.011);
  float softShell = gaussian(radius - 0.945, 0.045);
  float topWeight = smoothstep(-0.42, 0.88, p.y);
  vec2 topGlintPoint = (p - vec2(-0.22, 0.73)) / vec2(0.44, 0.12);
  float topGlint = exp(-dot(topGlintPoint, topGlintPoint) * 1.8);
  float shellAlpha = rim * (0.10 + topWeight * 0.13 + edgeLight * 0.08)
    + softShell * (0.012 + topWeight * 0.026)
    + topGlint * 0.09;
  float bodyAlpha = 0.008 + smoothstep(-1.0, 0.74, p.y) * 0.006;
  float haloAlpha = cyanBloom * activity * 0.07;
  float alpha = mask * clamp(
    bodyAlpha
      + interiorAlpha
      + reflectionArcAlpha
      + shellAlpha
      + filmAlpha
      + haloAlpha,
    0.0,
    0.92
  );

  vec3 shellColor = mix(vec3(0.72, 0.91, 1.0), vec3(1.0, 0.985, 0.98), topWeight);
  vec3 bodyColor = mix(vec3(0.94, 0.985, 1.0), vec3(0.28, 0.78, 1.0), innerGlow * 0.72);
  vec3 arcColor = mix(vec3(0.22, 0.88, 1.0), vec3(1.0, 0.99, 0.98), topWeight);
  vec3 haloColor = vec3(0.10, 0.74, 1.0);
  vec3 color = (
    bodyColor * bodyAlpha
    + bodyColor * interiorAlpha
    + arcColor * reflectionArcAlpha
    + shellColor * shellAlpha
    + filmColor * filmAlpha
    + haloColor * haloAlpha
  ) / max(alpha, 0.0001);
  color = linearToSrgb(clamp(color, vec3(0.0), vec3(1.25)));
  outColor = vec4(color * alpha, alpha);
}`;
