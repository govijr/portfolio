"use client";

import {
  type PointerEvent as ReactPointerEvent,
  type WheelEvent as ReactWheelEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import Link from "next/link";

import styles from "./AtelierExperience.module.css";

type ViewPreset = "front" | "quarter" | "side" | "back";
type Material = "pearl" | "noir";

const VIEW_PRESETS: Array<{ id: ViewPreset; label: string }> = [
  { id: "front", label: "Front" },
  { id: "quarter", label: "Quarter" },
  { id: "side", label: "Side" },
  { id: "back", label: "Back" },
];

const MATERIALS: Array<{ id: Material; label: string; swatch: string }> = [
  { id: "pearl", label: "Pearl", swatch: "#f4eee2" },
  { id: "noir", label: "Noir", swatch: "#1d1c22" },
];

type Renderer = {
  destroy: () => void;
  orbit: (deltaX: number, deltaY: number) => void;
  setMaterial: (material: Material) => void;
  setPlaying: (playing: boolean) => void;
  setView: (view: ViewPreset) => void;
  setZoom: (zoom: number) => void;
};

type Vec3 = [number, number, number];

type Ring = {
  y: number;
  rx: number;
  rz: number;
};

type MeshData = {
  indices: Uint16Array;
  normals: Float32Array;
  positions: Float32Array;
};

type GpuMesh = MeshData & {
  indexBuffer: WebGLBuffer;
  normalBuffer: WebGLBuffer;
  positionBuffer: WebGLBuffer;
};

const VIEW_ANGLES: Record<ViewPreset, number> = {
  front: 0,
  quarter: 0.66,
  side: 1.58,
  back: Math.PI,
};

const VERTEX_SHADER = `#version 300 es
in vec3 a_position;
in vec3 a_normal;

uniform mat4 u_viewProjection;
uniform vec3 u_offset;

flat out vec3 v_normal;
out vec3 v_worldPosition;

void main() {
  vec3 worldPosition = a_position + u_offset;
  v_worldPosition = worldPosition;
  v_normal = normalize(a_normal);
  gl_Position = u_viewProjection * vec4(worldPosition, 1.0);
}
`;

const FRAGMENT_SHADER = `#version 300 es
precision highp float;

flat in vec3 v_normal;
in vec3 v_worldPosition;

uniform vec3 u_baseColor;
uniform vec3 u_cameraPosition;
uniform float u_kind;
uniform float u_time;

out vec4 outColor;

void main() {
  vec3 normal = normalize(v_normal);
  vec3 viewDirection = normalize(u_cameraPosition - v_worldPosition);
  vec3 warmLight = normalize(vec3(-0.55, 0.88, 0.52));
  vec3 coolLight = normalize(vec3(0.70, 0.32, -0.42));

  float warmDiffuse = max(dot(normal, warmLight), 0.0);
  float coolDiffuse = max(dot(normal, coolLight), 0.0);
  float wrap = max(dot(normal, normalize(vec3(0.0, 0.32, 1.0))) * 0.5 + 0.5, 0.0);
  float fresnel = pow(1.0 - max(dot(normal, viewDirection), 0.0), 2.2);
  vec3 halfVector = normalize(warmLight + viewDirection);
  float highlight = pow(max(dot(normal, halfVector), 0.0), mix(18.0, 46.0, u_kind));

  vec3 color = u_baseColor * (0.48 + warmDiffuse * 0.42 + coolDiffuse * 0.15 + wrap * 0.18);
  color += vec3(1.0, 0.48, 0.30) * warmDiffuse * 0.055;
  color += vec3(0.55, 0.72, 1.0) * coolDiffuse * 0.075;
  color += vec3(1.0, 0.94, 0.78) * highlight * mix(0.20, 0.38, u_kind);
  color += vec3(0.90, 0.62, 0.48) * fresnel * mix(0.035, 0.12, u_kind);

  float shimmer = 0.5 + 0.5 * sin(v_worldPosition.y * 5.2 + u_time * 0.45);
  color += u_baseColor * shimmer * 0.018 * u_kind;

  outColor = vec4(pow(max(color, vec3(0.0)), vec3(0.92)), 1.0);
}
`;

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

function lerp(from: number, to: number, amount: number) {
  return from + (to - from) * amount;
}

function normalizeVector(vector: Vec3): Vec3 {
  const length = Math.hypot(vector[0], vector[1], vector[2]) || 1;
  return [vector[0] / length, vector[1] / length, vector[2] / length];
}

function subtractVectors(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function crossVectors(a: Vec3, b: Vec3): Vec3 {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function identityMatrix(): Float32Array {
  return new Float32Array([
    1, 0, 0, 0,
    0, 1, 0, 0,
    0, 0, 1, 0,
    0, 0, 0, 1,
  ]);
}

function multiplyMatrices(a: Float32Array, b: Float32Array): Float32Array {
  const result = new Float32Array(16);
  for (let column = 0; column < 4; column += 1) {
    for (let row = 0; row < 4; row += 1) {
      result[column * 4 + row] =
        a[row] * b[column * 4] +
        a[4 + row] * b[column * 4 + 1] +
        a[8 + row] * b[column * 4 + 2] +
        a[12 + row] * b[column * 4 + 3];
    }
  }
  return result;
}

function perspectiveMatrix(
  fieldOfView: number,
  aspect: number,
  near: number,
  far: number,
): Float32Array {
  const result = new Float32Array(16);
  const f = 1 / Math.tan(fieldOfView / 2);
  result[0] = f / aspect;
  result[5] = f;
  result[10] = (far + near) / (near - far);
  result[11] = -1;
  result[14] = (2 * far * near) / (near - far);
  return result;
}

function lookAtMatrix(eye: Vec3, target: Vec3, up: Vec3): Float32Array {
  const zAxis = normalizeVector(subtractVectors(eye, target));
  const xAxis = normalizeVector(crossVectors(up, zAxis));
  const yAxis = crossVectors(zAxis, xAxis);
  const result = identityMatrix();

  result[0] = xAxis[0];
  result[1] = yAxis[0];
  result[2] = zAxis[0];
  result[4] = xAxis[1];
  result[5] = yAxis[1];
  result[6] = zAxis[1];
  result[8] = xAxis[2];
  result[9] = yAxis[2];
  result[10] = zAxis[2];
  result[12] = -xAxis[0] * eye[0] - xAxis[1] * eye[1] - xAxis[2] * eye[2];
  result[13] = -yAxis[0] * eye[0] - yAxis[1] * eye[1] - yAxis[2] * eye[2];
  result[14] = -zAxis[0] * eye[0] - zAxis[1] * eye[1] - zAxis[2] * eye[2];
  return result;
}

function createLatheMesh(rings: Ring[], segments: number): MeshData {
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];

  for (let ringIndex = 0; ringIndex < rings.length; ringIndex += 1) {
    const ring = rings[ringIndex];
    const previous = rings[Math.max(0, ringIndex - 1)];
    const next = rings[Math.min(rings.length - 1, ringIndex + 1)];
    const slopeX = (next.rx - previous.rx) / Math.max(next.y - previous.y, 0.001);
    const slopeZ = (next.rz - previous.rz) / Math.max(next.y - previous.y, 0.001);

    for (let segment = 0; segment <= segments; segment += 1) {
      const theta = (segment / segments) * Math.PI * 2;
      const cosTheta = Math.cos(theta);
      const sinTheta = Math.sin(theta);
      const position: Vec3 = [ring.rx * cosTheta, ring.y, ring.rz * sinTheta];
      const normal = normalizeVector([
        cosTheta - slopeX * 0.14,
        0.28,
        sinTheta - slopeZ * 0.14,
      ]);
      positions.push(...position);
      normals.push(...normal);
    }
  }

  for (let ringIndex = 0; ringIndex < rings.length - 1; ringIndex += 1) {
    for (let segment = 0; segment < segments; segment += 1) {
      const current = ringIndex * (segments + 1) + segment;
      const next = current + segments + 1;
      indices.push(current, next, current + 1, current + 1, next, next + 1);
    }
  }

  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    indices: new Uint16Array(indices),
  };
}

function createPanelMesh(
  rings: Ring[],
  segments: number,
  centerAngle: number,
  topHalfAngle: number,
  bottomHalfAngle: number,
): MeshData {
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];

  for (let ringIndex = 0; ringIndex < rings.length; ringIndex += 1) {
    const ring = rings[ringIndex];
    const progress = ringIndex / Math.max(rings.length - 1, 1);
    const halfAngle = lerp(topHalfAngle, bottomHalfAngle, progress);
    const startAngle = centerAngle - halfAngle;

    for (let segment = 0; segment <= segments; segment += 1) {
      const theta = startAngle + (segment / segments) * halfAngle * 2;
      const cosTheta = Math.cos(theta);
      const sinTheta = Math.sin(theta);
      const position: Vec3 = [ring.rx * cosTheta, ring.y, ring.rz * sinTheta];
      const normal = normalizeVector([cosTheta, 0.22, sinTheta]);
      positions.push(...position);
      normals.push(...normal);
    }
  }

  for (let ringIndex = 0; ringIndex < rings.length - 1; ringIndex += 1) {
    for (let segment = 0; segment < segments; segment += 1) {
      const current = ringIndex * (segments + 1) + segment;
      const next = current + segments + 1;
      indices.push(current, next, current + 1, current + 1, next, next + 1);
    }
  }

  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    indices: new Uint16Array(indices),
  };
}

function createTorusMesh(
  majorRadius: number,
  tubeRadius: number,
  y: number,
  majorSegments: number,
  tubeSegments: number,
): MeshData {
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];

  for (let major = 0; major <= majorSegments; major += 1) {
    const majorAngle = (major / majorSegments) * Math.PI * 2;
    const majorCos = Math.cos(majorAngle);
    const majorSin = Math.sin(majorAngle);

    for (let tube = 0; tube <= tubeSegments; tube += 1) {
      const tubeAngle = (tube / tubeSegments) * Math.PI * 2;
      const tubeCos = Math.cos(tubeAngle);
      const tubeSin = Math.sin(tubeAngle);
      const radius = majorRadius + tubeRadius * tubeCos;
      positions.push(radius * majorCos, y + tubeRadius * tubeSin, radius * majorSin);
      normals.push(tubeCos * majorCos, tubeSin, tubeCos * majorSin);
    }
  }

  for (let major = 0; major < majorSegments; major += 1) {
    for (let tube = 0; tube < tubeSegments; tube += 1) {
      const current = major * (tubeSegments + 1) + tube;
      const next = current + tubeSegments + 1;
      indices.push(current, next, current + 1, current + 1, next, next + 1);
    }
  }

  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    indices: new Uint16Array(indices),
  };
}

function compileShader(
  gl: WebGL2RenderingContext,
  type: number,
  source: string,
): WebGLShader {
  const shader = gl.createShader(type);
  if (!shader) throw new Error("Unable to create shader");
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(shader) ?? "unknown shader error";
    gl.deleteShader(shader);
    throw new Error(info);
  }
  return shader;
}

function createProgram(gl: WebGL2RenderingContext): WebGLProgram {
  const program = gl.createProgram();
  if (!program) throw new Error("Unable to create WebGL program");
  const vertexShader = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER);
  const fragmentShader = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
  gl.attachShader(program, vertexShader);
  gl.attachShader(program, fragmentShader);
  gl.linkProgram(program);
  gl.deleteShader(vertexShader);
  gl.deleteShader(fragmentShader);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const info = gl.getProgramInfoLog(program) ?? "unknown program error";
    gl.deleteProgram(program);
    throw new Error(info);
  }
  return program;
}

function uploadMesh(gl: WebGL2RenderingContext, data: MeshData): GpuMesh {
  const positionBuffer = gl.createBuffer();
  const normalBuffer = gl.createBuffer();
  const indexBuffer = gl.createBuffer();
  if (!positionBuffer || !normalBuffer || !indexBuffer) {
    throw new Error("Unable to create mesh buffers");
  }

  gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, data.positions, gl.STATIC_DRAW);
  gl.bindBuffer(gl.ARRAY_BUFFER, normalBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, data.normals, gl.STATIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuffer);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, data.indices, gl.STATIC_DRAW);

  return { ...data, positionBuffer, normalBuffer, indexBuffer };
}

function getBodyRings(): Ring[] {
  return [
    { y: -0.42, rx: 0.62, rz: 0.48 },
    { y: -0.14, rx: 0.90, rz: 0.61 },
    { y: 0.28, rx: 1.00, rz: 0.68 },
    { y: 0.76, rx: 0.94, rz: 0.61 },
    { y: 1.24, rx: 0.76, rz: 0.51 },
    { y: 1.62, rx: 0.68, rz: 0.46 },
  ];
}

function getBriefRings(): Ring[] {
  return getBodyRings()
    .slice(1, 5)
    .map((ring) => ({
      y: ring.y,
      rx: ring.rx * 1.025,
      rz: ring.rz * 1.025,
    }));
}

function createRenderer(canvas: HTMLCanvasElement): Renderer | null {
  const gl = canvas.getContext("webgl2", {
    alpha: true,
    antialias: true,
    premultipliedAlpha: true,
  });
  if (!gl) return null;

  const program = createProgram(gl);
  const positionLocation = gl.getAttribLocation(program, "a_position");
  const normalLocation = gl.getAttribLocation(program, "a_normal");
  const viewProjectionLocation = gl.getUniformLocation(program, "u_viewProjection");
  const offsetLocation = gl.getUniformLocation(program, "u_offset");
  const baseColorLocation = gl.getUniformLocation(program, "u_baseColor");
  const cameraLocation = gl.getUniformLocation(program, "u_cameraPosition");
  const kindLocation = gl.getUniformLocation(program, "u_kind");
  const timeLocation = gl.getUniformLocation(program, "u_time");
  if (
    positionLocation < 0 ||
    normalLocation < 0 ||
    !viewProjectionLocation ||
    !offsetLocation ||
    !baseColorLocation ||
    !cameraLocation ||
    !kindLocation ||
    !timeLocation
  ) {
    gl.deleteProgram(program);
    return null;
  }

  const bodyRings = getBodyRings();
  const meshes: Array<{ mesh: GpuMesh; color: Vec3; kind: number; offset: Vec3 }> = [
    {
      mesh: uploadMesh(gl, createLatheMesh(bodyRings, 32)),
      color: [0.63, 0.37, 0.24],
      kind: 0,
      offset: [0, 0, 0],
    },
    {
      mesh: uploadMesh(
        gl,
        createLatheMesh(
          [
            { y: -1.72, rx: 0.32, rz: 0.40 },
            { y: -1.46, rx: 0.36, rz: 0.43 },
            { y: -0.84, rx: 0.39, rz: 0.45 },
            { y: -0.38, rx: 0.43, rz: 0.46 },
          ],
          24,
        ),
      ),
      color: [0.61, 0.35, 0.23],
      kind: 0,
      offset: [-0.43, 0, 0],
    },
    {
      mesh: uploadMesh(
        gl,
        createLatheMesh(
          [
            { y: -1.72, rx: 0.32, rz: 0.40 },
            { y: -1.46, rx: 0.36, rz: 0.43 },
            { y: -0.84, rx: 0.39, rz: 0.45 },
            { y: -0.38, rx: 0.43, rz: 0.46 },
          ],
          24,
        ),
      ),
      color: [0.61, 0.35, 0.23],
      kind: 0,
      offset: [0.43, 0, 0],
    },
    {
      mesh: uploadMesh(gl, createPanelMesh(getBriefRings(), 22, Math.PI / 2, 1.33, 0.58)),
      color: [0.94, 0.90, 0.83],
      kind: 1,
      offset: [0, 0.008, 0],
    },
    {
      mesh: uploadMesh(gl, createPanelMesh(getBriefRings(), 22, -Math.PI / 2, 1.33, 0.58)),
      color: [0.94, 0.90, 0.83],
      kind: 1,
      offset: [0, 0.008, 0],
    },
    {
      mesh: uploadMesh(gl, createTorusMesh(0.80, 0.055, 0.84, 36, 8)),
      color: [0.94, 0.90, 0.83],
      kind: 1,
      offset: [0, 0, 0],
    },
    {
      mesh: uploadMesh(
        gl,
        createLatheMesh(
          [
            { y: -2.03, rx: 1.62, rz: 0.94 },
            { y: -1.76, rx: 1.48, rz: 0.86 },
          ],
          48,
        ),
      ),
      color: [0.78, 0.70, 0.59],
      kind: 0,
      offset: [0, 0, 0],
    },
    {
      mesh: uploadMesh(gl, createTorusMesh(1.49, 0.045, -1.75, 48, 8)),
      color: [0.95, 0.88, 0.76],
      kind: 1,
      offset: [0, 0, 0],
    },
  ];

  gl.useProgram(program);
  gl.enable(gl.DEPTH_TEST);
  gl.enable(gl.CULL_FACE);
  gl.cullFace(gl.BACK);
  gl.clearColor(0, 0, 0, 0);

  let view: ViewPreset = "quarter";
  let material: Material = "pearl";
  let playing = true;
  let zoom = 1;
  let targetAzimuth = VIEW_ANGLES[view];
  let currentAzimuth = targetAzimuth;
  let targetElevation = 0.10;
  let currentElevation = targetElevation;
  let targetDistance = 5.6;
  let currentDistance = targetDistance;
  let width = 1;
  let height = 1;
  let lastFrame = performance.now();
  let frameId = 0;
  let destroyed = false;

  const resize = () => {
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    width = Math.max(canvas.clientWidth, 1);
    height = Math.max(canvas.clientHeight, 1);
    canvas.width = Math.round(width * pixelRatio);
    canvas.height = Math.round(height * pixelRatio);
    gl.viewport(0, 0, canvas.width, canvas.height);
  };

  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(canvas);
  resize();

  const render = (now: number) => {
    if (destroyed) return;
    const delta = Math.min((now - lastFrame) / 1000, 0.05);
    lastFrame = now;
    if (playing) targetAzimuth += delta * 0.065;

    currentAzimuth = lerp(currentAzimuth, targetAzimuth, 1 - Math.pow(0.0001, delta));
    currentElevation = lerp(currentElevation, targetElevation, 1 - Math.pow(0.0001, delta));
    currentDistance = lerp(currentDistance, targetDistance, 1 - Math.pow(0.0001, delta));

    const aspect = width / Math.max(height, 1);
    const projection = perspectiveMatrix(0.62, aspect, 0.1, 100);
    const camera: Vec3 = [
      Math.sin(currentAzimuth) * Math.cos(currentElevation) * currentDistance,
      0.05 + Math.sin(currentElevation) * currentDistance,
      Math.cos(currentAzimuth) * Math.cos(currentElevation) * currentDistance,
    ];
    const viewMatrix = lookAtMatrix(camera, [0, -0.20, 0], [0, 1, 0]);
    const viewProjection = multiplyMatrices(projection, viewMatrix);

    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(program);
    gl.uniformMatrix4fv(viewProjectionLocation, false, viewProjection);
    gl.uniform3fv(cameraLocation, camera);
    gl.uniform1f(timeLocation, now / 1000);

    for (const item of meshes) {
      let color = item.color;
      if (item.kind === 1) {
        color = material === "pearl" ? [0.94, 0.90, 0.83] : [0.035, 0.032, 0.040];
      }
      gl.uniform3fv(baseColorLocation, color);
      gl.uniform1f(kindLocation, item.kind);
      gl.uniform3fv(offsetLocation, item.offset);
      gl.bindBuffer(gl.ARRAY_BUFFER, item.mesh.positionBuffer);
      gl.enableVertexAttribArray(positionLocation);
      gl.vertexAttribPointer(positionLocation, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, item.mesh.normalBuffer);
      gl.enableVertexAttribArray(normalLocation);
      gl.vertexAttribPointer(normalLocation, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, item.mesh.indexBuffer);
      gl.drawElements(gl.TRIANGLES, item.mesh.indices.length, gl.UNSIGNED_SHORT, 0);
    }

    frameId = window.requestAnimationFrame(render);
  };

  frameId = window.requestAnimationFrame(render);

  return {
    destroy: () => {
      destroyed = true;
      window.cancelAnimationFrame(frameId);
      resizeObserver.disconnect();
      for (const item of meshes) {
        gl.deleteBuffer(item.mesh.positionBuffer);
        gl.deleteBuffer(item.mesh.normalBuffer);
        gl.deleteBuffer(item.mesh.indexBuffer);
      }
      gl.deleteProgram(program);
    },
    orbit: (deltaX: number, deltaY: number) => {
      targetAzimuth += deltaX * 0.012;
      targetElevation = clamp(targetElevation + deltaY * 0.009, -0.42, 0.46);
    },
    setMaterial: (nextMaterial: Material) => {
      material = nextMaterial;
    },
    setPlaying: (nextPlaying: boolean) => {
      playing = nextPlaying;
    },
    setView: (nextView: ViewPreset) => {
      view = nextView;
      targetAzimuth = VIEW_ANGLES[nextView];
      targetElevation = 0.10;
    },
    setZoom: (nextZoom: number) => {
      zoom = clamp(nextZoom, 0.84, 1.26);
      targetDistance = 5.6 / zoom;
    },
  };
}

export default function AtelierExperience() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rendererRef = useRef<Renderer | null>(null);
  const lastPointerRef = useRef({ x: 0, y: 0 });
  const [view, setView] = useState<ViewPreset>("quarter");
  const [material, setMaterial] = useState<Material>("pearl");
  const [playing, setPlaying] = useState(true);
  const [zoom, setZoom] = useState(1);
  const [dragging, setDragging] = useState(false);
  const [rendererReady, setRendererReady] = useState(false);

  useEffect(() => {
    if (!canvasRef.current) return;
    const renderer = createRenderer(canvasRef.current);
    rendererRef.current = renderer;
    setRendererReady(Boolean(renderer));
    return () => {
      renderer?.destroy();
      rendererRef.current = null;
    };
  }, []);

  useEffect(() => {
    rendererRef.current?.setView(view);
  }, [view]);

  useEffect(() => {
    rendererRef.current?.setMaterial(material);
  }, [material]);

  useEffect(() => {
    rendererRef.current?.setPlaying(playing);
  }, [playing]);

  useEffect(() => {
    rendererRef.current?.setZoom(zoom);
  }, [zoom]);

  const handlePointerDown = useCallback((event: ReactPointerEvent<HTMLCanvasElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    lastPointerRef.current = { x: event.clientX, y: event.clientY };
    setDragging(true);
  }, []);

  const handlePointerMove = useCallback(
    (event: ReactPointerEvent<HTMLCanvasElement>) => {
      if (!dragging) return;
      const last = lastPointerRef.current;
      rendererRef.current?.orbit(event.clientX - last.x, event.clientY - last.y);
      lastPointerRef.current = { x: event.clientX, y: event.clientY };
    },
    [dragging],
  );

  const handlePointerUp = useCallback((event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    setDragging(false);
  }, []);

  const handleWheel = useCallback(
    (event: ReactWheelEvent<HTMLCanvasElement>) => {
      event.preventDefault();
      setZoom((value) => clamp(value - event.deltaY * 0.0012, 0.84, 1.26));
    },
    [],
  );

  const reset = useCallback(() => {
    setView("quarter");
    setMaterial("pearl");
    setZoom(1);
    setPlaying(true);
  }, []);

  return (
    <main className={styles.page} data-renderer={rendererReady ? "webgl" : "fallback"}>
      <section className={styles.frame} aria-label="LUVI 3D material study">
        <div className={styles.scene}>
          <div className={styles.skyGlow} aria-hidden="true" />
          <div className={styles.ocean} aria-hidden="true" />
          <div className={styles.sand} aria-hidden="true" />
          <div className={styles.horizonMist} aria-hidden="true" />

          <header className={styles.topBar}>
            <Link className={styles.backLink} href="/" aria-label="Back to Govi's portfolio">
              <span aria-hidden="true">↖</span>
              <span>govi / lab</span>
            </Link>
            <p className={styles.title}>LUVI / SUNSET BEACH</p>
            <p className={styles.index}>01 — 04</p>
          </header>

          <div className={styles.modelStage}>
            <div className={styles.pedestalShadow} aria-hidden="true" />
            <canvas
              ref={canvasRef}
              className={styles.canvas}
              aria-label="Interactive 3D model. Drag to orbit and scroll to zoom."
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              onWheel={handleWheel}
            />
            <div className={styles.fallbackModel} aria-hidden="true">
              <div className={styles.fallbackBody} />
              <div className={styles.fallbackBrief} data-material={material} />
              <div className={styles.fallbackPedestal} />
            </div>
          </div>

          <div className={styles.caption}>
            <span className={styles.captionDot} aria-hidden="true" />
            interactive form study
          </div>

          <div className={styles.controls}>
            <div className={styles.segmentedControl} aria-label="Camera views">
              {VIEW_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  className={styles.segmentButton}
                  data-active={view === preset.id}
                  aria-pressed={view === preset.id}
                  onClick={() => setView(preset.id)}
                >
                  {preset.label}
                </button>
              ))}
            </div>

            <div className={styles.toolBar}>
              <div className={styles.materialControl} aria-label="Materials">
                {MATERIALS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={styles.materialButton}
                    data-active={material === item.id}
                    aria-pressed={material === item.id}
                    onClick={() => setMaterial(item.id)}
                  >
                    <span
                      className={styles.swatch}
                      style={{ backgroundColor: item.swatch }}
                      aria-hidden="true"
                    />
                    {item.label}
                  </button>
                ))}
              </div>
              <span className={styles.divider} aria-hidden="true" />
              <button
                type="button"
                className={styles.iconButton}
                aria-label={playing ? "Pause slow orbit" : "Play slow orbit"}
                aria-pressed={playing}
                onClick={() => setPlaying((value) => !value)}
              >
                {playing ? "Ⅱ" : "▶"}
              </button>
              <button
                type="button"
                className={styles.iconButton}
                aria-label="Reset study"
                onClick={reset}
              >
                ↶
              </button>
            </div>
          </div>

          <p className={styles.instruction}>Drag to orbit · scroll to zoom</p>
        </div>
      </section>
    </main>
  );
}
