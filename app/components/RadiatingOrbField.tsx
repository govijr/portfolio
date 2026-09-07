"use client";

import type { CSSProperties, RefObject } from "react";
import { useCallback, useEffect, useRef } from "react";

import { ORB_ART_IMAGES } from "./OrbGallery";
import styles from "./RadiatingOrbField.module.css";

type RadiatingOrbFieldProps = {
  active: boolean;
  anchorRef: RefObject<HTMLButtonElement | null>;
  sceneCanvasRef: RefObject<HTMLCanvasElement | null>;
  sceneCaptureRef: RefObject<HTMLCanvasElement | null>;
  onFirstEmission?: () => void;
};

type BubbleTone =
  | "ember"
  | "electric"
  | "ink"
  | "magenta"
  | "molten"
  | "prism"
  | "violet";

type BubbleConfig = {
  source: number;
  x: number;
  y: number;
  size: number;
  depth: number;
  tone: BubbleTone;
  zoom: number;
  focusX: number;
  focusY: number;
  driftX: number;
  driftY: number;
  duration: number;
  delay: number;
  rotate?: number;
};

type ParticleState = {
  x: number;
  y: number;
  radius: number;
  lane: number;
  speed: number;
  phase: number;
  age: number;
  cycles: number;
  recycleDepth: number;
};

type FieldGeometry = {
  width: number;
  height: number;
  anchorX: number;
  anchorY: number;
  anchorRadius: number;
  stageLeft: number;
  stageWidth: number;
};

type BubbleRenderer = {
  clear: () => void;
  destroy: () => void;
  render: (particles: ParticleState[], geometry: FieldGeometry, time: number) => void;
};

// Single source of truth: every hero/footer orb resolves to one of these.
// BUBBLES sources below are spread across this list, so adding files to
// ORB_ART_IMAGES automatically reduces repeats.
export const SCENE_SOURCES = [...ORB_ART_IMAGES] as const;

export const ORB_EMISSION_INTERVAL_SECONDS = 0.22;

const RADIATING_SIZE_SCALE = 1.24;

const BUBBLE_VERTEX_SHADER = `#version 300 es
in vec2 a_position;

uniform vec2 u_resolution;
uniform vec2 u_center;
uniform float u_radius;

out vec2 v_point;

void main() {
  vec2 pixel = u_center + a_position * u_radius;
  vec2 clip = pixel / max(u_resolution, vec2(1.0)) * 2.0 - 1.0;
  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
  v_point = a_position;
}
`;

const BUBBLE_FRAGMENT_SHADER = `#version 300 es
precision highp float;

in vec2 v_point;
out vec4 outColor;

uniform sampler2D u_texture;
uniform vec3 u_toneA;
uniform vec3 u_toneB;
uniform vec3 u_toneC;
uniform vec2 u_focus;
uniform float u_zoom;
uniform float u_rotation;
uniform float u_textureReady;
uniform float u_opacity;
uniform float u_time;
uniform float u_lightPhase;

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

void main() {
  vec2 point = v_point;
  float radius = length(point);
  float aa = max(fwidth(radius) * 1.45, 0.002);
  float sphere = 1.0 - smoothstep(1.0 - aa, 1.0 + aa, radius);
  if (sphere <= 0.0) discard;

  float depth = sqrt(max(1.0 - radius * radius, 0.0));
  vec3 normal = normalize(vec3(point, depth));
  float facing = max(normal.z, 0.0);
  float fresnel = pow(1.0 - facing, 2.35);
  float edge = smoothstep(0.38, 0.985, radius);
  vec2 radial = radius > 0.001 ? point / radius : vec2(0.0);

  // A spherical lens keeps the center calm and folds the image toward the
  // limb. The extra normal bend gives the lower and side rim a visibly thick
  // optical turn instead of leaving a flat circular crop.
  float lowerSide = smoothstep(-0.26, 0.84, point.y);
  float magnification = 1.08 + depth * 0.16;
  vec2 bentPoint = point * (0.58 + depth * 0.54);
  bentPoint.x *= 1.0 - edge * 0.16;
  bentPoint.y *= 1.0 - edge * (0.22 + lowerSide * 0.14);
  bentPoint += normal.xy * (edge * 0.045 + fresnel * 0.035);
  vec2 tangent = vec2(-radial.y, radial.x);
  // Tiny wobble only — the old 0.018 amplitude bent the limb into wavy
  // rainbow edges. Reference marbles have a clean circular limb.
  bentPoint += tangent * sin(radius * 9.0 + u_lightPhase) * 0.004 * edge;
  bentPoint += radial * (sin(point.y * 8.0 + u_lightPhase) * 0.003 * edge);

  vec2 uv = bentPoint * 0.5 + 0.5;
  uv = (uv - 0.5) / (u_zoom * magnification) + 0.5;
  uv += (u_focus - 0.5) * (u_zoom - 1.0) * 0.23;
  float cs = cos(u_rotation);
  float sn = sin(u_rotation);
  uv = 0.5 + mat2(cs, -sn, sn, cs) * (uv - 0.5);
  uv.y = 1.0 - uv.y;
  uv = clamp(uv, vec2(0.002), vec2(0.998));

  // Near-zero dispersion: the reference marbles carry the image cleanly to
  // the limb with a dark glass turn, not a rainbow fringe. Keep a sub-pixel
  // split so the limb still feels optical, but never a visible spectrum.
  float angular = 0.5 + 0.5 * sin(atan(point.y, point.x) * 3.0 + u_time * 0.17 + u_lightPhase);
  float irregular = 0.72 + 0.46 * angular + (noise2d(point * 5.0 + u_lightPhase) - 0.5) * 0.18;
  float spectralMask = 0.62
    + 0.38 * (0.5 + 0.5 * sin(atan(point.y, point.x) * 2.4 - u_lightPhase * 0.7));
  float dispersion = (0.0006 + edge * 0.0012 + fresnel * 0.0028)
    * irregular * spectralMask;
  vec2 spectralOffset = radial * dispersion;
  vec4 redSample = texture(u_texture, clamp(uv - spectralOffset, vec2(0.002), vec2(0.998)));
  vec4 greenSample = texture(u_texture, uv);
  vec4 blueSample = texture(u_texture, clamp(uv + spectralOffset, vec2(0.002), vec2(0.998)));
  vec3 sampledImage = vec3(redSample.r, greenSample.g, blueSample.b);
  float sampledAlpha = max(redSample.a, max(greenSample.a, blueSample.a));
  vec3 channelFringe = abs(sampledImage - greenSample.rgb);

  float fallbackLight = smoothstep(0.98, 0.04, length(point - vec2(-0.34, -0.42)));
  vec3 fallbackImage = mix(u_toneC, u_toneB, smoothstep(-0.88, 0.84, point.x + point.y * 0.32));
  fallbackImage = mix(fallbackImage, u_toneA, fallbackLight * 0.78);
  vec3 image = mix(fallbackImage, sampledImage, u_textureReady);
  float imageAlpha = mix(1.0, sampledAlpha, u_textureReady);

  // Keep image color rich but let the glass lighting, rather than a neon rim,
  // provide the dimensional contrast.
  // Marble grading: keep the image punchy like the reference (deep blacks,
  // vivid chroma, bright top spec) instead of washing it into grey glass.
  // Saturation/contrast go UP here; the limb shadow below provides depth.
  float imageLuma = dot(image, vec3(0.2126, 0.7152, 0.0722));
  image = mix(vec3(imageLuma), image, 1.45);
  image = clamp((image - 0.5) * 1.32 + 0.5, vec3(0.0), vec3(1.25));
  vec3 lightDirection = normalize(vec3(-0.48, -0.66, 0.58));
  float diffuse = max(dot(normal, lightDirection), 0.0);
  vec3 halfDirection = normalize(lightDirection + vec3(0.0, 0.0, 1.0));
  float specular = pow(max(dot(normal, halfDirection), 0.0), 64.0);
  float rimSpecular = pow(max(dot(normal, normalize(vec3(-0.58, -0.56, 0.60))), 0.0), 5.0)
    * smoothstep(0.56, 0.985, radius);
  float glassLimb = smoothstep(0.68, 0.992, radius)
    * (0.42 + 0.58 * max(dot(normal, normalize(vec3(-0.20, -0.48, 0.86))), 0.0));
  float upperLeft = exp(-0.5 * dot(
    (point - vec2(-0.34, -0.48)) / vec2(0.20, 0.065),
    (point - vec2(-0.34, -0.48)) / vec2(0.20, 0.065)
  ));
  // Depth crescent lives at the very limb only, so the face stays vivid while
  // the edge still turns dark like a real marble. Weighted toward the bottom
  // for the thick-glass crescent.
  float oppositeShade = smoothstep(0.68, 1.0, radius) * (0.22 + (1.0 - depth) * 0.55);
  oppositeShade *= 0.55 + 0.45 * smoothstep(-0.2, 0.9, point.y);
  float innerThickness = smoothstep(0.60, 0.985, radius) * (0.54 + fresnel * 0.46);
  vec3 environment = mix(
    vec3(0.93, 0.95, 0.98),
    vec3(0.38, 0.50, 0.76),
    fresnel * (0.45 + 0.18 * sin(u_lightPhase))
  );

  vec3 color = image;
  color = mix(color, environment, fresnel * 0.12);
  color *= 0.97 + diffuse * 0.20;
  // Rich marble base: deepen shadows quadratically instead of subtracting flat
  // grey, which is what dulled the faces/landscapes into haze.
  color = mix(color, color * color * 1.12 + color * 0.18, oppositeShade * 0.42);
  color -= vec3(0.13, 0.14, 0.22) * oppositeShade * 0.55;
  // No neon fringe: the split above is sub-pixel, and the limb darkness below
  // gives the dimensional read. Adding channel differences back as light is
  // exactly what made the thin rainbow outline.
  color += vec3(1.0) * (specular * 1.4 + upperLeft * 1.25 + rimSpecular * 0.6);
  color += vec3(0.88, 0.92, 0.98) * innerThickness * 0.16;
  color += vec3(0.95, 0.97, 1.0) * glassLimb * 0.12;

  // Crisp glass edge: a bright inner rim ring plus a hairline outline so the
  // marble reads as a sphere on light backgrounds, like the reference.
  float rimRing = smoothstep(0.86, 0.965, radius) * (1.0 - smoothstep(0.965, 0.995, radius));
  color += vec3(1.0) * rimRing * 0.55;
  float limbOutline = smoothstep(0.972, 1.0, radius);
  color = mix(color, vec3(0.10, 0.12, 0.18), limbOutline * 0.6);

  // Opaque marble: interior alpha is 1 so a front orb fully occludes whatever
  // is behind it (like the reference). Only the 1px anti-aliased limb feathers.
  // The old 0.91+depth term left every orb at 91-98% and bled the bouquet
  // through itself.
  float alpha = u_opacity * imageAlpha * sphere;
  outColor = vec4(clamp(color, vec3(0.0), vec3(1.18)), clamp(alpha, 0.0, 1.0));
}
`;

const BUBBLE_TONES: Record<BubbleTone, { a: [number, number, number]; b: [number, number, number]; c: [number, number, number] }> = {
  ember: { a: [1.0, 0.48, 0.04], b: [1.0, 0.04, 0.24], c: [0.10, 0.0, 0.01] },
  electric: { a: [0.0, 0.76, 1.0], b: [0.12, 0.18, 0.94], c: [0.0, 0.0, 0.08] },
  ink: { a: [0.12, 0.28, 1.0], b: [0.96, 0.10, 0.18], c: [0.0, 0.0, 0.015] },
  magenta: { a: [1.0, 0.06, 0.56], b: [0.38, 0.04, 1.0], c: [0.07, 0.0, 0.12] },
  molten: { a: [1.0, 0.78, 0.02], b: [1.0, 0.18, 0.0], c: [0.16, 0.0, 0.02] },
  prism: { a: [0.0, 0.82, 1.0], b: [1.0, 0.10, 0.46], c: [0.04, 0.03, 0.24] },
  violet: { a: [0.62, 0.20, 1.0], b: [1.0, 0.03, 0.34], c: [0.08, 0.0, 0.18] },
};

// Keep the stream art-directed vertically, but let its lanes breathe across
// the full field so the bubbles read as a wide constellation rather than a
// compressed column.
// Bubble layout (position, size, tone). Image assignment happens in the
// spread below, not here — every entry gets a spread-out orb-art image.
const RAW_BUBBLES: Array<Omit<BubbleConfig, "source">> = [
  // Cropped crown and dense upper bouquet.
  { x: 12, y: 1, size: 82, depth: 2, tone: "ink", zoom: 1.22, focusX: 46, focusY: 50, driftX: -5, driftY: 7, duration: 13.8, delay: 0.02, rotate: -8 },
  { x: 25, y: 6, size: 106, depth: 8, tone: "ember", zoom: 1.42, focusX: 50, focusY: 48, driftX: 6, driftY: -8, duration: 15.2, delay: 0.06, rotate: 4 },
  { x: 36, y: 0, size: 76, depth: 3, tone: "magenta", zoom: 1.22, focusX: 48, focusY: 54, driftX: 5, driftY: 5, duration: 12.4, delay: 0.11, rotate: -5 },
  { x: 47, y: 5, size: 94, depth: 6, tone: "prism", zoom: 1.24, focusX: 50, focusY: 48, driftX: -7, driftY: -5, duration: 14.5, delay: 0.04, rotate: 3 },
  { x: 58, y: 7, size: 110, depth: 10, tone: "molten", zoom: 1.22, focusX: 52, focusY: 50, driftX: 8, driftY: -6, duration: 16.2, delay: 0.08, rotate: 7 },
  { x: 69, y: 10, size: 112, depth: 9, tone: "ember", zoom: 1.2, focusX: 48, focusY: 40, driftX: -8, driftY: 7, duration: 15.6, delay: 0.13, rotate: -6 },
  { x: 80, y: 0, size: 94, depth: 4, tone: "violet", zoom: 1.2, focusX: 50, focusY: 38, driftX: 5, driftY: 5, duration: 13.3, delay: 0.05, rotate: 6 },
  { x: 93, y: 10, size: 88, depth: 5, tone: "electric", zoom: 1.6, focusX: 52, focusY: 48, driftX: -6, driftY: -7, duration: 14.2, delay: 0.16, rotate: 5 },
  { x: 28, y: 15, size: 80, depth: 11, tone: "ink", zoom: 1.58, focusX: 50, focusY: 50, driftX: -5, driftY: -5, duration: 13.1, delay: 0.15, rotate: -4 },
  { x: 41, y: 15, size: 118, depth: 13, tone: "molten", zoom: 1.5, focusX: 52, focusY: 51, driftX: 7, driftY: -8, duration: 16.8, delay: 0.10, rotate: 8 },
  { x: 53, y: 20, size: 92, depth: 12, tone: "ink", zoom: 1.62, focusX: 49, focusY: 48, driftX: -6, driftY: 6, duration: 14.7, delay: 0.18, rotate: -5 },
  { x: 64, y: 16, size: 116, depth: 14, tone: "ember", zoom: 1.54, focusX: 51, focusY: 51, driftX: 8, driftY: 6, duration: 17.4, delay: 0.12, rotate: 5 },
  { x: 55, y: 27, size: 54, depth: 15, tone: "electric", zoom: 1.66, focusX: 50, focusY: 48, driftX: -4, driftY: 5, duration: 12.8, delay: 0.20, rotate: 4 },

  // Lower cluster: asymmetric, tightly overlapping, and optically heavier.
  { x: 3, y: 36, size: 54, depth: 3, tone: "ember", zoom: 1.62, focusX: 52, focusY: 50, driftX: 6, driftY: -5, duration: 13.6, delay: 0.06, rotate: -8 },
  { x: 13, y: 36, size: 29, depth: 5, tone: "magenta", zoom: 1.72, focusX: 50, focusY: 50, driftX: -4, driftY: 6, duration: 10.8, delay: 0.17, rotate: 8 },
  { x: 22, y: 43, size: 78, depth: 8, tone: "electric", zoom: 1.22, focusX: 50, focusY: 38, driftX: 7, driftY: 7, duration: 15.4, delay: 0.10, rotate: -6 },
  { x: 32, y: 47, size: 80, depth: 11, tone: "molten", zoom: 1.24, focusX: 50, focusY: 50, driftX: -7, driftY: -6, duration: 14.8, delay: 0.15, rotate: 5 },
  { x: 44, y: 41, size: 92, depth: 7, tone: "violet", zoom: 1.22, focusX: 50, focusY: 49, driftX: 7, driftY: -8, duration: 16.5, delay: 0.08, rotate: -3 },
  { x: 40, y: 52, size: 70, depth: 14, tone: "ink", zoom: 1.66, focusX: 49, focusY: 50, driftX: -6, driftY: 6, duration: 13.9, delay: 0.21, rotate: 8 },
  { x: 51, y: 49, size: 98, depth: 16, tone: "ember", zoom: 1.5, focusX: 52, focusY: 49, driftX: 8, driftY: -7, duration: 17.1, delay: 0.13, rotate: -7 },
  { x: 59, y: 44, size: 94, depth: 10, tone: "magenta", zoom: 1.22, focusX: 50, focusY: 48, driftX: -8, driftY: -6, duration: 15.9, delay: 0.18, rotate: 6 },
  { x: 67, y: 48, size: 100, depth: 15, tone: "ink", zoom: 1.64, focusX: 48, focusY: 50, driftX: 7, driftY: 7, duration: 16.6, delay: 0.09, rotate: -5 },
  { x: 75, y: 43, size: 66, depth: 6, tone: "prism", zoom: 1.56, focusX: 50, focusY: 50, driftX: -5, driftY: 6, duration: 14.1, delay: 0.23, rotate: 7 },

  // Tapered satellites pointing toward the white hero orb.
  { x: 51, y: 59, size: 54, depth: 9, tone: "ink", zoom: 1.66, focusX: 50, focusY: 50, driftX: 5, driftY: -7, duration: 13.2, delay: 0.14, rotate: -7 },
  { x: 63, y: 59, size: 38, depth: 8, tone: "electric", zoom: 1.66, focusX: 50, focusY: 48, driftX: -6, driftY: 7, duration: 11.8, delay: 0.24, rotate: 7 },
  { x: 45, y: 66, size: 21, depth: 13, tone: "ember", zoom: 1.78, focusX: 50, focusY: 50, driftX: 4, driftY: -6, duration: 10.9, delay: 0.18, rotate: -8 },
  { x: 60, y: 66, size: 18, depth: 12, tone: "magenta", zoom: 1.8, focusX: 50, focusY: 50, driftX: -4, driftY: 6, duration: 10.4, delay: 0.27, rotate: 8 },
  { x: 56, y: 62, size: 13, depth: 16, tone: "molten", zoom: 1.84, focusX: 50, focusY: 50, driftX: 3, driftY: -5, duration: 9.8, delay: 0.22, rotate: -6 },
  { x: 52, y: 68, size: 9, depth: 14, tone: "electric", zoom: 1.9, focusX: 50, focusY: 50, driftX: -3, driftY: 4, duration: 9.2, delay: 0.29, rotate: 6 },
];

function spreadSource(index: number, imageCount: number) {
  // A stride coprime to the image count guarantees neighboring bubbles never
  // share an image. With more bubbles than images, the unavoidable duplicates
  // land imageCount positions apart (crown vs. satellites), never side by
  // side. Adding images to ORB_ART_IMAGES automatically reduces repeats —
  // at 30+ images every bubble is unique with no change here.
  const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));
  let stride = 7;
  while (gcd(stride, imageCount) !== 1) stride += 1;
  return (index * stride) % imageCount;
}

export const BUBBLES: BubbleConfig[] = RAW_BUBBLES.map((bubble, index) => ({
  ...bubble,
  source: spreadSource(index, ORB_ART_IMAGES.length),
}));

// Back-to-front draw order never changes (depth is authored, not dynamic),
// so sort once instead of map/filter/sort-allocating every frame.
const DEPTH_ORDER: number[] = BUBBLES.map((_, index) => index).sort(
  (first, second) => BUBBLES[first].depth - BUBBLES[second].depth,
);

// Whether each bubble samples a local (crisp 1.02 zoom) vs remote source.
// Hoisted out of the per-bubble hot loop.
const IS_LOCAL_SOURCE: boolean[] = BUBBLES.map((bubble) =>
  (SCENE_SOURCES[bubble.source % SCENE_SOURCES.length] ?? "").startsWith("/"),
);

function bubbleSize(diameter: number) {
  const scaledDiameter = diameter * RADIATING_SIZE_SCALE;
  const fluidSize = (scaledDiameter / 6.7).toFixed(2);
  const minimum = Math.max(6, Math.round(scaledDiameter * 0.48));
  const maximum = Math.round(scaledDiameter * 1.16);
  return `clamp(${minimum}px, ${fluidSize}vw, ${maximum}px)`;
}

function imageSource(source: string) {
  // Keep WebGL textures small enough to be ready before the first emission.
  // The footer preloads the same URLs, so these requests share its cache.
  if (source.startsWith("/")) return source;
  const params = new URLSearchParams({
    src: source,
    width: "320",
    quality: "78",
  });
  return `/api/orb-image?${params.toString()}`;
}

function clamp(value: number, minimum: number, maximum: number) {
  return Math.min(Math.max(value, minimum), maximum);
}

function randomBetween(minimum: number, maximum: number) {
  return minimum + Math.random() * (maximum - minimum);
}

function spreadLane(index: number, cycle: number) {
  const phase = (index * 0.61803398875 + cycle * 0.37) % 1;
  return phase * 2 - 1;
}

function smoothstep(minimum: number, maximum: number, value: number) {
  const t = clamp((value - minimum) / Math.max(maximum - minimum, 0.0001), 0, 1);
  return t * t * (3 - 2 * t);
}

function readGeometry(
  field: HTMLDivElement,
  anchor: HTMLButtonElement,
): FieldGeometry | null {
  const fieldRect = field.getBoundingClientRect();
  const anchorRect = anchor.getBoundingClientRect();
  if (fieldRect.width <= 0 || fieldRect.height <= 0 || anchorRect.width <= 0) {
    return null;
  }

  const stageWidth = fieldRect.width;
  return {
    width: fieldRect.width,
    height: fieldRect.height,
    anchorX: anchorRect.left - fieldRect.left + anchorRect.width * 0.5,
    anchorY: anchorRect.top - fieldRect.top + anchorRect.height * 0.5,
    anchorRadius: Math.min(anchorRect.width, anchorRect.height) * 0.5,
    stageLeft: 0,
    stageWidth,
  };
}

function compileBubbleShader(
  gl: WebGL2RenderingContext,
  type: number,
  source: string,
) {
  const shader = gl.createShader(type);
  if (!shader) throw new Error("Unable to create the bubble shader.");
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const message = gl.getShaderInfoLog(shader) ?? "Unknown bubble shader error.";
    gl.deleteShader(shader);
    throw new Error(message);
  }
  return shader;
}

function createBubbleRenderer(canvas: HTMLCanvasElement): BubbleRenderer | null {
  const gl = canvas.getContext("webgl2", {
    alpha: true,
    // Per-bubble quads carry their own analytic edge AA; MSAA and
    // depth/stencil buffers only cost fill-rate here.
    antialias: false,
    depth: false,
    stencil: false,
    premultipliedAlpha: false,
    // The hero lens samples the hidden 2D capture canvas, never this WebGL
    // canvas, so there is no cross-context readback to preserve for. Keeping
    // the drawing buffer would disable buffer-swapping fast paths for zero
    // visual gain.
    preserveDrawingBuffer: false,
    powerPreference: "low-power",
    desynchronized: true,
  });
  if (!gl) return null;

  let vertex: WebGLShader | null = null;
  let fragment: WebGLShader | null = null;
  let program: WebGLProgram | null = null;
  let quad: WebGLBuffer | null = null;
  let fallbackTexture: WebGLTexture | null = null;
  const textures: Array<WebGLTexture | null> = Array.from({ length: SCENE_SOURCES.length }, () => null);
  let destroyed = false;

  try {
    vertex = compileBubbleShader(gl, gl.VERTEX_SHADER, BUBBLE_VERTEX_SHADER);
    fragment = compileBubbleShader(gl, gl.FRAGMENT_SHADER, BUBBLE_FRAGMENT_SHADER);
    program = gl.createProgram();
    if (!program) throw new Error("Unable to create the bubble program.");
    gl.attachShader(program, vertex);
    gl.attachShader(program, fragment);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(program) ?? "Unable to link the bubble shader.");
    }

    const position = gl.getAttribLocation(program, "a_position");
    const resolution = gl.getUniformLocation(program, "u_resolution");
    const center = gl.getUniformLocation(program, "u_center");
    const radius = gl.getUniformLocation(program, "u_radius");
    const textureUniform = gl.getUniformLocation(program, "u_texture");
    const toneA = gl.getUniformLocation(program, "u_toneA");
    const toneB = gl.getUniformLocation(program, "u_toneB");
    const toneC = gl.getUniformLocation(program, "u_toneC");
    const focus = gl.getUniformLocation(program, "u_focus");
    const zoom = gl.getUniformLocation(program, "u_zoom");
    const rotation = gl.getUniformLocation(program, "u_rotation");
    const textureReady = gl.getUniformLocation(program, "u_textureReady");
    const opacity = gl.getUniformLocation(program, "u_opacity");
    const time = gl.getUniformLocation(program, "u_time");
    const lightPhase = gl.getUniformLocation(program, "u_lightPhase");

    if (
      position < 0
      || resolution === null
      || center === null
      || radius === null
      || textureUniform === null
      || toneA === null
      || toneB === null
      || toneC === null
      || focus === null
      || zoom === null
      || rotation === null
      || textureReady === null
      || opacity === null
      || time === null
      || lightPhase === null
    ) {
      throw new Error("The bubble shader is missing a required uniform.");
    }

    quad = gl.createBuffer();
    if (!quad) throw new Error("Unable to create the bubble geometry.");
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW,
    );

    fallbackTexture = gl.createTexture();
    if (!fallbackTexture) throw new Error("Unable to create the bubble fallback texture.");
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, fallbackTexture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      1,
      1,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      new Uint8Array([255, 255, 255, 255]),
    );

    const uploadImage = (sourceIndex: number, image: HTMLImageElement) => {
      if (destroyed || !program || image.naturalWidth <= 0) return;
      const texture = gl.createTexture();
      if (!texture) return;
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 1);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 0);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
      if (textures[sourceIndex]) gl.deleteTexture(textures[sourceIndex]);
      textures[sourceIndex] = texture;
    };

    SCENE_SOURCES.forEach((source, sourceIndex) => {
      const image = new Image();
      image.crossOrigin = "anonymous";
      image.onload = () => uploadImage(sourceIndex, image);
      image.src = imageSource(source);
    });

    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    canvas.dataset.renderer = "webgl";

    const render = (particles: ParticleState[], geometry: FieldGeometry, now: number) => {
      if (destroyed || !program) return;
      const pixelRatio = Math.min(window.devicePixelRatio || 1, 1);
      const width = Math.max(1, Math.round(geometry.width * pixelRatio));
      const height = Math.max(1, Math.round(geometry.height * pixelRatio));
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }

      gl.viewport(0, 0, width, height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(program);
      gl.bindBuffer(gl.ARRAY_BUFFER, quad);
      gl.enableVertexAttribArray(position);
      gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
      gl.uniform2f(resolution, width, height);
      gl.uniform1f(time, now);
      gl.uniform1i(textureUniform, 0);

      const drawOrder = DEPTH_ORDER;

      for (let orderCursor = 0; orderCursor < drawOrder.length; orderCursor += 1) {
        const index = drawOrder[orderCursor];
        const particle = particles[index];
        if (particle.age < 0) continue;
        const bubble = BUBBLES[index];
        const fadeIn = smoothstep(0, 0.58, particle.age);
        const growIn = 0.36 + smoothstep(0, 0.92, particle.age) * 0.64;
        const topFade = smoothstep(-particle.radius - 20, 22, particle.y + particle.radius);
        const breath = 1 + Math.sin(now * 0.72 + particle.phase) * 0.012;
        const tone = BUBBLE_TONES[bubble.tone];
        const texture = textures[bubble.source % textures.length] ?? fallbackTexture;
        const ready = textures[bubble.source % textures.length] ? 1 : 0;
        const rotationValue = ((bubble.rotate ?? 0) * Math.PI) / 180
          + Math.sin(now * 0.15 + particle.phase) * 0.018;

        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.uniform2f(center, particle.x * pixelRatio, particle.y * pixelRatio);
        gl.uniform1f(radius, particle.radius * growIn * breath * pixelRatio);
        gl.uniform3f(toneA, tone.a[0], tone.a[1], tone.a[2]);
        gl.uniform3f(toneB, tone.b[0], tone.b[1], tone.b[2]);
        gl.uniform3f(toneC, tone.c[0], tone.c[1], tone.c[2]);
        gl.uniform2f(focus, bubble.focusX / 100, bubble.focusY / 100);
        // Clamp the authored 1.5-1.9 zooms: at marble sizes they crop to a
        // featureless center (a nose, a grey patch). 1.02-1.32 keeps the full
        // vivid subject legible like the reference orbs.
        gl.uniform1f(zoom, IS_LOCAL_SOURCE[index] ? 1.02 : Math.min(bubble.zoom, 1.32));
        gl.uniform1f(rotation, rotationValue);
        gl.uniform1f(textureReady, ready);
        gl.uniform1f(opacity, clamp(fadeIn * topFade, 0, 1));
        gl.uniform1f(lightPhase, bubble.delay * 8.0 + particle.phase);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
      }

      canvas.dataset.ready = "true";
    };

    const clear = () => {
      if (destroyed) return;
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      canvas.dataset.ready = "false";
    };

    return {
      clear,
      render,
      destroy() {
        if (destroyed) return;
        destroyed = true;
        textures.forEach((texture) => {
          if (texture) gl.deleteTexture(texture);
        });
        if (fallbackTexture) gl.deleteTexture(fallbackTexture);
        if (quad) gl.deleteBuffer(quad);
        if (program) gl.deleteProgram(program);
        if (vertex) gl.deleteShader(vertex);
        if (fragment) gl.deleteShader(fragment);
        canvas.dataset.renderer = "fallback";
        // Do not invalidate the last frame: the primary orb samples this
        // canvas while the bouquet is hidden during a pointer drag.
        canvas.dataset.ready = "true";
      },
    };
  } catch (error) {
    if (fallbackTexture) gl.deleteTexture(fallbackTexture);
    if (quad) gl.deleteBuffer(quad);
    if (program) gl.deleteProgram(program);
    if (vertex) gl.deleteShader(vertex);
    if (fragment) gl.deleteShader(fragment);
    console.warn("Radiating bubble WebGL renderer unavailable.", error);
    return null;
  }
}

function coverCrop(image: HTMLImageElement) {
  const sourceSize = Math.min(image.naturalWidth, image.naturalHeight);
  return {
    x: (image.naturalWidth - sourceSize) * 0.5,
    y: (image.naturalHeight - sourceSize) * 0.5,
    size: sourceSize,
  };
}

function SceneBubble({ bubble, index }: { bubble: BubbleConfig; index: number }) {
  const source = SCENE_SOURCES[bubble.source % SCENE_SOURCES.length];

  return (
    <div
      className={styles.bubbleSlot}
      data-bubble-index={index}
      style={
        {
          zIndex: bubble.depth,
          "--bubble-size": bubbleSize(bubble.size),
          "--intro-delay": `${bubble.delay}s`,
          "--drift-x": `${bubble.driftX}px`,
          "--drift-y": `${bubble.driftY}px`,
          "--drift-duration": `${Math.max(1.4, bubble.duration * 0.16).toFixed(2)}s`,
          "--rotation": `${bubble.rotate ?? 0}deg`,
          "--zoom": source.startsWith("/") ? 1.02 : Math.min(bubble.zoom, 1.32),
          "--focus-x": `${bubble.focusX}%`,
          "--focus-y": `${bubble.focusY}%`,
          "--parallax-x": "0px",
          "--parallax-y": "0px",
        } as CSSProperties
      }
    >
      <div className={styles.bubbleMotion}>
        <div className={styles.bubble} data-tone={bubble.tone}>
          <div className={styles.bubbleContent}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={imageSource(source)}
              alt=""
              className={styles.bubbleImage}
              draggable={false}
              // The bouquet is hidden until entry and invisible entirely in
              // WebGL mode (slots are visibility:hidden texture sources), so
              // eager-loading 32 remote images up front only contends with
              // LCP. Lazy keeps the same pixels, just fetched when needed.
              loading="lazy"
              decoding="async"
              onError={(event) => {
                // A not-yet-added public/orb-art/N.jpeg falls back to the
                // tone gradient instead of showing a broken-image icon.
                event.currentTarget.style.display = "none";
              }}
              style={{ objectPosition: `${bubble.focusX}% ${bubble.focusY}%` }}
            />
            <span className={styles.colorGrade} />
          </div>
          <span className={styles.innerShadow} />
          <span className={styles.reflection} />
          <span className={styles.prismaticRim} />
          <span className={styles.glint} />
        </div>
      </div>
    </div>
  );
}

export default function RadiatingOrbField({
  active,
  anchorRef,
  sceneCanvasRef,
  sceneCaptureRef,
  onFirstEmission,
}: RadiatingOrbFieldProps) {
  const fieldRef = useRef<HTMLDivElement>(null);
  const slotsRef = useRef<Array<HTMLDivElement | null>>([]);
  const particlesRef = useRef<ParticleState[]>([]);
  const frameRef = useRef<number | null>(null);
  const pointerRef = useRef({ x: 0, y: 0 });
  const bubbleRendererRef = useRef<BubbleRenderer | null>(null);
  const bubbleContextRef = useRef<CanvasRenderingContext2D | null>(null);
  const captureContextRef = useRef<CanvasRenderingContext2D | null>(null);

  const initializeBubbleRenderer = useCallback(() => {
    if (bubbleRendererRef.current || bubbleContextRef.current) return;

    const field = fieldRef.current;
    const canvas = sceneCanvasRef.current;
    const captureCanvas = sceneCaptureRef.current;
    if (!field || !canvas) return;

    const bubbleRenderer = createBubbleRenderer(canvas);
    const context = bubbleRenderer ? null : canvas.getContext("2d", { alpha: true });
    if (!bubbleRenderer && !context) return;

    bubbleRendererRef.current = bubbleRenderer;
    bubbleContextRef.current = context;
    captureContextRef.current = captureCanvas?.getContext("2d", { alpha: true }) ?? null;
    field.dataset.renderer = bubbleRenderer ? "webgl" : "fallback";
  }, [sceneCanvasRef, sceneCaptureRef]);

  useEffect(() => {
    // Warm the hidden field after the first paint so the initial page remains
    // responsive, while normal browsing still has the renderer ready before
    // a deliberate swipe. If entry happens sooner, the active effect below
    // initializes it on demand.
    const warmupTimer = window.setTimeout(initializeBubbleRenderer, 1000);
    return () => window.clearTimeout(warmupTimer);
  }, [initializeBubbleRenderer]);

  useEffect(() => () => {
    bubbleRendererRef.current?.destroy();
    bubbleRendererRef.current = null;
    bubbleContextRef.current = null;
    captureContextRef.current = null;
    fieldRef.current?.setAttribute("data-renderer", "fallback");
  }, []);

  useEffect(() => {
    const field = fieldRef.current;
    const canvas = sceneCanvasRef.current;
    const anchor = anchorRef.current;
    if (!field || !canvas || !anchor) return;

    if (frameRef.current !== null) {
      cancelAnimationFrame(frameRef.current);
      frameRef.current = null;
    }

    if (!active) {
      // Keep the last rendered frame available as an optical environment for
      // the primary orb while the visible bouquet is temporarily hidden during
      // a drag. Clearing it here made the hero sample transparent black and
      // removed the refraction exactly when the pointer became active.
      particlesRef.current = [];
      return;
    }

    initializeBubbleRenderer();
    const initialGeometry = readGeometry(field, anchor);
    if (!initialGeometry) return;

    // WebGL is initialized once while the field is hidden and reused for each
    // entry. Recompiling the bubble program at swipe time blocked the first
    // emission and made the refraction phase appear to jump ahead.
    const bubbleRenderer = bubbleRendererRef.current;
    const context = bubbleContextRef.current;
    const captureCanvas = sceneCaptureRef.current;
    const captureContext = captureContextRef.current;
    if (!bubbleRenderer && !context) return;

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const slots = slotsRef.current;
    // Cache the <img> texture sources once. The previous code ran
    // slot.querySelector("img") per particle per pass (64+ DOM queries per
    // frame) plus particles.indexOf(particle) (O(n) each) inside every loop.
    const slotImages: Array<HTMLImageElement | null> = BUBBLES.map((_, index) => {
      const image = slots[index]?.querySelector("img");
      return image instanceof HTMLImageElement ? image : null;
    });
    // Radii are fixed after init/resize, so back-to-front paint order for the
    // 2D capture pass is sorted once, not re-sorted twice per frame.
    const radiusOrder: number[] = BUBBLES.map((_, index) => index);
    const sortRadiusOrder = () => {
      radiusOrder.sort(
        (first, second) => particles[first].radius - particles[second].radius,
      );
    };
    const particles = BUBBLES.map((bubble, index) => {
      const slot = slots[index];
      const diameter = slot?.getBoundingClientRect().width || bubble.size;
      const seedX = initialGeometry.stageLeft + bubble.x * 0.01 * initialGeometry.stageWidth;
      const seedY = bubble.y * 0.01 * initialGeometry.height;
      // Stagger the first pass across the full flight window. Releasing the
      // whole pool in under a second creates one crowded burst, then leaves a
      // visible gap while every particle travels to the recycle boundary.
      const spawnDelay = index * ORB_EMISSION_INTERVAL_SECONDS + (index % 5) * 0.018;
      return {
        // In motion mode every particle is born inside the anchor. The authored
        // coordinates still provide its lane, while reduced-motion mode keeps
        // the composed static spread instead of stacking every orb.
        x: reducedMotion
          ? seedX
          : initialGeometry.anchorX + randomBetween(-0.14, 0.14) * initialGeometry.anchorRadius,
        y: reducedMotion
          ? seedY
          : initialGeometry.anchorY + randomBetween(-0.18, 0.18) * initialGeometry.anchorRadius,
        radius: diameter * 0.5,
        lane: clamp(
          (seedX - initialGeometry.anchorX) / Math.max(initialGeometry.stageWidth * 0.47, 1),
          -1,
          1,
        ),
        speed: 76 + ((index * 5) % 34) + (1 - bubble.depth / 16) * 12,
        phase: index * 1.73 + bubble.delay * 11,
        age: reducedMotion ? 1 : -spawnDelay,
        cycles: 0,
        recycleDepth: 24 + ((index * 37) % 108),
      };
    });
    particlesRef.current = particles;
    sortRadiusOrder();

    let geometry = initialGeometry;
    let lastTime = performance.now();
    let totalCycles = 0;
    let frameCount = 0;
    let geometryNeedsSync = false;
    let fieldVisible = true;
    let firstEmissionReported = false;

    const handlePointerMove = (event: PointerEvent) => {
      pointerRef.current = { x: event.clientX, y: event.clientY };
    };

    const recycleParticle = (particle: ParticleState, particleIndex: number) => {
      particle.x = geometry.anchorX + randomBetween(-0.18, 0.18) * geometry.anchorRadius;
      particle.y = geometry.anchorY + randomBetween(-0.18, 0.18) * geometry.anchorRadius;
      particle.lane = spreadLane(particleIndex, particle.cycles + 1);
      particle.speed = randomBetween(104, 164);
      particle.phase = randomBetween(0, Math.PI * 2);
      particle.age = 0;
      particle.cycles += 1;
      particle.recycleDepth = randomBetween(24, 132);
      totalCycles += 1;
      field.dataset.cycles = String(totalCycles);
    };

    const drawSceneTexture = (
      targetCanvas: HTMLCanvasElement,
      targetContext: CanvasRenderingContext2D,
      forCapture: boolean,
      captureScale = 1,
    ) => {
      // The visible fallback canvas renders at CSS-pixel resolution; the
      // hidden capture canvas is only ever sampled through a ~160px hero
      // lens, so it renders at half resolution. Same image, quarter pixels.
      const pixelRatio = Math.min(window.devicePixelRatio || 1, 1) * captureScale;
      const width = Math.max(1, Math.round(geometry.width * pixelRatio));
      const height = Math.max(1, Math.round(geometry.height * pixelRatio));
      if (targetCanvas.width !== width || targetCanvas.height !== height) {
        targetCanvas.width = width;
        targetCanvas.height = height;
      }

      targetContext.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
      targetContext.clearRect(0, 0, geometry.width, geometry.height);
      // Saturated feed for the hero lens: the primary orb samples this texture
      // for its oil tint, so dull input here meant a white hero.
      targetContext.filter = "saturate(1.7) contrast(1.3)";

      for (let orderCursor = 0; orderCursor < radiusOrder.length; orderCursor += 1) {
        const index = radiusOrder[orderCursor];
        const particle = particles[index];
        if (particle.age < 0) continue;

        const image = slotImages[index];
        if (!image || !image.complete || image.naturalWidth <= 0) {
          continue;
        }

        const crop = coverCrop(image);
        const fadeIn = smoothstep(0, 0.58, particle.age);
        const growIn = 0.36 + smoothstep(0, 0.92, particle.age) * 0.64;
        const renderedRadius = particle.radius * growIn;
        targetContext.save();
        targetContext.globalAlpha = fadeIn;
        targetContext.beginPath();
        targetContext.arc(particle.x, particle.y, renderedRadius, 0, Math.PI * 2);
        targetContext.clip();
        targetContext.drawImage(
          image,
          crop.x,
          crop.y,
          crop.size,
          crop.size,
          particle.x - renderedRadius,
          particle.y - renderedRadius,
          renderedRadius * 2,
          renderedRadius * 2,
        );
        targetContext.restore();
      }

      // The primary orb reads this hidden copy as its environment. A very
      // soft, slightly enlarged pass gives the lens a real light footprint to
      // gather across its lower curvature without changing the visible bubble
      // silhouettes or introducing authored color bands.
      if (forCapture) {
        targetContext.filter = "blur(8px)";
        for (let orderCursor = 0; orderCursor < radiusOrder.length; orderCursor += 1) {
          const index = radiusOrder[orderCursor];
          const particle = particles[index];
          if (particle.age < 0) continue;

          const image = slotImages[index];
          if (!image || !image.complete || image.naturalWidth <= 0) {
            continue;
          }

          const crop = coverCrop(image);
          const fadeIn = smoothstep(0, 0.58, particle.age);
          const growIn = 0.36 + smoothstep(0, 0.92, particle.age) * 0.64;
          const haloRadius = particle.radius * growIn * 1.34;
          targetContext.save();
          targetContext.globalAlpha = fadeIn * 0.16;
          targetContext.beginPath();
          targetContext.arc(particle.x, particle.y, haloRadius, 0, Math.PI * 2);
          targetContext.clip();
          targetContext.drawImage(
            image,
            crop.x,
            crop.y,
            crop.size,
            crop.size,
            particle.x - haloRadius,
            particle.y - haloRadius,
            haloRadius * 2,
            haloRadius * 2,
          );
          targetContext.restore();
        }
      }

      targetContext.filter = "none";
      targetCanvas.dataset.ready = "true";
    };

    const renderParticles = (time: number, drawCapture: boolean) => {
      if (bubbleRenderer) {
        bubbleRenderer.render(particles, geometry, time);
      } else {
        // Fallback path only: in WebGL mode the slots are visibility:hidden
        // texture sources, so per-frame opacity/transform/dataset writes
        // across 32 nodes would buy nothing but style recalc.
        const normalizedPointerX = (pointerRef.current.x - geometry.anchorX) / Math.max(geometry.width * 0.5, 1);
        const normalizedPointerY = (pointerRef.current.y - geometry.anchorY) / Math.max(geometry.height * 0.5, 1);

        particles.forEach((particle, index) => {
          const slot = slots[index];
          if (!slot) return;

          const bubble = BUBBLES[index];
          const depth = 0.35 + (bubble.depth / 16) * 0.9;
          const parallaxX = clamp(normalizedPointerX * depth * 5, -5, 5);
          const parallaxY = clamp(normalizedPointerY * depth * 4, -4, 4);
          const breath = 1 + Math.sin(time * 0.72 + particle.phase) * 0.012;
          const fadeIn = smoothstep(0, 0.58, particle.age);
          const growIn = 0.36 + smoothstep(0, 0.92, particle.age) * 0.64;
          const topFade = smoothstep(-particle.radius - 20, 22, particle.y + particle.radius);

          slot.style.opacity = `${fadeIn * topFade}`;
          slot.style.transform =
            `translate3d(${(particle.x - particle.radius + parallaxX).toFixed(2)}px, `
            + `${(particle.y - particle.radius + parallaxY).toFixed(2)}px, 0) `
            + `scale(${(growIn * breath).toFixed(4)})`;
          slot.dataset.particleX = particle.x.toFixed(2);
          slot.dataset.particleY = particle.y.toFixed(2);
          slot.dataset.cycles = String(particle.cycles);
        });

        if (context) {
          drawSceneTexture(canvas, context, false);
        }
      }
      // The hero lens integrates the env over a broad footprint, so a 30Hz
      // capture refresh is visually identical at half the 2D cost. The hero
      // itself re-uploads at the same cadence, keeping the two in step.
      if (captureCanvas && captureContext && drawCapture) {
        drawSceneTexture(captureCanvas, captureContext, true, 0.5);
      }
    };

    const stopFrame = () => {
      if (frameRef.current !== null) {
        cancelAnimationFrame(frameRef.current);
        frameRef.current = null;
      }
    };
    let scheduleFrame: () => void = () => undefined;

    const animate = (now: number) => {
      frameRef.current = null;
      // Offscreen: pause completely. The visibility callbacks resume from a
      // fresh timestamp, so returning to the hero cannot create a delta jump.
      if (!fieldVisible || document.hidden) {
        lastTime = now;
        return;
      }

      frameCount += 1;
      // The anchor is stationary while active and the field box only changes
      // on resize: replace the per-frame getBoundingClientRect() pair (two
      // forced sync layouts at 60Hz) with a resize-driven sync plus a 2Hz
      // re-read covering font loads / layout shifts.
      if (geometryNeedsSync || frameCount % 30 === 0) {
        geometryNeedsSync = false;
        const nextGeometry = readGeometry(field, anchor);
        if (nextGeometry) {
          if (nextGeometry.width !== geometry.width || nextGeometry.height !== geometry.height) {
            const scaleX = nextGeometry.width / Math.max(geometry.width, 1);
            const scaleY = nextGeometry.height / Math.max(geometry.height, 1);
            particles.forEach((particle, index) => {
              particle.x *= scaleX;
              particle.y *= scaleY;
              particle.radius = (slots[index]?.getBoundingClientRect().width || particle.radius * 2) * 0.5;
            });
            sortRadiusOrder();
          }
          geometry = nextGeometry;
        }
      }

      const delta = reducedMotion ? 0 : clamp((now - lastTime) / 1000, 0, 0.034);
      const time = now / 1000;
      lastTime = now;

      particles.forEach((particle, index) => {
        particle.age += delta;
        if (particle.age < 0) return;

        const progress = clamp(
          (geometry.anchorY - particle.y) / Math.max(geometry.anchorY + particle.radius, 1),
          0,
          1,
        );
        const spread = geometry.stageWidth * (
          0.12
          + smoothstep(0.04, 0.24, progress) * 0.36
          + smoothstep(0.44, 0.90, progress) * 0.22
        );
        const centerWobble = Math.sin(time * 0.21 + progress * 5.8) * geometry.stageWidth * 0.018;
        const edgeMargin = Math.max(particle.radius * 0.42, 4);
        const targetX = clamp(
          geometry.anchorX + centerWobble + particle.lane * spread,
          geometry.stageLeft + edgeMargin,
          geometry.stageLeft + geometry.stageWidth - edgeMargin,
        );
        const attraction = 1 - Math.exp(-delta * (0.62 + progress * 0.28));

        particle.x += (targetX - particle.x) * attraction;
        particle.x += Math.sin(time * 0.43 + particle.phase) * delta * (2.5 + progress * 4.5);
        particle.y -= particle.speed * delta * (1 - progress * 0.28);

        if (particle.y + particle.radius < -particle.recycleDepth) {
          recycleParticle(particle, index);
        }
      });

      // Soft repulsion keeps the stream layered without turning it into a
      // rigid column; only a small edge overlap remains for depth.
      // Broad-phase on squared distance: the sqrt runs only for actually
      // overlapping pairs instead of Math.hypot() on all ~500 pairs/frame.
      for (let firstIndex = 0; firstIndex < particles.length; firstIndex += 1) {
        if (particles[firstIndex].age < 0) continue;

        for (let secondIndex = firstIndex + 1; secondIndex < particles.length; secondIndex += 1) {
          const first = particles[firstIndex];
          const second = particles[secondIndex];
          if (second.age < 0) continue;
          const distanceX = second.x - first.x;
          const distanceY = second.y - first.y;
          const minimumDistance = (first.radius + second.radius) * 0.93;
          const minimumSq = minimumDistance * minimumDistance;
          const distSq = distanceX * distanceX + distanceY * distanceY;
          if (distSq >= minimumSq || distSq < 1e-6) continue;
          const distance = Math.sqrt(distSq);

          const separation = (minimumDistance - distance) * Math.min(delta * 2.4, 0.055);
          const normalX = distanceX / distance;
          const normalY = distanceY / distance;
          first.x -= normalX * separation;
          first.y -= normalY * separation * 0.28;
          second.x += normalX * separation;
          second.y += normalY * separation * 0.28;
        }
      }

      renderParticles(time, frameCount % 2 === 0);
      if (!firstEmissionReported) {
        firstEmissionReported = true;
        onFirstEmission?.();
      }
      if (!reducedMotion) {
        scheduleFrame();
      }
    };

    scheduleFrame = () => {
      if (frameRef.current !== null || document.hidden || !fieldVisible) return;
      frameRef.current = requestAnimationFrame(animate);
    };

    const handleVisibility = () => {
      if (document.hidden) {
        stopFrame();
        return;
      }
      lastTime = performance.now();
      scheduleFrame();
    };

    window.addEventListener("pointermove", handlePointerMove, { passive: true });
    document.addEventListener("visibilitychange", handleVisibility);
    field.dataset.cycles = "0";
    const fieldResizeObserver = typeof ResizeObserver !== "undefined"
      ? new ResizeObserver(() => {
        geometryNeedsSync = true;
      })
      : null;
    fieldResizeObserver?.observe(field);
    const fieldVisibilityObserver = typeof IntersectionObserver !== "undefined"
      ? new IntersectionObserver(
        (entries) => {
          fieldVisible = entries[0]?.isIntersecting ?? true;
          if (fieldVisible) {
            lastTime = performance.now();
            scheduleFrame();
          } else {
            stopFrame();
          }
        },
        { threshold: 0 },
      )
      : null;
    fieldVisibilityObserver?.observe(field);
    scheduleFrame();

    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      document.removeEventListener("visibilitychange", handleVisibility);
      fieldResizeObserver?.disconnect();
      fieldVisibilityObserver?.disconnect();
      stopFrame();
      // Preserve the last scene frame between active/drag states. The hero
      // shader uses it as its live environment while the bouquet is hidden;
      // a later active pass overwrites it on the next animation frame.
    };
  }, [active, anchorRef, initializeBubbleRenderer, onFirstEmission, sceneCanvasRef, sceneCaptureRef]);

  return (
    <div
      ref={fieldRef}
      className={styles.field}
      data-radiating={active ? "true" : "false"}
      data-renderer="fallback"
      aria-hidden="true"
    >
      <canvas
        ref={sceneCanvasRef}
        className={styles.sceneTexture}
        data-ready="false"
      />
      <canvas
        ref={sceneCaptureRef}
        className={styles.sceneCapture}
        data-ready="false"
        aria-hidden="true"
      />
      <div className={styles.bouquet}>
        {BUBBLES.map((bubble, index) => (
          <div
            key={`${bubble.source}-${index}`}
            ref={(node) => {
              slotsRef.current[index] = node?.firstElementChild as HTMLDivElement | null;
            }}
            className={styles.slotRef}
          >
            <SceneBubble bubble={bubble} index={index} />
          </div>
        ))}
      </div>
    </div>
  );
}
