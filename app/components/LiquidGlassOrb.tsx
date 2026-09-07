"use client";

import {
  type RefObject,
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

import RadiatingOrbField, { ORB_EMISSION_INTERVAL_SECONDS } from "./RadiatingOrbField";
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

type LiquidGlassOrbProps = {
  onEntryChange?: (entered: boolean) => void;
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

const ENTRY_REFRACTION_DELAY_MS = 500;
const ENTRY_MATERIAL_HOLD_PROGRESS = 0.74;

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
uniform sampler2D u_sceneTexture;
uniform vec2 u_sceneResolution;
uniform vec4 u_sceneBounds;
uniform float u_sceneReady;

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
  // Keep the proven lower-lens placement: the grab origin and vertical drag
  // offset move the coherent caustic through the sphere instead of leaving
  // the ridge outside the hero. Horizontal motion still shears the wave.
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

vec4 sampleScene(vec2 localPoint, vec2 pixelOffset) {
  if (u_sceneReady < 0.5) return vec4(1.0, 1.0, 1.0, 0.0);
  vec2 localUv = localPoint * 0.5 + 0.5;
  vec2 scenePixel = u_sceneBounds.xy + localUv * u_sceneBounds.zw + pixelOffset;
  vec2 sceneUv = scenePixel / max(u_sceneResolution, vec2(1.0));
  return texture(u_sceneTexture, sceneUv);
}

float sceneChromaScore(vec3 color, float alpha) {
  float luma = dot(color, vec3(0.2126, 0.7152, 0.0722));
  return alpha * (0.28 + length(color - vec3(luma)) * 1.35);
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
  // The entered hero is normally quiet, but a live pointer drag must wake the
  // optical field even though u_progress is already 1. The previous
  // progress-only fade muted every drag caustic on the primary orb.
  float dragFade = max(
    1.0 - smoothstep(0.70, 0.94, u_progress),
    smoothstep(0.01, 0.20, u_activity)
  );
  float movement = clamp(u_activity * dragBuild * dragFade, 0.0, 1.0);
  float motionEnergy = clamp(abs(u_velocity), 0.0, 1.0);
  float refractionAmount = (0.52 + movement * 0.42) * opticalProfile;
  float time = u_time * (0.18 + movement * 0.34 + motionEnergy * 0.08);

  // The band geometry below uses the captured grab point and accumulated drag
  // vector, so its visible center travels opposite the pointer displacement.
  vec2 dragVector = vec2(u_dragOffset.x, -u_dragOffset.y);
  vec2 dragDirection = dragAmount > 0.01
    ? normalize(dragVector)
    : vec2(0.0, 1.0);
  // Dispersion follows the wake on the opposite side of travel.
  vec2 trailDir = dragAmount > 0.01 ? -dragDirection : vec2(0.0, -1.0);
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

  // Keep the drag caustic as a low-energy secondary field. The primary
  // dispersion below is the live scene lens, sampled by channel rather than
  // painted as an outline; its split axis can still follow the drag trail.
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
  // Keep the drag caustic as a whisper behind the live scene lens. The
  // visible color response should come from refracted RGB scene samples, not
  // from a synthetic rainbow ribbon.
  float causticStrength = movement;
  float liquidAlpha = liquidCoverage * causticStrength * sphereMask;

  // A quiet neutral ellipse sits behind the wave and becomes more legible as
  // the orb reaches its enter position. Chroma comes from refracted samples.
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
  // Read the moving image field through a spherical lens. The center stays
  // calm while the grazing side/lower rim folds the scene toward the viewer.
  // Each channel samples a different refracted path; there is no painted
  // rainbow circumference for the dispersion to hide behind.
  float curvature = smoothstep(0.34, 0.985, radius);
  float lowerTurn = smoothstep(0.18, 0.90, point.y);
  // The lower third is a thicker turn of glass than the upper face. Keep the
  // center quiet, but let the sphere normal pull the scene farther through
  // the lower curvature so neighboring bubbles read as embedded reflections.
  float lowerGlass = smoothstep(0.18, 0.82, point.y)
    * (0.56 + curvature * 0.44);
  float lowerRightShape = 1.0 - smoothstep(
    0.24,
    1.08,
    length((point - vec2(0.42, 0.38)) / vec2(0.68, 0.60))
  );
  float lowerRight = clamp(
    lowerGlass * lowerRightShape * (0.94 + curvature * 0.26),
    0.0,
    1.0
  );
  float bendAmount = 0.045
    + curvature * 0.25
    + fresnel * 0.21
    + lowerGlass * 0.10;
  vec2 bendNormal = vec2(
    radialNormal.x,
    radialNormal.y * (1.0 + curvature * 0.22 + lowerGlass * 0.12)
  );
  vec2 lensPoint = point - bendNormal * bendAmount;
  // A small global compression magnifies the center; edge compression is
  // deliberately stronger and asymmetric in the lower body.
  lensPoint *= 0.975 - curvature * 0.090 - lowerGlass * 0.025;
  // The hero sits below the bouquet, so the lower glass turn reaches back
  // toward the nearby bubbles instead of sampling the empty page below it.
  lensPoint.y -= lowerTurn * curvature * 0.70;
  vec2 lowerSceneReach = vec2(
    lowerRight * 0.035,
    -lowerTurn * curvature * 0.98 - lowerGlass * 0.065
  );
  vec2 livingWarp = vec2(
    sin(point.y * 2.4 + u_time * 0.14),
    cos(point.x * 2.1 - u_time * 0.11)
  ) * (0.014 + lowerGlass * 0.052);
  vec2 scenePoint = lensPoint + lowerSceneReach + livingWarp;
  // Low angular frequency so dispersion varies as one broad sweep, not
  // several thin alternating stripes.
  float dispersionNoise = 0.82
    + 0.18 * (0.5 + 0.5 * sin(atan(point.y, point.x) * 1.5 + u_time * 0.14))
    + (fbm(point * 1.8 + vec2(u_time * 0.04, -u_time * 0.03)) - 0.5) * 0.10;
  vec2 dispersionAxis = normalize(radialNormal + vec2(0.16, -0.28) * lowerGlass);
  // Sub-pixel split: the reference hero has NO rainbow fringe, just dense
  // distorted scene color. Old magnitude (up to ~10px + 2.4px lateral) painted
  // the thin chromatic circumference seen in the bug report.
  vec2 sceneDispersion = dispersionAxis
    * (0.10 + curvature * 0.55 + fresnel * 0.90 + lowerGlass * 0.70 + movement * 1.00)
    * dispersionNoise;
  // Small lateral split on the lower-right, same warped footprint.
  sceneDispersion += vec2(lowerRight * 0.45, -lowerGlass * 0.20);
  vec4 sceneRed = sampleScene(scenePoint, -sceneDispersion);
  vec4 sceneGreen = sampleScene(scenePoint, vec2(0.0));
  vec4 sceneBlue = sampleScene(scenePoint, sceneDispersion);
  vec3 refractedScene = vec3(sceneRed.r, sceneGreen.g, sceneBlue.b);
  float sceneCoverage = max(sceneRed.a, max(sceneGreen.a, sceneBlue.a));
  // A real lens gathers a small footprint rather than reading one exact
  // texel. These offset taps let the hero catch the nearest live bubble on
  // its lower rim while leaving the center white and uncluttered.
  vec2 footprint = vec2(0.0, -0.40 * lowerTurn * curvature);
  vec4 footprintRed = sampleScene(scenePoint + footprint, -sceneDispersion * 0.42);
  vec4 footprintGreen = sampleScene(scenePoint + footprint, vec2(0.0));
  vec4 footprintBlue = sampleScene(scenePoint + footprint, sceneDispersion * 0.42);
  float footprintCoverage = max(footprintRed.a, max(footprintGreen.a, footprintBlue.a));
  if (footprintCoverage > sceneCoverage) {
    refractedScene = vec3(footprintRed.r, footprintGreen.g, footprintBlue.b);
    sceneCoverage = footprintCoverage;
  }
  float bestSceneScore = sceneChromaScore(refractedScene, sceneCoverage);
  vec2 sideReach = vec2(0.36, -0.22) * lowerTurn * curvature;
  vec4 sideRed = sampleScene(scenePoint + sideReach, -sceneDispersion * 0.40);
  vec4 sideGreen = sampleScene(scenePoint + sideReach, vec2(0.0));
  vec4 sideBlue = sampleScene(scenePoint + sideReach, sceneDispersion * 0.40);
  vec3 sideScene = vec3(sideRed.r, sideGreen.g, sideBlue.b);
  float sideCoverage = max(sideRed.a, max(sideGreen.a, sideBlue.a));
  float sideScore = sceneChromaScore(sideScene, sideCoverage);
  if (sideScore > bestSceneScore) {
    refractedScene = sideScene;
    sceneCoverage = sideCoverage;
    bestSceneScore = sideScore;
  }
  vec2 oppositeSideReach = vec2(-0.36, -0.22) * lowerTurn * curvature;
  vec4 oppositeRed = sampleScene(scenePoint + oppositeSideReach, -sceneDispersion * 0.40);
  vec4 oppositeGreen = sampleScene(scenePoint + oppositeSideReach, vec2(0.0));
  vec4 oppositeBlue = sampleScene(scenePoint + oppositeSideReach, sceneDispersion * 0.40);
  vec3 oppositeScene = vec3(oppositeRed.r, oppositeGreen.g, oppositeBlue.b);
  float oppositeCoverage = max(oppositeRed.a, max(oppositeGreen.a, oppositeBlue.a));
  float oppositeScore = sceneChromaScore(oppositeScene, oppositeCoverage);
  if (oppositeScore > bestSceneScore) {
    refractedScene = oppositeScene;
    sceneCoverage = oppositeCoverage;
    bestSceneScore = oppositeScore;
  }

  // Gather a broad, irregular reflection from the live bubble canvas. The
  // local offsets bend the image into the sphere while the channel offsets
  // create dispersion inside the blob itself. No authored rainbow geometry is
  // involved: every colored pixel here is sampled from the nearby scene.
  vec2 blobWarp = vec2(-0.12, -0.84)
    + point * vec2(0.24, 0.18)
    + scenePoint * (0.16 + lowerGlass * 0.06)
    + vec2(
      sin(point.y * 2.6 + u_time * 0.16),
      cos(point.x * 2.2 - u_time * 0.13)
    ) * (0.026 + lowerGlass * 0.060);
  // Near-zero split so the blob reads as one dense tinted volume, never
  // separated RGB fringes.
  vec2 blobDispersion = sceneDispersion * (0.55 + lowerRight * 0.18)
    + vec2(0.30 + lowerRight * 0.50, -0.22 - lowerGlass * 0.20);
  vec4 blobRed = sampleScene(
    blobWarp + vec2(-0.07, 0.025) * lowerGlass,
    -blobDispersion * 0.38
  );
  vec4 blobGreen = sampleScene(
    blobWarp + vec2(0.015, -0.01) * lowerGlass,
    vec2(0.0)
  );
  vec4 blobBlue = sampleScene(
    blobWarp + vec2(0.09, -0.035) * lowerGlass,
    blobDispersion * 0.30
  );
  vec3 lowerBlobScene = vec3(blobRed.r, blobGreen.g, blobBlue.b);
  float lowerBlobCoverage = max(blobRed.a, max(blobGreen.a, blobBlue.a));
  float lowerBlobScore = sceneChromaScore(lowerBlobScene, lowerBlobCoverage);
  // A second footprint catches a neighboring bubble when the first one lands
  // between pixels, keeping the reflection broad and organic while it drifts.
  vec2 blobAltPoint = blobWarp + vec2(-0.13, -0.30) * lowerGlass;
  vec4 blobAltRed = sampleScene(blobAltPoint, -blobDispersion * 0.28);
  vec4 blobAltGreen = sampleScene(blobAltPoint, vec2(0.0));
  vec4 blobAltBlue = sampleScene(blobAltPoint, blobDispersion * 0.22);
  vec3 blobAltScene = vec3(blobAltRed.r, blobAltGreen.g, blobAltBlue.b);
  float blobAltCoverage = max(blobAltRed.a, max(blobAltGreen.a, blobAltBlue.a));
  float blobAltScore = sceneChromaScore(blobAltScene, blobAltCoverage);
  if (blobAltScore > lowerBlobScore) {
    lowerBlobScene = blobAltScene;
    lowerBlobCoverage = blobAltCoverage;
    lowerBlobScore = blobAltScore;
  }
  // Far and side footprints keep the lower-right reflection from disappearing
  // when the moving bouquet leaves a small transparent gap at the primary
  // footprint. The winning sample still comes from the live scene texture.
  vec2 blobFarPoint = scenePoint
    + vec2(
      0.08 + 0.08 * sin(u_time * 0.13),
      -0.72 - lowerGlass * 0.12
    );
  vec4 blobFarRed = sampleScene(blobFarPoint, -blobDispersion * 0.30);
  vec4 blobFarGreen = sampleScene(blobFarPoint, vec2(0.0));
  vec4 blobFarBlue = sampleScene(blobFarPoint, blobDispersion * 0.24);
  vec3 blobFarScene = vec3(blobFarRed.r, blobFarGreen.g, blobFarBlue.b);
  float blobFarCoverage = max(blobFarRed.a, max(blobFarGreen.a, blobFarBlue.a));
  float blobFarScore = sceneChromaScore(blobFarScene, blobFarCoverage);
  if (blobFarScore > lowerBlobScore) {
    lowerBlobScene = blobFarScene;
    lowerBlobCoverage = blobFarCoverage;
    lowerBlobScore = blobFarScore;
  }
  vec2 blobSidePoint = scenePoint
    + vec2(
      0.42 + lowerRight * 0.10,
      -0.48 - lowerGlass * 0.18
    );
  vec4 blobSideRed = sampleScene(blobSidePoint, -blobDispersion * 0.32);
  vec4 blobSideGreen = sampleScene(blobSidePoint, vec2(0.0));
  vec4 blobSideBlue = sampleScene(blobSidePoint, blobDispersion * 0.26);
  vec3 blobSideScene = vec3(blobSideRed.r, blobSideGreen.g, blobSideBlue.b);
  float blobSideCoverage = max(blobSideRed.a, max(blobSideGreen.a, blobSideBlue.a));
  float blobSideScore = sceneChromaScore(blobSideScene, blobSideCoverage);
  if (blobSideScore > lowerBlobScore) {
    lowerBlobScene = blobSideScene;
    lowerBlobCoverage = blobSideCoverage;
    lowerBlobScore = blobSideScore;
  }
  vec2 blobUpperLeftPoint = scenePoint
    + vec2(-0.46 + lowerRight * 0.08, -0.66 - lowerGlass * 0.10);
  vec4 blobUpperLeftRed = sampleScene(blobUpperLeftPoint, -blobDispersion * 0.30);
  vec4 blobUpperLeftGreen = sampleScene(blobUpperLeftPoint, vec2(0.0));
  vec4 blobUpperLeftBlue = sampleScene(blobUpperLeftPoint, blobDispersion * 0.24);
  vec3 blobUpperLeftScene = vec3(blobUpperLeftRed.r, blobUpperLeftGreen.g, blobUpperLeftBlue.b);
  float blobUpperLeftCoverage = max(
    blobUpperLeftRed.a,
    max(blobUpperLeftGreen.a, blobUpperLeftBlue.a)
  );
  float blobUpperLeftScore = sceneChromaScore(blobUpperLeftScene, blobUpperLeftCoverage);
  if (blobUpperLeftScore > lowerBlobScore) {
    lowerBlobScene = blobUpperLeftScene;
    lowerBlobCoverage = blobUpperLeftCoverage;
    lowerBlobScore = blobUpperLeftScore;
  }
  vec2 blobUpperRightPoint = scenePoint
    + vec2(0.50 + lowerRight * 0.12, -0.62 - lowerGlass * 0.14);
  vec4 blobUpperRightRed = sampleScene(blobUpperRightPoint, -blobDispersion * 0.34);
  vec4 blobUpperRightGreen = sampleScene(blobUpperRightPoint, vec2(0.0));
  vec4 blobUpperRightBlue = sampleScene(blobUpperRightPoint, blobDispersion * 0.28);
  vec3 blobUpperRightScene = vec3(blobUpperRightRed.r, blobUpperRightGreen.g, blobUpperRightBlue.b);
  float blobUpperRightCoverage = max(
    blobUpperRightRed.a,
    max(blobUpperRightGreen.a, blobUpperRightBlue.a)
  );
  float blobUpperRightScore = sceneChromaScore(blobUpperRightScene, blobUpperRightCoverage);
  if (blobUpperRightScore > lowerBlobScore) {
    lowerBlobScene = blobUpperRightScene;
    lowerBlobCoverage = blobUpperRightCoverage;
    lowerBlobScore = blobUpperRightScore;
  }
  float sceneLuma = dot(refractedScene, vec3(0.2126, 0.7152, 0.0722));
  vec3 sceneLensColor = mix(vec3(0.97, 0.985, 1.0), refractedScene, 0.96);
  sceneLensColor += (refractedScene - vec3(sceneLuma)) * curvature * 0.48;
  float blobLuma = dot(lowerBlobScene, vec3(0.2126, 0.7152, 0.0722));
  vec3 blobLensColor = mix(vec3(0.76, 0.82, 0.96), lowerBlobScene, 0.94);
  // Preserve a readable glass value even when the sampled bubble is an ink
  // tone; its chroma and shape remain, but it cannot paint a black hemisphere.
  blobLensColor += vec3(max(0.0, 0.48 - blobLuma) * 0.30);
  // Muted chroma gain so the blob stays a thick pastel volume, not a thin
  // saturated fringe.
  blobLensColor += (lowerBlobScene - vec3(blobLuma)) * (0.30 + lowerGlass * 0.34);
  // The reflection is a volume inside the lower-right glass, not an edge
  // alpha. Keep a small live fallback when a moving bubble sits between
  // samples, then let real scene coverage drive the stronger version.
  float blobCoverageGate = smoothstep(0.0, 0.035, lowerBlobCoverage);
  float lowerBlobPresence = lowerRightShape
    * (0.54 + lowerGlass * 0.46)
    * mix(0.40, 1.0, blobCoverageGate)
    * u_sceneReady;
  float sceneLensAlpha = sceneCoverage
    * (0.24 + curvature * 0.48 + fresnel * 0.46)
    * sphereMask;
  sceneLensAlpha *= u_sceneReady;
  vec3 shellColor = vec3(1.0);
  shellColor = mix(shellColor, vec3(0.95), (1.0 - normal.z) * 0.10);
  // The boundary remains neutral glass. A faint achromatic thickness cue is
  // enough here; all visible color separation comes from the RGB scene paths.
  float spectralEdge = curvature * (0.26 + fresnel * 0.74);
  shellColor += vec3(0.90, 0.94, 1.0) * spectralEdge * 0.045;
  shellColor += vec3(0.96) * innerRing * movement * 0.035;

  float lowerReflection = exp(-0.5 * dot(
    (point - vec2(0.62, 0.32)) / vec2(0.13, 0.38),
    (point - vec2(0.62, 0.32)) / vec2(0.13, 0.38)
  ));
  shellColor += vec3(0.72, 0.78, 0.88) * lowerReflection * movement * 0.055;

  // Long white studio reflections create the convex, polished top edge from
  // the reference rather than leaving a uniformly lit 2D circle.
  float topGlint = exp(-0.5 * dot(
    (point - vec2(-0.30, -0.68)) / vec2(0.32, 0.105),
    (point - vec2(-0.30, -0.68)) / vec2(0.32, 0.105)
  ));
  float smallGlint = exp(-0.5 * dot(
    (point - vec2(-0.55, -0.76)) / vec2(0.11, 0.045),
    (point - vec2(-0.55, -0.76)) / vec2(0.11, 0.045)
  ));
  float softGlow = exp(-0.5 * dot(
    (point - vec2(-0.18, -0.48)) / vec2(0.48, 0.25),
    (point - vec2(-0.18, -0.48)) / vec2(0.48, 0.25)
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
  shellColor += vec3(0.88, 0.92, 1.0) * trailEnvelope * 0.055;
  shellAlpha += trailEnvelope * 0.035;
  float remainingAlpha = max(1.0 - shellAlpha, 0.0);
  float combinedAlpha = clamp(
    shellAlpha
    + sceneLensAlpha * remainingAlpha
    + max(liquidAlpha, ringAlpha) * max(remainingAlpha - sceneLensAlpha, 0.0),
    0.0,
    0.94
  );
  vec3 combinedColor = (
    shellColor * shellAlpha
    + sceneLensColor * sceneLensAlpha * remainingAlpha
    + liquid * liquidAlpha * max(remainingAlpha - sceneLensAlpha, 0.0)
    + vec3(0.92, 0.95, 1.0) * ringAlpha * max(remainingAlpha - sceneLensAlpha, 0.0)
  ) / max(combinedAlpha, 0.0001);

  // Entered glass has its own flowing thin-film material. Image textures
  // remain in the satellite field; they must not become thumbnails in here.
  float heroMode = smoothstep(0.78, 0.99, u_progress);
  // One flow-time unit per emission interval, shared with the field.
  float filmTime = u_time / ${ORB_EMISSION_INTERVAL_SECONDS.toFixed(3)};
  vec2 filmPoint = point - u_dragOffset * 0.14;
  // Advect a continuous field through the curved volume. Domain warping
  // stretches its contours, so folds grow, join and pinch off organically.
  // There are no separately translated or rotating ellipse primitives.
  vec2 curvedPoint = filmPoint / (0.72 + sphereDepth * 0.28);
  vec2 drift = vec2(filmTime * 0.17, -filmTime * 0.23);
  vec2 filmWarp = vec2(
    fbm(curvedPoint * 1.8 + drift),
    fbm(curvedPoint * 1.8 + drift + vec2(5.2, 1.7))
  ) - 0.5;
  float flowScale = 1.0 + 0.09 * sin(filmTime * 0.73);
  vec2 advected = curvedPoint * flowScale + filmWarp * 0.88;
  float broadFold = noise2d(advected * 2.35 + drift + vec2(2.1, 4.7));
  float foldDetail = noise2d(advected * 4.7 - drift * 0.37 + vec2(7.8, 3.1));
  float fluidField = broadFold * 0.78 + foldDetail * 0.22;
  // Convert the field into a distance-like contour for the existing film
  // shading. A bounded gradient keeps thickness stable at merging folds.
  float fieldSlope = length(vec2(dFdx(fluidField), dFdy(fluidField)))
    * minResolution * 0.5;
  float fluidThreshold = 0.68 + 0.035 * sin(filmTime * 0.91);
  float filmDistance = (fluidThreshold - fluidField) / clamp(fieldSlope, 1.0, 2.8);

  // The same flow deforms the lower meniscus and joins it to the interior;
  // a smooth union removes the sharp seams from the old min() composite.
  filmPoint += filmWarp * 0.22;
  float meniscusY = 0.70 - 0.53 * filmPoint.x * filmPoint.x
    + 0.045 * sin(filmPoint.x * 3.0 + filmTime * 0.6);
  float meniscus = abs(filmPoint.y - meniscusY) - 0.055;
  // Rounded ends instead of clipping a wave with vertical straight edges.
  meniscus = max(meniscus, length(vec2(filmPoint.x, (filmPoint.y - 0.55) * 0.3)) - 0.84);
  float join = max(0.10 - abs(filmDistance - meniscus), 0.0) / 0.10;
  filmDistance = min(filmDistance, meniscus) - join * join * 0.025;

  float filmAA = max(fwidth(filmDistance), 0.003);
  float filmBody = 1.0 - smoothstep(-filmAA, filmAA, filmDistance);
  // A broad interference palette with extra metallic stops. Smooth blends
  // keep the existing flow while avoiding a primary-RGB color cycle.
  float thickness = filmDistance * 18.0 + filmTime * 0.20
    + filmWarp.x * 1.6 + filmPoint.x * 0.5;
  const vec3 filmPalette[12] = vec3[12](
    vec3(0.035, 0.040, 0.052), // obsidian
    vec3(0.76, 0.80, 0.86),    // silver
    vec3(0.88, 0.63, 0.23),    // gold
    vec3(0.72, 0.35, 0.22),    // copper
    vec3(0.17, 0.66, 0.62),    // teal
    vec3(0.88, 0.80, 0.63),    // champagne
    vec3(0.47, 0.31, 0.66),    // amethyst
    vec3(0.75, 0.42, 0.55),    // rose
    vec3(0.12, 0.14, 0.19),    // graphite
    vec3(0.67, 0.75, 0.80),    // platinum
    vec3(0.26, 0.46, 0.75),    // sapphire
    vec3(0.82, 0.65, 0.34)     // pale gold
  );
  float palettePhase = fract(thickness * 0.40) * 12.0;
  int paletteIndex = int(floor(palettePhase));
  vec3 filmSpectrum = mix(filmPalette[paletteIndex],
    filmPalette[(paletteIndex + 1) % 12],
    smoothstep(0.0, 1.0, fract(palettePhase)));
  float fringe = gaussian(filmDistance - 0.010, 0.021);
  // Let interference color occupy the fold, with darker cores preserving
  // its thickness. Previously the spectrum was reduced to almost black.
  float colorFlow = 0.5 + 0.5 * sin(filmTime * 0.83 + fluidField * 8.0
    + filmPoint.y * 3.0);
  float deepFold = smoothstep(0.025, 0.12, -filmDistance);
  vec3 filmInk = (filmSpectrum * 0.82 + vec3(0.12))
    * (0.86 + colorFlow * 0.14) * (1.0 - deepFold * 0.20);
  vec3 heroColor = mix(vec3(0.992), filmSpectrum * 0.90 + 0.06, fringe * 0.94);
  heroColor = mix(heroColor, filmInk, filmBody);
  float foldedLight = gaussian(filmDistance + 0.023, 0.008);
  float foldDirection = 0.5 + 0.5 * sin(filmPoint.y * 17.0 + filmPoint.x * 9.0 + filmTime);
  heroColor = mix(heroColor, vec3(0.92, 0.95, 1.0), foldedLight * foldDirection * 0.85);

  // White studio reflection and a fine glass edge preserve the bright shell.
  float glassRim = gaussian(radius - 0.945, 0.016);
  float innerRim = gaussian(radius - 0.906, 0.010);
  heroColor = mix(heroColor, vec3(0.98, 0.99, 1.0), glassRim * 0.80);
  heroColor *= 1.0 - innerRim * 0.12;
  float softbox = exp(-dot((point - vec2(-0.32, -0.56)) / vec2(0.36, 0.17),
    (point - vec2(-0.32, -0.56)) / vec2(0.36, 0.17)));
  heroColor = mix(heroColor, vec3(1.0), softbox * 0.85);
  combinedColor = mix(combinedColor, heroColor, heroMode);
  combinedAlpha = mix(combinedAlpha, sphereMask, heroMode);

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

function createOrbRenderer(
  canvas: HTMLCanvasElement,
  sceneCanvasRef: RefObject<HTMLCanvasElement | null>,
): OrbRenderer | null {
  const gl = canvas.getContext("webgl2", {
    alpha: true,
    // The shader performs its own analytic edge feathering, so MSAA only
    // burns fill-rate for zero visual gain. Depth/stencil are unused by a
    // single fullscreen-triangle pass.
    antialias: false,
    depth: false,
    stencil: false,
    premultipliedAlpha: false,
    powerPreference: "low-power",
    desynchronized: true,
  });

  if (!gl) return null;

  let vertex: WebGLShader | null = null;
  let fragment: WebGLShader | null = null;
  let program: WebGLProgram | null = null;
  let buffer: WebGLBuffer | null = null;
  let sceneTexture: WebGLTexture | null = null;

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
    const sceneTextureUniform = gl.getUniformLocation(program, "u_sceneTexture");
    const sceneResolution = gl.getUniformLocation(program, "u_sceneResolution");
    const sceneBounds = gl.getUniformLocation(program, "u_sceneBounds");
    const sceneReady = gl.getUniformLocation(program, "u_sceneReady");

    if (
      position < 0 ||
      resolution === null ||
      time === null ||
      progress === null ||
      velocity === null ||
      activity === null ||
      pointer === null ||
      dragOrigin === null ||
      dragOffset === null ||
      sceneTextureUniform === null ||
      sceneResolution === null ||
      sceneBounds === null ||
      sceneReady === null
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

    sceneTexture = gl.createTexture();
    if (!sceneTexture) throw new Error("Unable to create the glass scene texture.");
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, sceneTexture);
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
      new Uint8Array([255, 255, 255, 0]),
    );

    // UNPACK_FLIP_Y is context state, not per-upload state. Set once.
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);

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

    // Cached CSS size, maintained by ResizeObserver. The previous loop called
    // getBoundingClientRect() every frame (a forced sync layout on the hot
    // path) and reallocated the backing store mid-animation whenever the orb
    // scaled. Now the loop reads cached values and only reallocates when the
    // rounded size actually changes.
    let cssWidth = canvas.clientWidth || 1;
    let cssHeight = canvas.clientHeight || 1;
    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      resizeObserver = new ResizeObserver((entries) => {
        const box = entries[0]?.contentRect;
        if (!box) return;
        if (box.width > 0) cssWidth = box.width;
        if (box.height > 0) cssHeight = box.height;
      });
      resizeObserver.observe(canvas);
    }

    // The environment texture is a full-canvas CPU->GPU upload. The previous
    // loop re-uploaded it at 60fps plus two getBoundingClientRect() calls per
    // frame. The lens integrates the env over a broad footprint, so a 30Hz
    // refresh is visually identical while halving upload + layout cost.
    let uploadTick = 0;
    let lastSceneW = 0;
    let lastSceneH = 0;
    let sceneIsReady = false;
    let inViewport = true;
    let staticRendered = false;
    let intersectionObserver: IntersectionObserver | null = null;

    const syncSceneUniforms = () => {
      const sceneCanvas = sceneCanvasRef.current;
      if (
        sceneCanvas
        && sceneCanvas.dataset.ready === "true"
        && sceneCanvas.width > 1
        && sceneCanvas.height > 1
      ) {
        const sceneRect = sceneCanvas.getBoundingClientRect();
        const orbRect = canvas.getBoundingClientRect();
        if (sceneRect.width <= 0 || sceneRect.height <= 0 || orbRect.width <= 0) {
          return;
        }
        const scenePixelRatio = sceneCanvas.width / sceneRect.width;
        // Give the hero a broad optical neighborhood. Its lower limb should
        // be able to gather the nearby bouquet, not just the empty pixels
        // immediately beneath the orb.
        const sceneBoundsWidth = orbRect.width * 2.55 * scenePixelRatio;
        const sceneBoundsHeight = orbRect.height * 3.10 * scenePixelRatio;
        const orbCenterX = (orbRect.left - sceneRect.left + orbRect.width * 0.5)
          * scenePixelRatio;
        const orbCenterY = (orbRect.top - sceneRect.top + orbRect.height * 0.5)
          * scenePixelRatio;
        // The field canvas already uses the browser's top-left image space;
        // leave it unflipped so the hero's lower limb samples the bouquet
        // above it instead of the empty page below.
        gl.texImage2D(
          gl.TEXTURE_2D,
          0,
          gl.RGBA,
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          sceneCanvas,
        );
        gl.uniform2f(sceneResolution, sceneCanvas.width, sceneCanvas.height);
        gl.uniform4f(
          sceneBounds,
          orbCenterX - sceneBoundsWidth * 0.5,
          orbCenterY - sceneBoundsHeight * 0.5,
          sceneBoundsWidth,
          sceneBoundsHeight,
        );
        gl.uniform1f(sceneReady, 1);
        lastSceneW = sceneCanvas.width;
        lastSceneH = sceneCanvas.height;
        sceneIsReady = true;
      } else if (!sceneIsReady) {
        // Uniforms persist on the program, so the fallback only needs to be
        // written once until a real scene arrives.
        gl.uniform2f(sceneResolution, 1, 1);
        gl.uniform4f(sceneBounds, 0, 0, 1, 1);
        gl.uniform1f(sceneReady, 0);
      }
    };

    const drawFrame = (now: number) => {
      if (!program) return;
      // The hero is smooth gradients + analytic edges: capping the backing
      // store at CSS pixels (DPR 1) quarters fragment work vs DPR 2 with no
      // perceptible change to the glass.
      const pixelRatio = 1;
      const width = Math.max(1, Math.round(cssWidth * pixelRatio));
      const height = Math.max(1, Math.round(cssHeight * pixelRatio));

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

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, sceneTexture);
      gl.uniform1i(sceneTextureUniform, 0);
      uploadTick += 1;
      const sceneCanvas = sceneCanvasRef.current;
      const sceneSizeChanged = !!sceneCanvas
        && (sceneCanvas.width !== lastSceneW || sceneCanvas.height !== lastSceneH);
      if (uploadTick % 2 === 0 || sceneSizeChanged || !sceneIsReady) {
        syncSceneUniforms();
      }

      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };

    const stopLoop = () => {
      if (frame !== null) {
        cancelAnimationFrame(frame);
        frame = null;
      }
    };

    const render = (now: number) => {
      frame = null;
      if (destroyed || !program || !inViewport) return;
      if (reducedMotion) {
        // A frozen clock means every frame is identical: render once per
        // state change instead of burning 60fps redrawing a still image.
        if (staticRendered) return;
        staticRendered = true;
        drawFrame(now);
        return;
      }
      drawFrame(now);
      frame = requestAnimationFrame(render);
    };

    const ensureLoop = () => {
      if (destroyed || frame !== null || !inViewport) return;
      frame = requestAnimationFrame(render);
    };

    const handleVisibility = () => {
      if (document.hidden) {
        stopLoop();
      } else {
        if (reducedMotion) staticRendered = false;
        ensureLoop();
      }
    };

    if (typeof IntersectionObserver !== "undefined") {
      intersectionObserver = new IntersectionObserver(
        (entries) => {
          inViewport = entries[0]?.isIntersecting ?? true;
          if (inViewport) {
            if (reducedMotion) staticRendered = false;
            ensureLoop();
          } else {
            stopLoop();
          }
        },
        { threshold: 0 },
      );
      intersectionObserver.observe(canvas);
    }
    document.addEventListener("visibilitychange", handleVisibility);

    frame = requestAnimationFrame(render);

    return {
      destroy() {
        if (destroyed) return;
        destroyed = true;
        stopLoop();
        document.removeEventListener("visibilitychange", handleVisibility);
        intersectionObserver?.disconnect();
        resizeObserver?.disconnect();
        if (sceneTexture) gl.deleteTexture(sceneTexture);
        if (buffer) gl.deleteBuffer(buffer);
        if (program) gl.deleteProgram(program);
        if (vertex) gl.deleteShader(vertex);
        if (fragment) gl.deleteShader(fragment);
      },
      setReducedMotion(reduced) {
        if (reduced === reducedMotion) return;
        reducedMotion = reduced;
        // Switching modes needs one frame to (freeze | resume) the clock.
        staticRendered = false;
        if (reduced) {
          stopLoop();
          ensureLoop();
        } else {
          ensureLoop();
        }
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
        if (reducedMotion) {
          // The static frame depends on state: re-render exactly once.
          staticRendered = false;
          ensureLoop();
        }
      },
    };
  } catch (error) {
    if (sceneTexture) gl.deleteTexture(sceneTexture);
    if (buffer) gl.deleteBuffer(buffer);
    if (program) gl.deleteProgram(program);
    if (vertex) gl.deleteShader(vertex);
    if (fragment) gl.deleteShader(fragment);
    console.warn("Liquid glass WebGL renderer unavailable.", error);
    return null;
  }
}

export default function LiquidGlassOrb({
  onEntryChange,
}: LiquidGlassOrbProps) {
  const rootRef = useRef<HTMLElement>(null);
  const orbRef = useRef<HTMLButtonElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sceneCanvasRef = useRef<HTMLCanvasElement>(null);
  const sceneCaptureRef = useRef<HTMLCanvasElement>(null);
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
  const entrySequenceTimerRef = useRef<number | null>(null);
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
  const [radiating, setRadiating] = useState(false);

  const cancelEntrySequence = useCallback(() => {
    if (entrySequenceTimerRef.current !== null) {
      window.clearTimeout(entrySequenceTimerRef.current);
      entrySequenceTimerRef.current = null;
    }
  }, []);

  const startEntrySequence = useCallback(() => {
    cancelEntrySequence();

    if (reducedMotionRef.current) {
      rendererRef.current?.setState({ progress: 1 });
      orbRef.current?.setAttribute("data-material-progress", "1.0000");
      onEntryChange?.(true);
      return;
    }

    // The field is already emitting when this timer starts. Keeping the
    // material below the shader's entered threshold until now prevents the
    // settle animation from revealing refractions before the first emission.
    entrySequenceTimerRef.current = window.setTimeout(() => {
      entrySequenceTimerRef.current = null;
      rendererRef.current?.setState({ progress: 1 });
      orbRef.current?.setAttribute("data-material-progress", "1.0000");
      onEntryChange?.(true);
    }, ENTRY_REFRACTION_DELAY_MS);
  }, [cancelEntrySequence, onEntryChange]);

  const commitOrb = useCallback(
    (
      nextCenterX: number,
      nextCenterY: number,
      options: {
        progress?: number;
        rendererProgress?: number;
        velocity?: number;
      } = {},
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
      // Keep the large resting orb and its swipe material unchanged. The
      // entered anchor first settles at 45% of the resting diameter, then
      // contracts to 40% of that entered size as a compact field anchor.
      let visualSize = size
        * (1 - nextProgress * 0.55)
        * (1 - smoothstep(0.78, 0.99, nextProgress) * 0.60);
      // The large mobile resting orb is intentionally allowed to continue
      // below the viewport. Reapplying the normal safety margin here would
      // pull its center upward and turn the reference's lower dome back into
      // a small, fully visible circle.
      const largeMobileOrb = viewportWidth <= 700 && viewportHeight > viewportWidth * 1.35;
      const visibleMargin = largeMobileOrb && nextProgress < 0.98
        ? 0
        : Math.max(34, visualSize * 0.16);
      const centerX = clamp(nextCenterX, visibleMargin, viewportWidth - visibleMargin);
      const centerY = clamp(nextCenterY, visibleMargin, viewportHeight - visibleMargin);

      if (options.progress === undefined) {
        nextProgress = clamp(
          Math.hypot(centerX - restCenterX, centerY - restCenterY) / range,
          0,
          1,
        );
        visualSize = size
          * (1 - nextProgress * 0.55)
          * (1 - smoothstep(0.78, 0.99, nextProgress) * 0.60);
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
      // Compositor-only positioning: left/top writes force sync layout on
      // every drag/snap frame, while translate3d composites without reflow.
      // The button's CSS origin is top:0/left:0, so this renders identically.
      if (!orb.dataset.positioned) {
        orb.style.left = "0px";
        orb.style.top = "0px";
        orb.dataset.positioned = "true";
      }
      orb.style.transform = `translate3d(${(centerX - visualSize * 0.5).toFixed(2)}px, ${(centerY - visualSize * 0.5).toFixed(2)}px, 0)`;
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
      const rendererProgress = options.rendererProgress ?? (
        !anchoredRef.current && nextProgress > ENTRY_MATERIAL_HOLD_PROGRESS
          ? ENTRY_MATERIAL_HOLD_PROGRESS
          : nextProgress
      );
      rendererRef.current?.setState({
        progress: rendererProgress,
        velocity,
        dragOffsetX,
        dragOffsetY,
      });
      orb.setAttribute("data-material-progress", rendererProgress.toFixed(4));
    },
    [],
  );

  const cancelSnap = useCallback(() => {
    if (snapFrameRef.current !== null) {
      cancelAnimationFrame(snapFrameRef.current);
      snapFrameRef.current = null;
    }
    cancelEntrySequence();
  }, [cancelEntrySequence]);

  const snapTo = useCallback(
    (nextAnchored: boolean) => {
      cancelSnap();
      const wasAnchored = anchoredRef.current;
      const entering = nextAnchored && !wasAnchored;
      anchoredRef.current = nextAnchored;
      setAnchored(nextAnchored);
      // Keep the live environment running while an already-entered hero is
      // dragged. Hiding it at pointer-down removed the very pixels the lens
      // needs for its blue dispersion response.
      setRadiating(nextAnchored && wasAnchored);

      const orb = orbRef.current;
      if (orb) {
        orb.setAttribute("aria-pressed", String(nextAnchored));
        orb.setAttribute(
          "aria-label",
          nextAnchored
            ? "Liquid glass orb is now the hero. Swipe it down to reset."
            : "Swipe the liquid glass orb up to enter.",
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
          rendererProgress: entering ? 1 : undefined,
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
        setRadiating(nextAnchored);
        if (entering) {
          onEntryChange?.(true);
        } else {
          onEntryChange?.(nextAnchored);
        }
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
            rendererProgress: entering
              ? ENTRY_MATERIAL_HOLD_PROGRESS
              : undefined,
            velocity: springVelocity,
          },
        );

        if (elapsed < 1) {
          snapFrameRef.current = requestAnimationFrame(animate);
        } else {
          snapFrameRef.current = null;
          commitOrb(destinationX, destinationY, {
            progress: destinationProgress,
            rendererProgress: entering
              ? ENTRY_MATERIAL_HOLD_PROGRESS
              : undefined,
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
          if (entering) {
            setRadiating(true);
          } else {
            setRadiating(nextAnchored);
            onEntryChange?.(nextAnchored);
          }
        }
      };

      snapFrameRef.current = requestAnimationFrame(animate);
    },
    [cancelSnap, commitOrb, onEntryChange],
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    const orb = orbRef.current;
    if (!canvas || !orb) return;

    const renderer = createOrbRenderer(canvas, sceneCaptureRef);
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
      const tallViewport = viewportHeight > viewportWidth * 1.35;
      const mobileViewport = viewportWidth <= 700;
      // The resting mobile state is a large, clipped soap bubble. Once the
      // swipe commits, the same bubble scales down to the compact centered
      // hero, matching the two distinct silhouettes in the reference.
      const size = tallViewport && mobileViewport
        ? Math.min(Math.max(viewportWidth * 1.08, 220), 720)
        : Math.min(Math.max(viewportWidth * 0.45, 180), 320);
      const visibleFraction = tallViewport
        ? mobileViewport ? 0.50 : 0.76
        : 0.43;
      const restY = Math.max(
        viewportHeight - size * visibleFraction,
        viewportHeight * (tallViewport ? 0.60 : 0.56),
      );
      const restCenterX = viewportWidth * 0.5;
      const restCenterY = restY + size * 0.5;
      const targetCenterX = viewportWidth * 0.5;
      // The entered orb is the persistent hero control, so its anchor is the
      // true vertical midpoint instead of drifting toward the bottom edge.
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
      cancelEntrySequence();
      motionPreference.removeEventListener("change", updateMotionPreference);
      window.removeEventListener("resize", updateLayout);
    };
  }, [cancelEntrySequence, cancelSnap, commitOrb]);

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
    if (!anchoredRef.current) {
      setRadiating(false);
    }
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
    const deltaX = event.clientX - dragRef.current.startPointerX;
    const deltaY = event.clientY - dragRef.current.startPointerY;
    const verticalThreshold = Math.max(24, Math.min(96, layoutRef.current.range * 0.14));
    const mostlyVertical = Math.abs(deltaY) >= Math.abs(deltaX) * 0.55;
    const isEnteringSwipe = !anchoredRef.current
      && deltaY < -verticalThreshold
      && mostlyVertical;
    const isResetSwipe = anchoredRef.current
      && deltaY > verticalThreshold
      && mostlyVertical;

    dragRef.current.pointerId = -1;
    delete event.currentTarget.dataset.dragging;

    if (wasTap) {
      rootRef.current?.style.setProperty("--drag-activity", "0");
      rendererRef.current?.setState({
        activity: 0,
        pointerX: 0,
        pointerY: 0,
        dragOriginX: 0,
        dragOriginY: 0,
      });
      if (anchoredRef.current) snapTo(true);
      return;
    }

    if (isEnteringSwipe || isResetSwipe) {
      snapTo(!anchoredRef.current);
    } else {
      snapTo(anchoredRef.current);
    }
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
    <section
      ref={rootRef}
      className={styles.scene}
      data-state={anchored ? "entered" : "resting"}
      aria-label="Interactive liquid glass orb hero"
    >
      <div className={styles.atmosphere} aria-hidden="true" />
      <header className={styles.headline} aria-hidden={anchored}>
        <h1 className="m-0 grid gap-[0.04em] sm:text-3xl tracking-tight font-semibold text-balance text-[#181a1e] 
        text-2xl">
          <span>I&apos;m Govi <br/> Good to see you :) </span>
        </h1>
      </header>
      <RadiatingOrbField
        active={radiating}
        anchorRef={orbRef}
        sceneCanvasRef={sceneCanvasRef}
        sceneCaptureRef={sceneCaptureRef}
        onFirstEmission={startEntrySequence}
      />

      <button
        ref={orbRef}
        className={styles.orbButton}
        type="button"
        aria-label="Swipe the liquid glass orb up to enter."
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
        <span className={styles.anchorPlus} aria-hidden="true">
          +
        </span>
        <span
          className={`${styles.orbHint} text-base text-center text-[rgba(0,0,0,0.54)] [text-shadow:0_1px_0_rgba(255,255,255,0.72)] max-[600px]:text-[clamp(16px,4.2vw,20px)]`}
          aria-hidden="true"
        >
          Swipe up to enter
        </span>
      </button>

      <p className="sr-only" aria-live="polite">
        {anchored ? "" : "Swipe the orb up to enter."}
      </p>
    </section>
  );
}
