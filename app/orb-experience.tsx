// "use client";

// import {
//   type KeyboardEvent as ReactKeyboardEvent,
//   type PointerEvent as ReactPointerEvent,
//   useCallback,
//   useEffect,
//   useRef,
//   useState,
// } from "react";

// import styles from "./orb-experience.module.css";

// type OrbLayout = {
//   restY: number;
//   targetY: number;
//   range: number;
//   size: number;
// };

// type GlassState = {
//   progress: number;
//   velocity: number;
//   activity: number;
//   pointerX: number;
//   pointerY: number;
// };

// type GlassRenderer = {
//   readonly backend: "webgl2";
//   destroy: () => void;
//   setReducedMotion: (reduced: boolean) => void;
//   setState: (state: Partial<GlassState>) => void;
// };

// type RendererStatus = "loading" | "webgl2" | "fallback";

// const VERTEX_SHADER = `#version 300 es
// in vec2 a_position;

// void main() {
//   gl_Position = vec4(a_position, 0.0, 1.0);
// }
// `;

// const FRAGMENT_SHADER = `#version 300 es
// precision highp float;

// out vec4 outColor;

// uniform vec2 u_resolution;
// uniform float u_time;
// uniform float u_progress;
// uniform float u_velocity;
// uniform float u_activity;
// uniform vec2 u_pointer;

// float liquidHash(vec2 point) {
//   point = fract(point * vec2(123.34, 456.21));
//   point += vec2(dot(point, point + vec2(45.32)));
//   return fract(point.x * point.y);
// }

// float liquidNoise(vec2 point) {
//   vec2 cell = floor(point);
//   vec2 local = fract(point);
//   local = local * local * (3.0 - 2.0 * local);

//   float a = liquidHash(cell);
//   float b = liquidHash(cell + vec2(1.0, 0.0));
//   float c = liquidHash(cell + vec2(0.0, 1.0));
//   float d = liquidHash(cell + vec2(1.0, 1.0));
//   return mix(mix(a, b, local.x), mix(c, d, local.x), local.y);
// }

// float liquidFbm(vec2 point) {
//   float value = 0.0;
//   float amplitude = 0.5;
//   float total = 0.0;

//   for (int octave = 0; octave < 6; octave += 1) {
//     value += liquidNoise(point) * amplitude;
//     total += amplitude;
//     point = vec2(
//       0.80 * point.x - 0.60 * point.y,
//       0.60 * point.x + 0.80 * point.y
//     ) * 2.03;
//     amplitude *= 0.5;
//   }

//   return value / total;
// }

// float liquidRidge(float value, float sharpness) {
//   return pow(clamp(1.0 - abs(value * 2.0 - 1.0), 0.0, 1.0), sharpness);
// }

// vec2 rotateLiquid(vec2 point, float angle) {
//   float sine = sin(angle);
//   float cosine = cos(angle);
//   return vec2(
//     cosine * point.x - sine * point.y,
//     sine * point.x + cosine * point.y
//   );
// }

// vec3 liquidPalette(float value) {
//   vec3 deep = vec3(0.19, 0.35, 0.52);
//   vec3 indigo = vec3(0.42, 0.70, 0.83);
//   vec3 violet = vec3(0.18, 0.78, 0.98);
//   vec3 magenta = vec3(0.62, 0.79, 1.0);
//   vec3 pearl = vec3(0.995, 1.0, 1.0);

//   vec3 color = mix(deep, indigo, smoothstep(0.08, 0.34, value));
//   color = mix(color, violet, smoothstep(0.27, 0.57, value));
//   color = mix(color, magenta, smoothstep(0.48, 0.76, value));
//   color = mix(color, pearl, smoothstep(0.72, 0.98, value));
//   return color;
// }

// vec3 fluidColor(vec2 point, float time, float motion, vec2 pointer) {
//   float distanceFromCenter = length(point);
//   float activity = clamp(u_activity + abs(u_velocity) * 0.35, 0.0, 1.0);
//   float scale = 1.08 + u_progress * 0.16;
//   float twist = time * (0.055 + activity * 0.024)
//     + distanceFromCenter * (0.72 + u_progress * 0.14)
//     + sin(time * 0.31 + distanceFromCenter * 4.0) * 0.08;

//   vec2 q = rotateLiquid(point * scale + pointer * 0.085, twist);
//   float low = liquidFbm(q * 1.18 + vec2(time * 0.068, -time * 0.105));
//   float cross = liquidFbm(
//     rotateLiquid(q, -1.12) * 1.52
//       + vec2(-time * 0.094, time * 0.042)
//       + vec2(low * 1.35, -low * 0.72)
//   );
//   vec2 warped = q + vec2(low - 0.5, cross - 0.5) * (0.30 + activity * 0.16);
//   float melt = liquidFbm(
//     warped * 1.34 + vec2(cross * 1.48, low * 1.12)
//       + vec2(time * 0.022, -time * 0.026)
//   );
//   float detail = liquidFbm(
//     warped * (2.05 + u_progress * 0.72)
//       + vec2(-2.1, time * 0.052)
//   );
//   float veins = liquidRidge(detail, 0.82 + activity * 0.54);
//   float heat = clamp(
//     melt * (0.72 - u_progress * 0.10)
//       + veins * (0.32 + activity * 0.20)
//       + low * 0.10,
//     0.0,
//     1.0
//   );

//   vec3 color = liquidPalette(heat);
//   float darkFold = smoothstep(0.22, 0.48, 1.0 - melt)
//     * (0.38 + (1.0 - veins) * 0.42);
//   float hotFold = pow(clamp(veins, 0.0, 1.0), 2.5);
//   color *= 1.0 - darkFold * 0.30;
//   color = mix(color, vec3(0.82, 0.98, 1.0), hotFold * 0.34);
//   color += vec3(0.08, 0.26, 0.42) * pow(1.0 - melt, 3.0) * 0.16;

//   float slowPulse = 0.94 + 0.06 * sin(time * 0.44 + melt * 5.0);
//   return color * slowPulse * (0.76 + motion * 0.08);
// }

// void main() {
//   vec2 uv = gl_FragCoord.xy / u_resolution;
//   vec2 point = vec2(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0);
//   float radius = length(point);

//   if (radius > 1.025) {
//     discard;
//   }

//   float sphereZ = sqrt(max(1.0 - min(radius * radius, 1.0), 0.0));
//   vec3 normal = normalize(vec3(point, sphereZ));
//   float motion = clamp(abs(u_velocity) * 0.72 + u_activity * 0.42, 0.0, 1.0);
//   float time = u_time * (0.72 + motion * 0.42);
//   vec3 fluid = fluidColor(point + normal.xy * 0.04, time, motion, u_pointer);

//   float facing = max(normal.z, 0.0);
//   float fresnel = pow(1.0 - facing, 2.65);
//   float rim = smoothstep(0.72, 1.0, radius);
//   float topGlint = exp(-0.5 * dot(
//     (point - vec2(-0.30, 0.66)) / vec2(0.34, 0.12),
//     (point - vec2(-0.30, 0.66)) / vec2(0.34, 0.12)
//   ));
//   float smallGlint = exp(-0.5 * dot(
//     (point - vec2(-0.52, 0.76)) / vec2(0.12, 0.055),
//     (point - vec2(-0.52, 0.76)) / vec2(0.12, 0.055)
//   ));
//   float rightReflection = exp(-0.5 * dot(
//     (point - vec2(0.76, 0.04)) / vec2(0.12, 0.46),
//     (point - vec2(0.76, 0.04)) / vec2(0.12, 0.46)
//   ));

//   vec3 coolEdge = vec3(0.40, 0.90, 1.0);
//   vec3 violetEdge = vec3(0.56, 0.70, 1.0);
//   vec3 warmEdge = vec3(0.98, 1.0, 1.0);
//   vec3 edgeColor = mix(
//     mix(violetEdge, coolEdge, smoothstep(-0.88, 0.16, point.x)),
//     warmEdge,
//     smoothstep(0.24, 0.96, point.y) * 0.18
//   );

//   float keyLight = pow(max(dot(normal, normalize(vec3(-0.48, 0.62, 0.92))), 0.0), 3.2);
//   float fillLight = pow(max(dot(normal, normalize(vec3(0.70, -0.34, 0.63))), 0.0), 4.0);
//   float shellAlpha = rim * (0.18 + fresnel * 0.42);
//   float highlightAlpha = topGlint * 0.78 + smallGlint * 0.54 + rightReflection * 0.13;
//   float bodyAlpha = 0.92 + sphereZ * 0.055;
//   float silhouette = 1.0 - smoothstep(0.97, 1.03, radius);
//   float alpha = clamp((bodyAlpha + shellAlpha + highlightAlpha * 0.32) * silhouette, 0.0, 0.99);

//   vec3 color = fluid * (0.78 + sphereZ * 0.28);
//   color = mix(color, color + vec3(0.22, 0.03, 0.32), keyLight * (0.16 + motion * 0.12));
//   color = mix(color, color + vec3(0.05, 0.04, 0.16), fillLight * 0.12);
//   color = mix(color, edgeColor, shellAlpha * 0.42);
//   color += vec3(1.0) * topGlint * 0.88;
//   color += vec3(1.0, 0.84, 0.98) * smallGlint * 0.58;
//   color += vec3(0.06, 0.14, 0.28) * rightReflection * 0.34;
//   color = clamp(color, vec3(0.0), vec3(1.35));
//   outColor = vec4(color, alpha);
// }
// `;

// const clamp = (value: number, min: number, max: number) =>
//   Math.min(Math.max(value, min), max);

// function compileShader(
//   gl: WebGL2RenderingContext,
//   type: number,
//   source: string,
// ) {
//   const shader = gl.createShader(type);
//   if (!shader) throw new Error("Unable to create a liquid-glass shader.");

//   gl.shaderSource(shader, source);
//   gl.compileShader(shader);
//   if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
//     const message = gl.getShaderInfoLog(shader) ?? "Unknown liquid-glass shader error.";
//     gl.deleteShader(shader);
//     throw new Error(message);
//   }

//   return shader;
// }

// function createLiquidGlassRenderer(
//   canvas: HTMLCanvasElement,
//   onStatus: (status: RendererStatus) => void,
// ): GlassRenderer | null {
//   const gl = canvas.getContext("webgl2", {
//     alpha: true,
//     antialias: true,
//     premultipliedAlpha: false,
//   });

//   if (!gl) {
//     onStatus("fallback");
//     return null;
//   }

//   let vertex: WebGLShader | null = null;
//   let fragment: WebGLShader | null = null;
//   let program: WebGLProgram | null = null;
//   let buffer: WebGLBuffer | null = null;

//   try {
//     vertex = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER);
//     fragment = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
//     program = gl.createProgram();
//     if (!program) throw new Error("Unable to create the liquid-glass program.");

//     gl.attachShader(program, vertex);
//     gl.attachShader(program, fragment);
//     gl.linkProgram(program);
//     if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
//       throw new Error(gl.getProgramInfoLog(program) ?? "Unable to link the liquid-glass program.");
//     }

//     const position = gl.getAttribLocation(program, "a_position");
//     const resolution = gl.getUniformLocation(program, "u_resolution");
//     const time = gl.getUniformLocation(program, "u_time");
//     const progress = gl.getUniformLocation(program, "u_progress");
//     const velocity = gl.getUniformLocation(program, "u_velocity");
//     const activity = gl.getUniformLocation(program, "u_activity");
//     const pointer = gl.getUniformLocation(program, "u_pointer");

//     if (
//       position < 0 ||
//       resolution === null ||
//       time === null ||
//       progress === null ||
//       velocity === null ||
//       activity === null ||
//       pointer === null
//     ) {
//       throw new Error("The liquid-glass program is missing a required input.");
//     }

//     buffer = gl.createBuffer();
//     if (!buffer) throw new Error("Unable to create the liquid-glass geometry.");

//     gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
//     gl.bufferData(
//       gl.ARRAY_BUFFER,
//       new Float32Array([-1, -1, 3, -1, -1, 3]),
//       gl.STATIC_DRAW,
//     );
//     gl.useProgram(program);
//     gl.enableVertexAttribArray(position);
//     gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
//     gl.disable(gl.DEPTH_TEST);
//     gl.enable(gl.BLEND);
//     gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

//     let state: GlassState = {
//       progress: 0,
//       velocity: 0,
//       activity: 0.18,
//       pointerX: 0,
//       pointerY: 0,
//     };
//     let reducedMotion = false;
//     let destroyed = false;
//     let frame: number | null = null;
//     const startedAt = performance.now();

//     const render = (now: number) => {
//       if (destroyed || !program) return;

//       const rect = canvas.getBoundingClientRect();
//       const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
//       const width = Math.max(1, Math.round(rect.width * pixelRatio));
//       const height = Math.max(1, Math.round(rect.height * pixelRatio));

//       if (canvas.width !== width || canvas.height !== height) {
//         canvas.width = width;
//         canvas.height = height;
//       }

//       gl.viewport(0, 0, width, height);
//       gl.clearColor(0, 0, 0, 0);
//       gl.clear(gl.COLOR_BUFFER_BIT);
//       gl.useProgram(program);
//       gl.uniform2f(resolution, width, height);
//       gl.uniform1f(time, reducedMotion ? 0 : (now - startedAt) / 1000);
//       gl.uniform1f(progress, state.progress);
//       gl.uniform1f(velocity, state.velocity);
//       gl.uniform1f(activity, state.activity);
//       gl.uniform2f(pointer, state.pointerX, state.pointerY);
//       gl.drawArrays(gl.TRIANGLES, 0, 3);

//       frame = requestAnimationFrame(render);
//     };

//     frame = requestAnimationFrame(render);
//     onStatus("webgl2");

//     return {
//       backend: "webgl2",
//       destroy() {
//         if (destroyed) return;
//         destroyed = true;
//         if (frame !== null) cancelAnimationFrame(frame);
//         if (buffer) gl.deleteBuffer(buffer);
//         if (program) gl.deleteProgram(program);
//         canvas.width = 1;
//         canvas.height = 1;
//       },
//       setReducedMotion(reduced) {
//         reducedMotion = reduced;
//       },
//       setState(next) {
//         state = {
//           ...state,
//           ...next,
//           progress: clamp(next.progress ?? state.progress, 0, 1),
//           velocity: clamp(next.velocity ?? state.velocity, -1, 1),
//           activity: clamp(next.activity ?? state.activity, 0, 1),
//           pointerX: clamp(next.pointerX ?? state.pointerX, -1, 1),
//           pointerY: clamp(next.pointerY ?? state.pointerY, -1, 1),
//         };
//       },
//     };
//   } catch (error) {
//     if (buffer) gl.deleteBuffer(buffer);
//     if (program) gl.deleteProgram(program);
//     if (vertex) gl.deleteShader(vertex);
//     if (fragment) gl.deleteShader(fragment);
//     console.warn("Liquid-glass orb renderer unavailable.", error);
//     onStatus("fallback");
//     return null;
//   }
// }

// export default function OrbExperience() {
//   const rootRef = useRef<HTMLElement>(null);
//   const orbRef = useRef<HTMLButtonElement>(null);
//   const canvasRef = useRef<HTMLCanvasElement>(null);
//   const rendererRef = useRef<GlassRenderer | null>(null);
//   const snapFrameRef = useRef<number | null>(null);
//   const reducedMotionRef = useRef(false);
//   const anchoredRef = useRef(false);
//   const layoutRef = useRef<OrbLayout>({ restY: 0, targetY: 0, range: 1, size: 0 });
//   const yRef = useRef(0);
//   const progressRef = useRef(0);
//   const velocityRef = useRef(0);
//   const lastYRef = useRef(0);
//   const dragRef = useRef({
//     pointerId: -1,
//     startPointerY: 0,
//     startOrbY: 0,
//     travelled: 0,
//   });
//   const [anchored, setAnchored] = useState(false);
//   const [rendererStatus, setRendererStatus] = useState<RendererStatus>("loading");

//   const updateRenderer = useCallback((state: Partial<GlassState>) => {
//     rendererRef.current?.setState(state);
//   }, []);

//   const commitOrb = useCallback((nextY: number, velocityOverride?: number) => {
//     const root = rootRef.current;
//     const orb = orbRef.current;
//     if (!root || !orb) return;

//     const { restY, targetY, range, size } = layoutRef.current;
//     const y = clamp(nextY, targetY, restY);
//     const progress = clamp((restY - y) / range, 0, 1);
//     const delta = lastYRef.current - y;
//     const estimatedVelocity = clamp(delta / (range * 0.42), -1, 1);
//     const visualSize = size * (1 - progress * 0.10);
//     const velocity = clamp(
//       velocityOverride ?? velocityRef.current * 0.78 + estimatedVelocity * 0.22,
//       -1,
//       1,
//     );

//     velocityRef.current = velocity;
//     yRef.current = y;
//     progressRef.current = progress;
//     lastYRef.current = y;
//     orb.style.top = `${y}px`;
//     orb.style.width = `${visualSize}px`;
//     root.style.setProperty("--pull-progress", progress.toFixed(4));
//     root.style.setProperty("--pull-velocity", velocity.toFixed(4));
//     updateRenderer({ progress, velocity });
//   }, [updateRenderer]);

//   const cancelSnap = useCallback(() => {
//     if (snapFrameRef.current !== null) {
//       cancelAnimationFrame(snapFrameRef.current);
//       snapFrameRef.current = null;
//     }
//   }, []);

//   const snapTo = useCallback(
//     (nextAnchored: boolean) => {
//       cancelSnap();
//       anchoredRef.current = nextAnchored;
//       setAnchored(nextAnchored);

//       const orb = orbRef.current;
//       if (orb) {
//         orb.setAttribute("aria-pressed", String(nextAnchored));
//         orb.setAttribute(
//           "aria-label",
//           nextAnchored
//             ? "Govi revealed. Drag the liquid glass orb down to reset."
//             : "Drag the liquid glass orb up to reveal Govi.",
//         );
//       }

//       const destination = nextAnchored
//         ? layoutRef.current.targetY
//         : layoutRef.current.restY;
//       const startY = yRef.current;

//       if (reducedMotionRef.current) {
//         commitOrb(destination, 0);
//         updateRenderer({ activity: 0.18 });
//         return;
//       }

//       const startedAt = performance.now();
//       const duration = 780;

//       const animate = (now: number) => {
//         const elapsed = clamp((now - startedAt) / duration, 0, 1);
//         const eased = 1 - Math.pow(1 - elapsed, 4);
//         const springVelocity =
//           Math.sin(elapsed * Math.PI * 2.15) * (1 - elapsed) * (nextAnchored ? 0.72 : -0.72);

//         commitOrb(startY + (destination - startY) * eased, springVelocity);

//         if (elapsed < 1) {
//           snapFrameRef.current = requestAnimationFrame(animate);
//         } else {
//           snapFrameRef.current = null;
//           commitOrb(destination, 0);
//           updateRenderer({ activity: 0.18 });
//         }
//       };

//       updateRenderer({ activity: 1 });
//       snapFrameRef.current = requestAnimationFrame(animate);
//     }, [cancelSnap, commitOrb, updateRenderer],
//   );

//   useEffect(() => {
//     const canvas = canvasRef.current;
//     if (!canvas) return;

//     const renderer = createLiquidGlassRenderer(canvas, setRendererStatus);
//     rendererRef.current = renderer;

//     return () => {
//       renderer?.destroy();
//       rendererRef.current = null;
//     };
//   }, []);

//   useEffect(() => {
//     const root = rootRef.current;
//     const orb = orbRef.current;
//     if (!root || !orb) return;

//     const media = window.matchMedia("(prefers-reduced-motion: reduce)");
//     const updateMotionPreference = () => {
//       reducedMotionRef.current = media.matches;
//       rendererRef.current?.setReducedMotion(media.matches);
//     };

//     const updateLayout = () => {
//       orb.style.removeProperty("width");
//       const size = orb.offsetWidth;
//       const restY = window.innerHeight + size * 0.20;
//       const targetY = window.innerHeight * 0.48;
//       const range = Math.max(restY - targetY, 1);

//       layoutRef.current = { restY, targetY, range, size };
//       commitOrb(anchoredRef.current ? targetY : restY, 0);
//     };

//     updateMotionPreference();
//     updateLayout();
//     media.addEventListener("change", updateMotionPreference);
//     window.addEventListener("resize", updateLayout);

//     return () => {
//       cancelSnap();
//       media.removeEventListener("change", updateMotionPreference);
//       window.removeEventListener("resize", updateLayout);
//     };
//   }, [cancelSnap, commitOrb]);

//   const updatePointer = (event: ReactPointerEvent<HTMLButtonElement>) => {
//     const rect = event.currentTarget.getBoundingClientRect();
//     updateRenderer({
//       pointerX: clamp(((event.clientX - rect.left) / rect.width) * 2 - 1, -1, 1),
//       pointerY: clamp(((event.clientY - rect.top) / rect.height) * 2 - 1, -1, 1),
//     });
//   };

//   const handlePointerDown = (event: ReactPointerEvent<HTMLButtonElement>) => {
//     if (event.button !== 0) return;

//     cancelSnap();
//     updatePointer(event);
//     updateRenderer({ activity: 1 });
//     event.currentTarget.setPointerCapture(event.pointerId);
//     event.currentTarget.dataset.dragging = "true";
//     dragRef.current = {
//       pointerId: event.pointerId,
//       startPointerY: event.clientY,
//       startOrbY: yRef.current,
//       travelled: 0,
//     };
//     lastYRef.current = yRef.current;
//   };

//   const handlePointerMove = (event: ReactPointerEvent<HTMLButtonElement>) => {
//     if (dragRef.current.pointerId !== event.pointerId) return;

//     updatePointer(event);
//     const delta = event.clientY - dragRef.current.startPointerY;
//     dragRef.current.travelled = Math.max(dragRef.current.travelled, Math.abs(delta));
//     updateRenderer({ activity: 1 });
//     commitOrb(dragRef.current.startOrbY + delta);
//   };

//   const finishDrag = (event: ReactPointerEvent<HTMLButtonElement>) => {
//     if (dragRef.current.pointerId !== event.pointerId) return;

//     if (event.currentTarget.hasPointerCapture(event.pointerId)) {
//       event.currentTarget.releasePointerCapture(event.pointerId);
//     }

//     const wasTap = dragRef.current.travelled < 8;
//     const { restY, range } = layoutRef.current;
//     const progress = clamp((restY - yRef.current) / range, 0, 1);

//     dragRef.current.pointerId = -1;
//     delete event.currentTarget.dataset.dragging;
//     snapTo(wasTap ? !anchoredRef.current : progress >= 0.45);
//   };

//   const handlePointerCancel = (event: ReactPointerEvent<HTMLButtonElement>) => {
//     if (dragRef.current.pointerId !== event.pointerId) return;

//     dragRef.current.pointerId = -1;
//     delete event.currentTarget.dataset.dragging;
//     snapTo(anchoredRef.current);
//   };

//   const handlePointerLeave = () => {
//     updateRenderer({ pointerX: 0, pointerY: 0 });
//   };

//   const handleKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
//     if (event.key !== "Enter" && event.key !== " ") return;

//     event.preventDefault();
//     updateRenderer({ activity: 1 });
//     snapTo(!anchoredRef.current);
//   };

//   return (
//     <section
//       ref={rootRef}
//       className={styles.experience}
//       data-backend={rendererStatus}
//       data-anchored={anchored ? "true" : "false"}
//       aria-label="Interactive liquid glass orb"
//     >
//       <div className={styles.backdrop} aria-hidden="true" />
//       <div className={styles.backdropGlow} aria-hidden="true" />

//       <div className={styles.message}>
//         <p className={styles.eyebrow}>INTERACTIVE STUDY · 01</p>
//         <h1>A new era of software is here.</h1>
//         <p className={styles.messageNote}>
//           A small experiment in light, motion, and the feeling of something becoming
//           tangible.
//         </p>
//       </div>

//       <p className={styles.revealNote} aria-live="polite">
//         {anchored ? "Govi revealed · drag down to reset" : "Drag the orb up to enter"}
//       </p>

//       <button
//         ref={orbRef}
//         type="button"
//         className={styles.orb}
//         aria-label="Drag the liquid glass orb up to reveal Govi."
//         aria-pressed={anchored}
//         onPointerDown={handlePointerDown}
//         onPointerMove={handlePointerMove}
//         onPointerUp={finishDrag}
//         onPointerCancel={handlePointerCancel}
//         onPointerLeave={handlePointerLeave}
//         onKeyDown={handleKeyDown}
//       >
//         <span className={styles.orbLens} aria-hidden="true" />
//         <canvas ref={canvasRef} className={styles.orbCanvas} aria-hidden="true" />
//         <span className={styles.orbSpecular} aria-hidden="true" />
//         <span className={styles.orbWord} aria-hidden={!anchored}>
//           Govi
//         </span>
//       </button>

//     </section>
//   );
// }
