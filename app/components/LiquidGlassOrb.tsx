"use client";

import {
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

import styles from "./LiquidGlassOrb.module.css";

type RendererState = {
  progress: number;
  velocity: number;
  activity: number;
  pointerX: number;
  pointerY: number;
  dragOriginX: number;
  dragOriginY: number;
  dragOffsetX: number;
  dragOffsetY: number;
};

type OrbRenderer = {
  destroy: () => void;
  setReducedMotion: (reduced: boolean) => void;
  setState: (next: Partial<RendererState>) => void;
};

type OrbLayout = {
  restCenterX: number;
  restCenterY: number;
  targetCenterX: number;
  targetCenterY: number;
  range: number;
  size: number;
  viewportWidth: number;
  viewportHeight: number;
};

const VERTEX_SHADER = `#version 300 es
in vec2 a_position;

void main() {
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

const FRAGMENT_SHADER = `#version 300 es
precision highp float;

out vec4 outColor;

uniform vec2 u_resolution;
uniform float u_time;
uniform float u_progress;
uniform float u_velocity;
uniform float u_activity;
uniform vec2 u_pointer;
uniform vec2 u_dragOrigin;
uniform vec2 u_dragOffset;

float hash21(vec2 point) {
  point = fract(point * vec2(123.34, 456.21));
  point += dot(point, point + 45.32);
  return fract(point.x * point.y);
}

float noise2d(vec2 point) {
  vec2 cell = floor(point);
  vec2 local = fract(point);
  local = local * local * (3.0 - 2.0 * local);

  float a = hash21(cell);
  float b = hash21(cell + vec2(1.0, 0.0));
  float c = hash21(cell + vec2(0.0, 1.0));
  float d = hash21(cell + vec2(1.0, 1.0));
  return mix(mix(a, b, local.x), mix(c, d, local.x), local.y);
}

float fbm(vec2 point) {
  float value = 0.0;
  float amplitude = 0.5;
  float total = 0.0;

  for (int octave = 0; octave < 5; octave += 1) {
    value += noise2d(point) * amplitude;
    total += amplitude;
    point = vec2(
      point.x * 0.80 - point.y * 0.60,
      point.x * 0.60 + point.y * 0.80
    ) * 2.03;
    amplitude *= 0.5;
  }

  return value / total;
}

float gaussian(float distanceValue, float width) {
  return exp(-pow(distanceValue / max(width, 0.0001), 2.0));
}

float ellipseLine(vec2 point, vec2 scale, float radius, float width) {
  float ellipseRadius = length(point / scale);
  return gaussian(ellipseRadius - radius, width);
}

// The editor's glass shell uses the signed distance from the limb to decide
// how strongly it bends the image. The circular profile is deliberately
// strongest at the edge and falls to zero toward the center of the lens.
float refractionProfile(float normalizedDepth) {
  float depth = clamp(normalizedDepth, 0.0, 1.0);
  float circular = sqrt(max(1.0 - pow(1.0 - depth, 2.0), 0.0));
  return 1.0 - circular;
}

// Ported from the pasted editor's glsSiriBand shape. The editor's important
// idea is not a circular color fill: it is a coherent wave with neighboring
// spectral bands carrying the energy around a clear glass body.
vec2 siriBand(
  vec2 q,
  float drift,
  float phaseOffset,
  float amplitude,
  float mainY,
  float envelope,
  float softness
) {
  float y = mainY + amplitude * envelope * sin(q.x + drift + phaseOffset);
  float distanceToLine = abs(q.y - y);
  float line = 0.018 / (sqrt(distanceToLine * distanceToLine + softness * softness) + 0.026);
  float bandDistance = max(0.0, max(q.y - max(mainY, y), min(mainY, y) - q.y));
  float band = 0.018 / (bandDistance + 0.075);
  return vec2(line, band);
}

vec4 siriFluid(vec2 point, float time) {
  float scale = 0.88 + u_progress * 0.04;
  vec2 q = point / scale;
  float dragAmount = clamp(length(u_dragOffset), 0.0, 1.0);
  q.x += u_dragOffset.x * (0.18 + dragAmount * 0.62);
  float xNorm = q.x;
  float envelopeBase = cos(1.57079633 * min(abs(0.86 * xNorm), 1.0));
  float envelope = 0.42 + 0.58 * envelopeBase * envelopeBase;

  float low = 0.5 + 0.5 * cos(time * 0.37);
  float mid = 0.5 + 0.5 * sin(time * 0.51 + 1.2);
  float high = 0.5 + 0.5 * cos(time * 0.73 + 2.1);
  float drift = time * 0.34 + 4.68;
  float mainAmplitude = 0.085 + u_progress * 0.016 + low * 0.008;
  float bandAmplitude = mainAmplitude + mid * 0.012 + high * 0.008;

  // The editor's sine supplies the living motion, while the positive envelope
  // locks the screen-space silhouette into the deep U from the reference
  // instead of allowing a later frame to flip into a shallow arch.
  float causticCenterY = clamp(
    u_dragOrigin.y - u_dragOffset.y * 1.08,
    -0.72,
    0.78
  );
  float mainY = causticCenterY - 0.50 * (1.0 - envelope)
    + 0.024 * envelope * sin(q.x * 1.35 + drift);
  float separation = 0.92 + mid * 0.10;
  float softness = 0.033 + (1.0 - u_activity) * 0.010;

  vec2 band0 = siriBand(q, drift, -separation, bandAmplitude, mainY, envelope, softness);
  vec2 band1 = siriBand(q, drift, -separation * 0.34, bandAmplitude, mainY, envelope, softness);
  vec2 band2 = siriBand(q, drift, separation * 0.34, bandAmplitude, mainY, envelope, softness);
  vec2 band3 = siriBand(q, drift, separation, bandAmplitude, mainY, envelope, softness);

  float weight0 = band0.x + band0.y;
  float weight1 = band1.x + band1.y;
  float weight2 = band2.x + band2.y;
  float weight3 = band3.x + band3.y;
  float total = weight0 + weight1 + weight2 + weight3;
  float dominant0 = weight0 * weight0;
  float dominant1 = weight1 * weight1;
  float dominant2 = weight2 * weight2;
  float dominant3 = weight3 * weight3;
  float dominantTotal = dominant0 + dominant1 + dominant2 + dominant3;

  vec3 deepBlue = vec3(0.015, 0.07, 0.98);
  vec3 cyan = vec3(0.0, 0.78, 1.0);
  vec3 royal = vec3(0.10, 0.16, 1.0);
  vec3 ice = vec3(0.88, 0.98, 1.0);
  vec3 spectral = (
    deepBlue * dominant0 + ice * dominant1 + cyan * dominant2 + royal * dominant3
  ) / max(dominantTotal, 0.0001);

  // Keep the editor's spectral palette, but use its strongest coherent ridge
  // as the material instead of filling the whole lens with low-energy color.
  float energy = (1.0 - exp(-total * 0.62)) * envelope;
  float mainDistance = abs(q.y - mainY);
  float whiteCore = exp(-mainDistance * mainDistance / 0.0018) * envelope;
  float ribbonGlow = exp(-mainDistance * mainDistance / 0.018) * envelope;
  float cyanDistance = abs(q.y - (mainY - 0.035));
  float cyanGlow = exp(-cyanDistance * cyanDistance / 0.018) * envelope;
  float coreDistance = abs(q.y - (mainY + 0.115));
  float blueCore = exp(-coreDistance * coreDistance / 0.0038) * envelope;
  vec3 bandColor = mix(deepBlue, cyan, smoothstep(0.025, 0.15, mainDistance));
  vec3 coreTint = mix(bandColor, deepBlue, blueCore * 0.92);
  vec3 sourceTint = mix(coreTint, spectral, 0.025 * smoothstep(0.08, 0.50, energy));
  vec3 color = sourceTint * (ribbonGlow * 0.44 + cyanGlow * 0.34 + blueCore * 0.74);
  float upperCyan = 1.0 - smoothstep(-0.14, 0.04, q.y - mainY);
  float cyanShell = max(cyanGlow - blueCore * 0.38, 0.0) * (0.62 + upperCyan * 0.58);
  color += cyan * cyanShell * 1.12;
  color += deepBlue * blueCore * 1.18;
  color += ice * whiteCore * 0.18;

  // The body stays optically quiet; only the coherent Siri-like ridge carries
  // meaningful opacity. That is what keeps this reading as a glass lens.
  float fluidAlpha = ribbonGlow * 0.72;
  fluidAlpha += cyanGlow * 0.70;
  fluidAlpha += blueCore * 0.72;
  fluidAlpha += whiteCore * 0.12;
  return vec4(color / (vec3(1.0) + color * 0.16), clamp(fluidAlpha, 0.0, 0.98));
}

void main() {
  float minResolution = min(u_resolution.x, u_resolution.y);
  vec2 point = (2.0 * gl_FragCoord.xy - u_resolution) / max(minResolution, 1.0);
  point.y *= -1.0;

  float radius = length(point);
  float edgeFeather = 0.012 + 0.004 * u_activity;
  float sphereMask = 1.0 - smoothstep(0.982 - edgeFeather, 1.018 + edgeFeather, radius);

  if (sphereMask <= 0.0) {
    discard;
  }

  float sphereDepth = sqrt(max(1.0 - min(radius * radius, 1.0), 0.0));
  vec3 normal = normalize(vec3(point, sphereDepth));
  vec2 radialNormal = radius > 0.001 ? point / radius : vec2(0.0);
  float edgeDepth = max(1.0 - radius, 0.0);

  // Match the reference editor's shell-mid width and optical falloff. The
  // offset is intentionally strongest at grazing angles: a glass sphere bends
  // the contents at its limb while the center remains optically calm.
  float refractionWidth = 0.015 + 0.95 * 0.36;
  float refractionT = edgeDepth / max(refractionWidth, 0.001);
  float opticalProfile = pow(refractionProfile(refractionT), 0.68);
  float dragAmount = clamp(length(u_dragOffset), 0.0, 1.0);
  float dragBuild = smoothstep(0.015, 0.28, dragAmount);
  float dragFade = 1.0 - smoothstep(0.70, 0.94, u_progress);
  float movement = clamp(u_activity * dragBuild * dragFade, 0.0, 1.0);
  float motionEnergy = clamp(abs(u_velocity), 0.0, 1.0);
  float refractionAmount = (0.52 + movement * 0.42) * opticalProfile;
  float time = u_time * (0.18 + movement * 0.34 + motionEnergy * 0.08);

  // The band geometry below uses the captured grab point and accumulated drag
  // vector, so its visible center travels opposite the pointer displacement.
  vec2 trailDir = dragAmount > 0.01 ? -normalize(u_dragOffset) : vec2(0.0);
  float trailStrength = dragAmount * movement * opticalProfile;

  vec2 flowPoint = point;
  flowPoint += u_pointer * movement * 0.012;
  flowPoint += vec2(
    sin(time * 0.48 + point.y * 3.0),
    cos(time * 0.34 + point.x * 2.7)
  ) * (0.004 + movement * 0.018);

  float lowFlow = fbm(flowPoint * 1.75 + vec2(time * 0.08, -time * 0.06));
  vec2 warpedPoint = flowPoint + vec2(lowFlow - 0.5, fbm(flowPoint * 1.75 + 7.7) - 0.5)
    * (0.012 + movement * 0.030);
  vec4 liquidSample = siriFluid(warpedPoint, time);

  // Dispersion is not a colored border painted over the wave. It is three
  // nearby optical paths through the same fluid field. Sampling the channels
  // independently keeps the cyan/blue band coherent while allowing pale
  // violet and cool spectral splits to appear where the lens is most curved.
  // When dragging, the split axis biases toward the trail direction so the
  // prismatic separation follows the light path through the moving glass.
  vec2 refractedPoint = warpedPoint - radialNormal * refractionAmount;
  float channelSplit = (0.026 + movement * 0.078) * opticalProfile;
  vec2 splitDir = mix(radialNormal, trailDir, clamp(trailStrength * 0.5, 0.0, 0.6));
  float enhancedSplit = channelSplit * (1.0 + trailStrength * 0.6);
  vec4 redSample = siriFluid(refractedPoint - splitDir * enhancedSplit, time);
  vec4 greenSample = siriFluid(refractedPoint, time);
  vec4 blueSample = siriFluid(refractedPoint + splitDir * enhancedSplit, time);
  vec3 dispersedLiquid = vec3(redSample.r, greenSample.g, blueSample.b);
  float dispersedAlpha = max(redSample.a, max(greenSample.a, blueSample.a));
  float opticalMix = clamp(opticalProfile * 1.32, 0.0, 1.0);
  vec3 liquid = mix(liquidSample.rgb, dispersedLiquid, opticalMix);
  float liquidCoverage = mix(liquidSample.a, dispersedAlpha, opticalMix);
  float causticStrength = movement;
  float liquidAlpha = liquidCoverage * causticStrength * sphereMask;

  // A quiet cyan ellipse sits behind the wave and becomes more legible as the
  // orb reaches its enter position.
  float innerRing = ellipseLine(
    point + vec2(0.0, 0.015),
    vec2(0.96, 0.46),
    0.70,
    0.008 + u_progress * 0.002
  );

  // The glass shell is mostly seen at the limb: an airy Fresnel edge, with
  // cooler light on the right and a soft violet turn on the left.
  float facing = max(normal.z, 0.0);
  float fresnel = pow(1.0 - facing, 2.15);
  float rim = smoothstep(0.72, 1.0, radius);
  vec3 coolRim = vec3(0.48, 0.90, 1.0);
  vec3 violetRim = vec3(0.68, 0.68, 1.0);
  vec3 rimColor = mix(violetRim, coolRim, smoothstep(-0.75, 0.72, point.x));
  rimColor = mix(rimColor, vec3(1.0), smoothstep(0.25, 0.92, point.y) * 0.56);
  vec3 shellColor = vec3(1.0);
  shellColor = mix(shellColor, vec3(0.95), (1.0 - normal.z) * 0.10);
  // Keep the resting orb achromatic. The colored rim is an optical response
  // to contact/drag, not a permanent blue tint baked into the lens.
  shellColor = mix(shellColor, rimColor, rim * movement * (0.22 + fresnel * 0.28));
  shellColor += vec3(0.16, 0.72, 0.96) * innerRing * movement * 0.075;

  // A real dispersive rim is asymmetric: the short blue/cyan path separates
  // on one side of the limb while the violet turn holds on the other. Keep it
  // thin and low-alpha so the page still shows through the body of the orb.
  float spectralEdge = opticalProfile * smoothstep(0.52, 0.98, radius);
  vec3 violetDispersion = vec3(0.54, 0.56, 1.0);
  vec3 cyanDispersion = vec3(0.04, 0.76, 1.0);
  vec3 spectralRim = mix(violetDispersion, cyanDispersion,
    smoothstep(-0.35, 0.68, point.x));
  shellColor = mix(shellColor, spectralRim,
    spectralEdge * movement * (0.055 + movement * 0.12));
  shellColor += spectralRim * spectralEdge * movement * (0.035 + movement * 0.11);
  shellColor += vec3(0.86, 0.96, 1.0) * spectralEdge * movement * 0.08;

  float lowerReflection = exp(-0.5 * dot(
    (point - vec2(0.62, -0.32)) / vec2(0.13, 0.38),
    (point - vec2(0.62, -0.32)) / vec2(0.13, 0.38)
  ));
  shellColor += vec3(0.16, 0.50, 1.0) * lowerReflection * movement * 0.08;

  // Long white studio reflections create the convex, polished top edge from
  // the reference rather than leaving a uniformly lit 2D circle.
  float topGlint = exp(-0.5 * dot(
    (point - vec2(-0.30, 0.68)) / vec2(0.32, 0.105),
    (point - vec2(-0.30, 0.68)) / vec2(0.32, 0.105)
  ));
  float smallGlint = exp(-0.5 * dot(
    (point - vec2(-0.55, 0.76)) / vec2(0.11, 0.045),
    (point - vec2(-0.55, 0.76)) / vec2(0.11, 0.045)
  ));
  float softGlow = exp(-0.5 * dot(
    (point - vec2(-0.18, 0.48)) / vec2(0.48, 0.25),
    (point - vec2(-0.18, 0.48)) / vec2(0.48, 0.25)
  ));
  shellColor += vec3(1.0) * topGlint * 0.42;
  shellColor += vec3(1.0, 0.98, 1.0) * smallGlint * 0.52;
  shellColor += vec3(1.0) * softGlow * 0.05;

  float shellAlpha = sphereMask * (0.18 + sphereDepth * 0.10 + rim * 0.11 + fresnel * 0.035);
  shellAlpha += topGlint * 0.10 + smallGlint * 0.075;
  shellAlpha += spectralEdge * (0.008 + movement * 0.042) * sphereMask;
  float ringAlpha = innerRing * movement * 0.07 * sphereMask;

  // Spectral drag trail: the channel phase offsets create a restrained
  // wavelength split on the side opposite the pointer displacement.
  float trailPulse = 0.85 + 0.15 * sin(u_time * 3.5);
  float trailDot = dot(normalize(point + vec2(0.001)), trailDir);
  float trailEnvelope = trailStrength * sphereMask
    * smoothstep(-0.3, 0.9, trailDot)
    * (0.3 + 0.7 * smoothstep(0.5, 1.0, radius))
    * trailPulse;
  vec3 prismColor = vec3(
    0.55 + 0.45 * cos(trailDot * 5.5),
    0.5 + 0.5 * cos(trailDot * 5.5 + 2.094),
    0.55 + 0.45 * cos(trailDot * 5.5 + 4.189)
  );
  shellColor += prismColor * trailEnvelope * 0.18;
  shellAlpha += trailEnvelope * 0.09;
  float combinedAlpha = clamp(shellAlpha + max(liquidAlpha, ringAlpha) * (1.0 - shellAlpha), 0.0, 0.94);
  vec3 combinedColor = (
    shellColor * shellAlpha
    + liquid * liquidAlpha * (1.0 - shellAlpha)
    + vec3(0.10, 0.78, 0.98) * ringAlpha * (1.0 - shellAlpha)
  ) / max(combinedAlpha, 0.0001);

  outColor = vec4(clamp(combinedColor, vec3(0.0), vec3(1.2)), combinedAlpha);
}
`;

function clamp(value: number, minimum: number, maximum: number) {
  return Math.min(Math.max(value, minimum), maximum);
}

function smoothstep(minimum: number, maximum: number, value: number) {
  const t = clamp((value - minimum) / (maximum - minimum), 0, 1);
  return t * t * (3 - 2 * t);
}

function compileShader(
  gl: WebGL2RenderingContext,
  type: number,
  source: string,
) {
  const shader = gl.createShader(type);
  if (!shader) throw new Error("Unable to create the liquid glass shader.");

  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const message = gl.getShaderInfoLog(shader) ?? "Unknown shader error.";
    gl.deleteShader(shader);
    throw new Error(message);
  }

  return shader;
}

function createOrbRenderer(canvas: HTMLCanvasElement): OrbRenderer | null {
  const gl = canvas.getContext("webgl2", {
    alpha: true,
    antialias: true,
    premultipliedAlpha: false,
  });

  if (!gl) return null;

  let vertex: WebGLShader | null = null;
  let fragment: WebGLShader | null = null;
  let program: WebGLProgram | null = null;
  let buffer: WebGLBuffer | null = null;

  try {
    vertex = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER);
    fragment = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
    program = gl.createProgram();
    if (!program) throw new Error("Unable to create the liquid glass program.");

    gl.attachShader(program, vertex);
    gl.attachShader(program, fragment);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(program) ?? "Unable to link the shader.");
    }

    const position = gl.getAttribLocation(program, "a_position");
    const resolution = gl.getUniformLocation(program, "u_resolution");
    const time = gl.getUniformLocation(program, "u_time");
    const progress = gl.getUniformLocation(program, "u_progress");
    const velocity = gl.getUniformLocation(program, "u_velocity");
    const activity = gl.getUniformLocation(program, "u_activity");
    const pointer = gl.getUniformLocation(program, "u_pointer");
    const dragOrigin = gl.getUniformLocation(program, "u_dragOrigin");
    const dragOffset = gl.getUniformLocation(program, "u_dragOffset");

    if (
      position < 0 ||
      resolution === null ||
      time === null ||
      progress === null ||
      velocity === null ||
      activity === null ||
      pointer === null ||
      dragOrigin === null ||
      dragOffset === null
    ) {
      throw new Error("The liquid glass shader is missing a required uniform.");
    }

    buffer = gl.createBuffer();
    if (!buffer) throw new Error("Unable to create the liquid glass geometry.");

    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 3, -1, -1, 3]),
      gl.STATIC_DRAW,
    );
    gl.useProgram(program);
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
    gl.disable(gl.DEPTH_TEST);
    // This pass writes the whole transparent target in one draw. Blending it
    // into an empty buffer would premultiply the RGB once here and a second
    // time in the browser compositor, creating the dirty grey/black fringe.
    gl.disable(gl.BLEND);

    let state: RendererState = {
      progress: 0,
      velocity: 0,
      activity: 0,
      pointerX: 0,
      pointerY: 0,
      dragOriginX: 0,
      dragOriginY: 0,
      dragOffsetX: 0,
      dragOffsetY: 0,
    };
    let reducedMotion = false;
    let destroyed = false;
    let frame: number | null = null;
    const startedAt = performance.now();

    const render = (now: number) => {
      if (destroyed || !program) return;

      const rect = canvas.getBoundingClientRect();
      const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
      const width = Math.max(1, Math.round(rect.width * pixelRatio));
      const height = Math.max(1, Math.round(rect.height * pixelRatio));

      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }

      gl.viewport(0, 0, width, height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(program);
      gl.uniform2f(resolution, width, height);
      gl.uniform1f(time, reducedMotion ? 0 : (now - startedAt) / 1000);
      gl.uniform1f(progress, state.progress);
      gl.uniform1f(velocity, state.velocity);
      gl.uniform1f(activity, state.activity);
      gl.uniform2f(pointer, state.pointerX, state.pointerY);
      gl.uniform2f(dragOrigin, state.dragOriginX, state.dragOriginY);
      gl.uniform2f(dragOffset, state.dragOffsetX, state.dragOffsetY);

      gl.drawArrays(gl.TRIANGLES, 0, 3);

      frame = requestAnimationFrame(render);
    };

    frame = requestAnimationFrame(render);

    return {
      destroy() {
        if (destroyed) return;
        destroyed = true;
        if (frame !== null) cancelAnimationFrame(frame);
        if (buffer) gl.deleteBuffer(buffer);
        if (program) gl.deleteProgram(program);
        if (vertex) gl.deleteShader(vertex);
        if (fragment) gl.deleteShader(fragment);
      },
      setReducedMotion(reduced) {
        reducedMotion = reduced;
      },
      setState(next) {
        state = {
          ...state,
          ...next,
          progress: clamp(next.progress ?? state.progress, 0, 1),
          velocity: clamp(next.velocity ?? state.velocity, -1, 1),
          activity: clamp(next.activity ?? state.activity, 0, 1),
          pointerX: clamp(next.pointerX ?? state.pointerX, -1, 1),
          pointerY: clamp(next.pointerY ?? state.pointerY, -1, 1),
          dragOriginX: clamp(next.dragOriginX ?? state.dragOriginX, -1, 1),
          dragOriginY: clamp(next.dragOriginY ?? state.dragOriginY, -1, 1),
          dragOffsetX: clamp(next.dragOffsetX ?? state.dragOffsetX, -1, 1),
          dragOffsetY: clamp(next.dragOffsetY ?? state.dragOffsetY, -1, 1),
        };
      },
    };
  } catch (error) {
    if (buffer) gl.deleteBuffer(buffer);
    if (program) gl.deleteProgram(program);
    if (vertex) gl.deleteShader(vertex);
    if (fragment) gl.deleteShader(fragment);
    console.warn("Liquid glass WebGL renderer unavailable.", error);
    return null;
  }
}

export default function LiquidGlassOrb() {
  const rootRef = useRef<HTMLElement>(null);
  const orbRef = useRef<HTMLButtonElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rendererRef = useRef<OrbRenderer | null>(null);
  const layoutRef = useRef<OrbLayout>({
    restCenterX: 0,
    restCenterY: 0,
    targetCenterX: 0,
    targetCenterY: 0,
    range: 1,
    size: 0,
    viewportWidth: 0,
    viewportHeight: 0,
  });
  const centerRef = useRef({ x: 0, y: 0 });
  const progressRef = useRef(0);
  const velocityRef = useRef(0);
  const lastCenterRef = useRef({ x: 0, y: 0 });
  const snapFrameRef = useRef<number | null>(null);
  const reducedMotionRef = useRef(false);
  const anchoredRef = useRef(false);
  const dragRef = useRef({
    pointerId: -1,
    startPointerX: 0,
    startPointerY: 0,
    startCenterX: 0,
    startCenterY: 0,
    travelled: 0,
  });
  const [anchored, setAnchored] = useState(false);

  const commitOrb = useCallback(
    (
      nextCenterX: number,
      nextCenterY: number,
      options: { progress?: number; velocity?: number } = {},
    ) => {
      const root = rootRef.current;
      const orb = orbRef.current;
      if (!root || !orb) return;

      const {
        restCenterX,
        restCenterY,
        range,
        size,
        viewportWidth,
        viewportHeight,
      } = layoutRef.current;
      if (size <= 0) return;

      let nextProgress = clamp(
        options.progress
          ?? Math.hypot(nextCenterX - restCenterX, nextCenterY - restCenterY) / range,
        0,
        1,
      );
      let visualSize = size * (1 - nextProgress * 0.5);
      const visibleMargin = Math.max(34, visualSize * 0.16);
      const centerX = clamp(nextCenterX, visibleMargin, viewportWidth - visibleMargin);
      const centerY = clamp(nextCenterY, visibleMargin, viewportHeight - visibleMargin);

      if (options.progress === undefined) {
        nextProgress = clamp(
          Math.hypot(centerX - restCenterX, centerY - restCenterY) / range,
          0,
          1,
        );
        visualSize = size * (1 - nextProgress * 0.5);
      }

      const distanceDelta = Math.hypot(
        centerX - lastCenterRef.current.x,
        centerY - lastCenterRef.current.y,
      );
      const estimatedVelocity = clamp(distanceDelta / (range * 0.18), 0, 1);
      const velocity = clamp(
        options.velocity ?? velocityRef.current * 0.62 + estimatedVelocity * 0.38,
        0,
        1,
      );
      const dragOffsetX = clamp((centerX - restCenterX) / range, -1, 1);
      const dragOffsetY = clamp((centerY - restCenterY) / range, -1, 1);
      const dragAmount = clamp(Math.hypot(dragOffsetX, dragOffsetY), 0, 1);
      const dragLight = smoothstep(0.015, 0.28, dragAmount)
        * (1 - smoothstep(0.70, 0.94, nextProgress));

      centerRef.current = { x: centerX, y: centerY };
      progressRef.current = nextProgress;
      velocityRef.current = velocity;
      lastCenterRef.current = { x: centerX, y: centerY };
      orb.style.left = `${centerX - visualSize * 0.5}px`;
      orb.style.top = `${centerY - visualSize * 0.5}px`;
      orb.style.setProperty("--orb-size", `${visualSize}px`);
      orb.style.setProperty("--orb-progress", nextProgress.toFixed(4));
      orb.dataset.progress = nextProgress.toFixed(4);
      orb.dataset.dragX = dragOffsetX.toFixed(4);
      orb.dataset.dragY = dragOffsetY.toFixed(4);
      root.style.setProperty("--progress", nextProgress.toFixed(4));
      root.style.setProperty("--velocity", velocity.toFixed(4));
      root.style.setProperty("--drag-light", dragLight.toFixed(4));
      root.style.setProperty("--caustic-x", `${-dragOffsetX * size * 0.34}px`);
      root.style.setProperty("--caustic-y", `${-dragOffsetY * size * 0.34}px`);
      rendererRef.current?.setState({
        progress: nextProgress,
        velocity,
        dragOffsetX,
        dragOffsetY,
      });
    },
    [],
  );

  const cancelSnap = useCallback(() => {
    if (snapFrameRef.current !== null) {
      cancelAnimationFrame(snapFrameRef.current);
      snapFrameRef.current = null;
    }
  }, []);

  const snapTo = useCallback(
    (nextAnchored: boolean) => {
      cancelSnap();
      anchoredRef.current = nextAnchored;
      setAnchored(nextAnchored);

      const orb = orbRef.current;
      if (orb) {
        orb.setAttribute("aria-pressed", String(nextAnchored));
        orb.setAttribute(
          "aria-label",
          nextAnchored
            ? "Liquid glass orb centered. Drag it and release to return it to center."
            : "Drag the liquid glass orb in any direction to enter.",
        );
      }

      const {
        restCenterX,
        restCenterY,
        targetCenterX,
        targetCenterY,
      } = layoutRef.current;
      const destinationX = nextAnchored ? targetCenterX : restCenterX;
      const destinationY = nextAnchored ? targetCenterY : restCenterY;
      const startX = centerRef.current.x;
      const startY = centerRef.current.y;
      const startProgress = progressRef.current;
      const destinationProgress = nextAnchored ? 1 : 0;

      if (reducedMotionRef.current) {
        commitOrb(destinationX, destinationY, {
          progress: destinationProgress,
          velocity: 0,
        });
        rootRef.current?.style.setProperty("--drag-activity", "0");
        rendererRef.current?.setState({
          activity: 0,
          pointerX: 0,
          pointerY: 0,
          dragOriginX: 0,
          dragOriginY: 0,
        });
        return;
      }

      const startedAt = performance.now();
      const duration = nextAnchored ? 820 : 640;
      rootRef.current?.style.setProperty(
        "--drag-activity",
        nextAnchored ? "1" : "0",
      );
      rendererRef.current?.setState({ activity: nextAnchored ? 1 : 0 });

      const animate = (now: number) => {
        const elapsed = clamp((now - startedAt) / duration, 0, 1);
        const progressEased = 1 - Math.pow(1 - elapsed, 4);
        const backStrength = 1.45;
        const shifted = elapsed - 1;
        const positionEased = nextAnchored
          ? 1
            + (backStrength + 1) * shifted * shifted * shifted
            + backStrength * shifted * shifted
          : progressEased;
        const springVelocity = Math.abs(
          Math.sin(elapsed * Math.PI * 2.2) * (1 - elapsed) * 0.58,
        );

        commitOrb(
          startX + (destinationX - startX) * positionEased,
          startY + (destinationY - startY) * positionEased,
          {
            progress:
              startProgress
              + (destinationProgress - startProgress) * progressEased,
            velocity: springVelocity,
          },
        );

        if (elapsed < 1) {
          snapFrameRef.current = requestAnimationFrame(animate);
        } else {
          snapFrameRef.current = null;
          commitOrb(destinationX, destinationY, {
            progress: destinationProgress,
            velocity: 0,
          });
          rootRef.current?.style.setProperty("--drag-activity", "0");
          rendererRef.current?.setState({
            activity: 0,
            pointerX: 0,
            pointerY: 0,
            dragOriginX: 0,
            dragOriginY: 0,
          });
        }
      };

      snapFrameRef.current = requestAnimationFrame(animate);
    },
    [cancelSnap, commitOrb],
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    const orb = orbRef.current;
    if (!canvas || !orb) return;

    const renderer = createOrbRenderer(canvas);
    rendererRef.current = renderer;
    canvas.dataset.ready = renderer ? "true" : "fallback";
    orb.setAttribute("data-renderer", renderer ? "webgl" : "fallback");

    return () => {
      renderer?.destroy();
      rendererRef.current = null;
      orb.setAttribute("data-renderer", "fallback");
    };
  }, []);

  useEffect(() => {
    const root = rootRef.current;
    const orb = orbRef.current;
    if (!root || !orb) return;

    const motionPreference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const updateMotionPreference = () => {
      reducedMotionRef.current = motionPreference.matches;
      rendererRef.current?.setReducedMotion(motionPreference.matches);
    };

    const updateLayout = () => {
      const viewportWidth = window.innerWidth;
      const viewportHeight = window.innerHeight;
      const size = Math.min(Math.max(viewportWidth * 0.90, 380), 640);
      const tallViewport = viewportHeight > viewportWidth * 1.35;
      const visibleFraction = tallViewport ? 0.76 : 0.43;
      const restY = Math.max(
        viewportHeight - size * visibleFraction,
        viewportHeight * (tallViewport ? 0.60 : 0.56),
      );
      const restCenterX = viewportWidth * 0.5;
      const restCenterY = restY + size * 0.5;
      const targetCenterX = viewportWidth * 0.5;
      const targetCenterY = viewportHeight * 0.5;
      const range = Math.max(
        Math.hypot(
          restCenterX - targetCenterX,
          restCenterY - targetCenterY,
        ),
        1,
      );

      layoutRef.current = {
        restCenterX,
        restCenterY,
        targetCenterX,
        targetCenterY,
        range,
        size,
        viewportWidth,
        viewportHeight,
      };
      commitOrb(
        anchoredRef.current ? targetCenterX : restCenterX,
        anchoredRef.current ? targetCenterY : restCenterY,
        { progress: anchoredRef.current ? 1 : 0, velocity: 0 },
      );
    };

    updateMotionPreference();
    updateLayout();
    motionPreference.addEventListener("change", updateMotionPreference);
    window.addEventListener("resize", updateLayout);

    return () => {
      cancelSnap();
      motionPreference.removeEventListener("change", updateMotionPreference);
      window.removeEventListener("resize", updateLayout);
    };
  }, [cancelSnap, commitOrb]);

  const updatePointer = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const pointer = {
      x: clamp(((event.clientX - rect.left) / rect.width) * 2 - 1, -1, 1),
      y: clamp(((event.clientY - rect.top) / rect.height) * 2 - 1, -1, 1),
    };
    rendererRef.current?.setState({
      pointerX: pointer.x,
      pointerY: pointer.y,
    });
    return pointer;
  };

  const handlePointerDown = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0) return;

    cancelSnap();
    const dragOrigin = updatePointer(event);
    rootRef.current?.style.setProperty("--drag-activity", "1");
    rendererRef.current?.setState({
      activity: 1,
      dragOriginX: dragOrigin.x,
      dragOriginY: dragOrigin.y,
    });
    event.currentTarget.dataset.dragOriginX = dragOrigin.x.toFixed(4);
    event.currentTarget.dataset.dragOriginY = dragOrigin.y.toFixed(4);
    event.currentTarget.setPointerCapture(event.pointerId);
    event.currentTarget.dataset.dragging = "true";
    dragRef.current = {
      pointerId: event.pointerId,
      startPointerX: event.clientX,
      startPointerY: event.clientY,
      startCenterX: centerRef.current.x,
      startCenterY: centerRef.current.y,
      travelled: 0,
    };
    lastCenterRef.current = { ...centerRef.current };
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (dragRef.current.pointerId !== event.pointerId) return;

    const deltaX = event.clientX - dragRef.current.startPointerX;
    const deltaY = event.clientY - dragRef.current.startPointerY;
    dragRef.current.travelled = Math.max(
      dragRef.current.travelled,
      Math.hypot(deltaX, deltaY),
    );
    commitOrb(
      dragRef.current.startCenterX + deltaX,
      dragRef.current.startCenterY + deltaY,
    );
    updatePointer(event);
  };

  const finishDrag = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (dragRef.current.pointerId !== event.pointerId) return;

    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }

    const wasTap = dragRef.current.travelled < 10;

    dragRef.current.pointerId = -1;
    delete event.currentTarget.dataset.dragging;

    if (wasTap && !anchoredRef.current) {
      rootRef.current?.style.setProperty("--drag-activity", "0");
      rendererRef.current?.setState({
        activity: 0,
        pointerX: 0,
        pointerY: 0,
        dragOriginX: 0,
        dragOriginY: 0,
      });
      return;
    }

    snapTo(true);
  };

  const handlePointerCancel = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (dragRef.current.pointerId !== event.pointerId) return;

    dragRef.current.pointerId = -1;
    delete event.currentTarget.dataset.dragging;
    rootRef.current?.style.setProperty("--drag-activity", "0");
    rendererRef.current?.setState({
      activity: 0,
      pointerX: 0,
      pointerY: 0,
      dragOriginX: 0,
      dragOriginY: 0,
    });
    snapTo(anchoredRef.current);
  };

  return (
    <main
      ref={rootRef}
      className={styles.scene}
      data-state={anchored ? "entered" : "resting"}
    >
      <div className={styles.atmosphere} aria-hidden="true" />

      <header className={styles.headline}>
        <p className={styles.eyebrow}>GOVI / 01</p>
        <h1>
          <span>A new era of</span>
          <span>software is here.</span>
        </h1>
      </header>

      <button
        ref={orbRef}
        className={styles.orbButton}
        type="button"
        aria-label="Drag the liquid glass orb in any direction to enter."
        aria-pressed={anchored}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishDrag}
        onPointerCancel={handlePointerCancel}
        onPointerLeave={() => {
          if (dragRef.current.pointerId === -1) {
            rendererRef.current?.setState({ pointerX: 0, pointerY: 0 });
          }
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            snapTo(!anchoredRef.current);
          }
        }}
      >
        <span className={styles.fallbackOrb} aria-hidden="true" />
        <span className={styles.refractiveSurface} aria-hidden="true" />
        <canvas
          ref={canvasRef}
          className={styles.canvas}
          aria-hidden="true"
        />
        <span className={styles.specular} aria-hidden="true" />
        <span className={styles.orbHint} aria-hidden="true">
          Drag to enter
        </span>
      </button>

      <p className={styles.srOnly} aria-live="polite">
        {anchored ? "The orb is centered." : "Drag the orb to enter."}
      </p>
    </main>
  );
}
