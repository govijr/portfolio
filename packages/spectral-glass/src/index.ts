/// <reference types="@webgpu/types" />

import {
  WEBGL_FRAGMENT_SHADER,
  WEBGL_VERTEX_SHADER,
  WEBGPU_SHADER,
} from "./shaders";

export type SpectralGlassBackend = "webgpu" | "webgl2";

export type SpectralGlassState = {
  progress: number;
  velocity: number;
  activity: number;
};

export type SpectralGlassOptions = {
  maxPixelRatio?: number;
  onError?: (error: Error) => void;
};

export type SpectralGlassRenderer = {
  readonly backend: SpectralGlassBackend;
  destroy: () => void;
  setReducedMotion: (reduced: boolean) => void;
  setState: (state: Partial<SpectralGlassState>) => void;
};

type FrameStore = {
  fill: (
    values: Float32Array,
    width: number,
    height: number,
    now: number,
    applySrgbOetf: number,
  ) => void;
  setReducedMotion: (reduced: boolean) => void;
  setState: (state: Partial<SpectralGlassState>) => void;
};

const clamp = (value: number, min: number, max: number) =>
  Math.min(Math.max(value, min), max);

function toError(value: unknown, fallback: string) {
  return value instanceof Error ? value : new Error(fallback);
}

function createFrameStore(): FrameStore {
  const target: SpectralGlassState = {
    progress: 0,
    velocity: 0,
    activity: 0.08,
  };
  let currentActivity = target.activity;
  let currentOpposite = 0;
  let reducedMotion = false;
  let startedAt = performance.now();
  let previousFrameAt = startedAt;

  return {
    fill(values, width, height, now, applySrgbOetf) {
      const frameScale = clamp((now - previousFrameAt) / (1000 / 60), 0.25, 3);
      previousFrameAt = now;
      const activityEase = target.activity > currentActivity ? 0.2 : 0.085;
      currentActivity += (target.activity - currentActivity) * activityEase;
      const time = reducedMotion ? 0 : (now - startedAt) / 1000;
      const oppositeTarget = clamp(
        target.progress * 0.54 + target.velocity * 2.15,
        -0.92,
        1.08,
      );
      const lagResponse = currentActivity > 0.75 ? 0.18 : currentActivity > 0.2 ? 0.13 : 0.075;
      currentOpposite +=
        (oppositeTarget - currentOpposite) *
        Math.min(1, lagResponse * frameScale);

      values[0] = width;
      values[1] = height;
      values[2] = time;
      values[3] = target.progress;
      values[4] = target.velocity;
      values[5] = currentActivity;
      values[6] = currentOpposite;
      values[7] = applySrgbOetf;
    },
    setReducedMotion(reduced) {
      if (reducedMotion === reduced) return;
      reducedMotion = reduced;
      startedAt = performance.now();
      previousFrameAt = startedAt;
    },
    setState(next) {
      if (next.progress !== undefined) {
        target.progress = clamp(next.progress, 0, 1);
      }
      if (next.velocity !== undefined) {
        target.velocity = clamp(next.velocity, -1, 1);
      }
      if (next.activity !== undefined) {
        target.activity = clamp(next.activity, 0, 1);
      }
    },
  };
}

function resizeCanvas(
  canvas: HTMLCanvasElement,
  maxPixelRatio: number,
): { width: number; height: number } | null {
  const rect = canvas.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return null;

  const pixelRatio = Math.min(window.devicePixelRatio || 1, maxPixelRatio);
  const width = Math.max(1, Math.round(rect.width * pixelRatio));
  const height = Math.max(1, Math.round(rect.height * pixelRatio));

  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }

  return { width, height };
}

async function createWebGpuRenderer(
  canvas: HTMLCanvasElement,
  options: Required<Pick<SpectralGlassOptions, "maxPixelRatio">>,
): Promise<SpectralGlassRenderer | null> {
  if (!("gpu" in navigator) || !navigator.gpu) return null;

  const adapter = await navigator.gpu.requestAdapter({
    powerPreference: "high-performance",
  });
  if (!adapter) return null;

  const device = await adapter.requestDevice();
  const format = navigator.gpu.getPreferredCanvasFormat();
  const shaderModule = device.createShaderModule({
    label: "portfolio-spectral-glass",
    code: WEBGPU_SHADER,
  });
  const compilation = await shaderModule.getCompilationInfo();
  const errors = compilation.messages.filter((message) => message.type === "error");

  if (errors.length > 0) {
    device.destroy();
    throw new Error(
      errors
        .map(
          (message) =>
            `WGSL ${message.lineNum}:${message.linePos} ${message.message}`,
        )
        .join("\n"),
    );
  }

  const pipeline = await device.createRenderPipelineAsync({
    label: "portfolio-spectral-glass-pipeline",
    layout: "auto",
    vertex: {
      module: shaderModule,
      entryPoint: "vertexMain",
    },
    fragment: {
      module: shaderModule,
      entryPoint: "fragmentMain",
      targets: [{ format }],
    },
    primitive: {
      topology: "triangle-list",
    },
  });

  const context = canvas.getContext("webgpu");
  if (!context) {
    device.destroy();
    return null;
  }

  context.configure({
    device,
    format,
    alphaMode: "premultiplied",
  });

  const uniformBuffer = device.createBuffer({
    label: "portfolio-spectral-glass-frame",
    size: 32,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  });
  const bindGroup = device.createBindGroup({
    label: "portfolio-spectral-glass-bind-group",
    layout: pipeline.getBindGroupLayout(0),
    entries: [{ binding: 0, resource: { buffer: uniformBuffer } }],
  });
  const store = createFrameStore();
  const values = new Float32Array(8);
  const applySrgbOetf = format.endsWith("-srgb") ? 0 : 1;
  let frame: number | null = null;
  let destroyed = false;

  const render = (now: number) => {
    if (destroyed) return;
    const size = resizeCanvas(canvas, options.maxPixelRatio);

    if (size) {
      store.fill(values, size.width, size.height, now, applySrgbOetf);
      device.queue.writeBuffer(uniformBuffer, 0, values);

      const encoder = device.createCommandEncoder({
        label: "portfolio-spectral-glass-frame",
      });
      const pass = encoder.beginRenderPass({
        label: "portfolio-spectral-glass-pass",
        colorAttachments: [
          {
            view: context.getCurrentTexture().createView(),
            clearValue: { r: 0, g: 0, b: 0, a: 0 },
            loadOp: "clear",
            storeOp: "store",
          },
        ],
      });
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, bindGroup);
      pass.draw(3);
      pass.end();
      device.queue.submit([encoder.finish()]);
    }

    frame = requestAnimationFrame(render);
  };

  canvas.dataset.spectralBackend = "webgpu";
  canvas.dataset.spectralReady = "true";
  frame = requestAnimationFrame(render);

  void device.lost.then(() => {
    if (destroyed) return;
    destroyed = true;
    if (frame !== null) cancelAnimationFrame(frame);
    canvas.dataset.spectralReady = "false";
  });

  return {
    backend: "webgpu",
    destroy() {
      if (destroyed) return;
      destroyed = true;
      if (frame !== null) cancelAnimationFrame(frame);
      delete canvas.dataset.spectralBackend;
      delete canvas.dataset.spectralReady;
      uniformBuffer.destroy();
      device.destroy();
    },
    setReducedMotion: store.setReducedMotion,
    setState: store.setState,
  };
}

function createWebGlShader(
  gl: WebGL2RenderingContext,
  type: number,
  source: string,
) {
  const shader = gl.createShader(type);
  if (!shader) throw new Error("Unable to create the spectral glass shader.");

  gl.shaderSource(shader, source);
  gl.compileShader(shader);

  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const message = gl.getShaderInfoLog(shader) ?? "Unknown shader error.";
    gl.deleteShader(shader);
    throw new Error(message);
  }

  return shader;
}

function createWebGlRenderer(
  canvas: HTMLCanvasElement,
  options: Required<Pick<SpectralGlassOptions, "maxPixelRatio">>,
): SpectralGlassRenderer | null {
  const gl = canvas.getContext("webgl2", {
    alpha: true,
    antialias: true,
    premultipliedAlpha: true,
  });
  if (!gl) return null;

  const vertex = createWebGlShader(gl, gl.VERTEX_SHADER, WEBGL_VERTEX_SHADER);
  const fragment = createWebGlShader(
    gl,
    gl.FRAGMENT_SHADER,
    WEBGL_FRAGMENT_SHADER,
  );
  const program = gl.createProgram();
  if (!program) throw new Error("Unable to create the spectral glass program.");

  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  gl.deleteShader(vertex);
  gl.deleteShader(fragment);

  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const message = gl.getProgramInfoLog(program) ?? "Unknown program error.";
    gl.deleteProgram(program);
    throw new Error(message);
  }

  const position = gl.getAttribLocation(program, "a_position");
  const frame0 = gl.getUniformLocation(program, "u_frame0");
  const frame1 = gl.getUniformLocation(program, "u_frame1");
  const buffer = gl.createBuffer();
  if (!buffer || position < 0 || !frame0 || !frame1) {
    gl.deleteBuffer(buffer);
    gl.deleteProgram(program);
    throw new Error("The spectral glass program is missing required inputs.");
  }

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
  gl.disable(gl.BLEND);

  const store = createFrameStore();
  const values = new Float32Array(8);
  let frame: number | null = null;
  let destroyed = false;

  const render = (now: number) => {
    if (destroyed) return;
    const size = resizeCanvas(canvas, options.maxPixelRatio);

    if (size) {
      store.fill(values, size.width, size.height, now, 1);
      gl.viewport(0, 0, size.width, size.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(program);
      gl.uniform4fv(frame0, values.subarray(0, 4));
      gl.uniform4fv(frame1, values.subarray(4, 8));
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    frame = requestAnimationFrame(render);
  };

  canvas.dataset.spectralBackend = "webgl2";
  canvas.dataset.spectralReady = "true";
  frame = requestAnimationFrame(render);

  return {
    backend: "webgl2",
    destroy() {
      if (destroyed) return;
      destroyed = true;
      if (frame !== null) cancelAnimationFrame(frame);
      delete canvas.dataset.spectralBackend;
      delete canvas.dataset.spectralReady;
      gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
    },
    setReducedMotion: store.setReducedMotion,
    setState: store.setState,
  };
}

export async function createSpectralGlassRenderer(
  canvas: HTMLCanvasElement,
  options: SpectralGlassOptions = {},
): Promise<SpectralGlassRenderer | null> {
  const normalizedOptions = {
    maxPixelRatio: clamp(options.maxPixelRatio ?? 2, 1, 3),
  };

  try {
    const webGpu = await createWebGpuRenderer(canvas, normalizedOptions);
    if (webGpu) return webGpu;
  } catch (value) {
    options.onError?.(toError(value, "The WebGPU spectral renderer failed."));
  }

  try {
    return createWebGlRenderer(canvas, normalizedOptions);
  } catch (value) {
    options.onError?.(toError(value, "The WebGL2 spectral renderer failed."));
    return null;
  }
}
