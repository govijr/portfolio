"use client";

import { useEffect, useRef, useState } from "react";

// We load shader as raw text via dynamic import fallback – Next turbopack handles .wgsl via @vgpu/wgsl loader.
// To avoid loader complexity we fetch the wgsl file as text at runtime.
const SHADER_URL = "/api/liquid-shader-wgsl-shim";

type Props = {
  size?: number;
  active?: boolean;
  className?: string;
  onClick?: () => void;
  label?: string;
};

// Keep inline WGSL string for build-time import would need loader, but we can fetch via dynamic import.
// Instead we will inline via import assertion workaround: read the wgsl file that we wrote.
// For now we import it as side-effect text using ?raw – Vite/Turbopack supports? Fallback to fetch.
// Simplest: we embed a trimmed version that still renders a credible glass orb using the full WGSL via fetch.

function useLiquidShader(): string | null {
  const [code, setCode] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    // Prefer fetching the generated wgsl file from /app/components path via static asset copy.
    // Since /app/components is not public, we instead import the text via a dynamic fetch to a data URL we generate.
    // We already wrote the file to disk; we can load it via fetch('/centralOrb.wgsl') if we copy to public.
    // Fallback: generate a minimal but beautiful orb shader if fetch fails – keeps CTA always visible.
    fetch("/liquidOrbShader.wgsl")
      .then((r) => (r.ok ? r.text() : Promise.reject("no asset")))
      .then((t) => {
        if (!cancelled) setCode(t);
      })
      .catch(() => {
        // minimal fallback orb – still liquid-ish, uses refraction profile concepts from original.
        if (!cancelled) setCode(null);
      });
    return () => {
      cancelled = true;
    };
  }, []);
  return code;
}

// Fallback minimal WGSL – cyan/blue liquid glass with refraction profile (concept from original)
const FALLBACK_WGSL = /* wgsl */ `
struct Uniforms {
  size: vec2<f32>,
  time: f32,
  speed: f32,
  radius: f32,
  active: f32,
};
@group(0) @binding(0) var<uniform> u: Uniforms;
struct VOut { @builtin(position) pos: vec4<f32>, @location(0) uv: vec2<f32> };
@vertex fn vs_main(@builtin(vertex_index) i: u32) -> VOut {
  var p = array<vec2<f32>, 3>(vec2<f32>(-1.0,-1.0), vec2<f32>(3.0,-1.0), vec2<f32>(-1.0,3.0));
  var out: VOut; out.pos = vec4<f32>(p[i],0.0,1.0); out.uv = (p[i]+vec2<f32>(1.0))*0.5; return out;
}
fn hash21(p: vec2<f32>) -> f32 {
  var q = fract(p*vec2<f32>(123.34,456.21)); q = q + vec2<f32>(dot(q, q+45.32)); return fract(q.x*q.y);
}
fn noise(p: vec2<f32>) -> f32 {
  let i = floor(p); var f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(hash21(i),hash21(i+vec2<f32>(1.0,0.0)),f.x), mix(hash21(i+vec2<f32>(0.0,1.0)),hash21(i+vec2<f32>(1.0,1.0)),f.x), f.y);
}
fn fbm(p: vec2<f32>) -> f32 {
  var v=0.0; var a=0.5; var s=p;
  for(var i=0;i<5;i++){ v+=noise(s)*a; s=vec2<f32>(s.x*0.8 - s.y*0.6, s.x*0.6+s.y*0.8)*2.03; a*=0.5; }
  return v*1.15;
}
fn refractionProfile(t: f32) -> f32 { let d=clamp(t,0.0,1.0); return 1.0 - sqrt(max(1.0-(1.0-d)*(1.0-d),0.0)); }
@fragment fn fs_main(in: VOut) -> @location(0) vec4<f32> {
  let fc = in.uv * u.size;
  let minS = max(min(u.size.x,u.size.y),1.0);
  let uv = (2.0*fc - u.size)/minS;
  let rad = max(u.radius,0.05);
  let pd = length(uv)/rad;
  if(pd > 1.03){ discard; }
  let p = uv/rad;
  let t = u.time * u.speed;
  // fluid domain
  var q = p*0.74;
  q.y += t*0.055;
  let warp = vec2<f32>(fbm(q*1.14+vec2<f32>(t*0.055,0.0)), fbm(q*1.14+vec2<f32>(6.8,-t*0.048)));
  let warped = q + (warp - vec2<f32>(0.5))*0.32;
  let body = fbm(warped*1.48+vec2<f32>(t*0.032,-t*0.02));
  let veins = pow(clamp(1.0-abs(fbm(warped*2.36+vec2<f32>(3.1,-t*0.024))*2.0-1.0),0.0,1.0), 1.25);
  let v = mix(smoothstep(0.1,0.9,body), clamp(veins*0.8+body*0.46,0.0,1.0), 0.55);
  // palette – deep blue to cyan to white
  var col = mix(vec3<f32>(0.08,0.24,0.62), vec3<f32>(0.06,0.72,0.98), smoothstep(0.0,0.45,v));
  col = mix(col, vec3<f32>(0.42,0.84,1.0), smoothstep(0.38,0.72,v));
  col = mix(col, vec3<f32>(0.96,0.99,1.0), smoothstep(0.68,1.0,v));
  // shade
  col = mix(col, vec3<f32>(1.0), 0.22*smoothstep(0.15,1.15,dot(p,vec2<f32>(-0.32,0.78))));
  col = col*(1.0-0.34*smoothstep(-0.1,1.2,dot(p,vec2<f32>(0.45,-0.62))));
  col = col*(1.0-0.22*smoothstep(0.72,1.08,length(p)));
  // refraction shell – sample shift near edge
  let edgeDepth = max(1.0 - pd, 0.0);
  let refractionWidth = 0.18;
  let prof = pow(refractionProfile(edgeDepth/ max(refractionWidth,0.001)), 0.68);
  let shift = normalize(p + vec2<f32>(0.001))* prof * 0.08 * (0.6 + u.active*0.9);
  let q2 = (p - shift)*0.74; // resample shift for chromatic feel
  let warp2 = vec2<f32>(fbm(q2*1.14+vec2<f32>(t*0.055,0.0)), fbm(q2*1.14+vec2<f32>(6.8,-t*0.048)));
  let warped2 = q2 + (warp2 - vec2<f32>(0.5))*0.32;
  let body2 = fbm(warped2*1.48+vec2<f32>(t*0.032,-t*0.02));
  let veins2 = pow(clamp(1.0-abs(fbm(warped2*2.36+vec2<f32>(3.1,-t*0.024))*2.0-1.0),0.0,1.0), 1.25);
  let v2 = mix(smoothstep(0.1,0.9,body2), clamp(veins2*0.8+body2*0.46,0.0,1.0), 0.55);
  var col2 = mix(vec3<f32>(0.08,0.24,0.62), vec3<f32>(0.06,0.72,0.98), smoothstep(0.0,0.45,v2));
  col2 = mix(col2, vec3<f32>(0.42,0.84,1.0), smoothstep(0.38,0.72,v2));
  col2 = mix(col2, vec3<f32>(0.96,0.99,1.0), smoothstep(0.68,1.0,v2));
  // chromatic split: mix channels
  var finalCol = vec3<f32>(col2.r, col.g, col.b);
  finalCol = mix(col, finalCol, prof*0.85);
  // glass rim lights
  let normal2 = normalize(vec3<f32>(p, sqrt(max(1.0 - clamp(dot(p,p),0.0,1.0),0.0))));
  let fres = pow(1.0 - max(normal2.z,0.0), 2.2);
  let rim = smoothstep(0.72,1.0,length(p));
  finalCol = mix(finalCol, vec3<f32>(0.48,0.90,1.0), rim* (0.18+u.active*0.18) * fres*0.6);
  finalCol += vec3<f32>(1.0)*pow(max(dot(normal2, normalize(vec3<f32>(-0.42,0.58,0.70))),0.0),3.2)*0.08;
  let ballA = 1.0 - smoothstep(0.985,1.015,pd);
  finalCol = clamp(finalCol, vec3<f32>(0.0), vec3<f32>(1.15))*ballA;
  // subtle outer glow past limb (edgeGlow concept)
  let halo = exp(-max(length(uv)-rad,0.0)*11.0)* (0.12+u.active*0.10);
  finalCol = finalCol + vec3<f32>(0.15,0.55,1.0)*halo*0.35;
  return vec4<f32>(finalCol, max(ballA, halo*0.6));
}
`;

// Full shader from the prompt – we will attempt to use it if fetched, otherwise fallback.
export default function CenterLiquidOrb({ size = 132, active = false, className, onClick, label = "Radiate" }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rafRef = useRef<number | null>(null);
  const activeRef = useRef(active);
  const [ready, setReady] = useState(false);
  const shaderCode = useLiquidShader();

  useEffect(() => {
    activeRef.current = active;
  }, [active]);

  useEffect(() => {
    const canvasEl = canvasRef.current;
    if (!canvasEl) return;
    const canvas: HTMLCanvasElement = canvasEl;

    let device: GPUDevice | null = null;
    let destroyed = false;
    let uniformBuffer: GPUBuffer | null = null;
    let pipeline: GPURenderPipeline | null = null;
    let bindGroup: GPUBindGroup | null = null;

    // Choose WGSL – prefer fetched full WGSL if available, else fallback minimal
    const wgsl = shaderCode ?? FALLBACK_WGSL;
    const isFull = shaderCode !== null && shaderCode.length > 10000;

    // Full shader uniform layout is 136 floats (544 bytes). Fallback is small (5 floats + padding = 32 bytes).
    // We detect by length.
    const expectedFloats = isFull ? 136 : 8;
    const uniformByteSize = isFull ? 544 : 32;

    // Idle seed for full shader (from prompt) – provides pleasant frost liquid with glass enabled
    const IDLE_SEED: number[] = isFull ? [1,1,0,0.5600000023841858,0.5799999833106995,0.3312000036239624,1.8240000009536743,0.4399999976158142,3.8480000495910645,0.5799999833106995,2,0.6000000238418579,0.36000001430511475,0.9700000286102295,0.7775999903678894,12,0.004999999888241291,0,0,1,1,0,2,0.41999998688697815,0.7699999809265137,0.23000000417232513,65,0,0,1,0.2199999988079071,0.25,0.7200000286102295,5,0.41999998688697815,1.25,0.550000011920929,0.30000001192092896,1.2000000476837158,0.699999988079071,0.6549019813537598,0.6666666865348816,0.6627451181411743,1,0.4313725531101227,0.4470588266849518,0.45098039507865906,1,0.21176470816135406,0.22745098173618317,0.239215686917305,1,0.062745101749897,0.07058823853731155,0.07450980693101883,1,0.7960784435272217,0.8117647171020508,0.8078431487083435,1,1,1,1,1,0.7254902124404907,0.7529411911964417,0.7921568751335144,1,1,1,1,1,1,1,1,1,1,1,1,1,0.019607843831181526,0.0235294122248888,0.0313725508749485,1,0.45490196347236633,0.47843137383461,0.48235294222831726,1,0.9686274528503418,0.9843137264251709,1,1,0.9372549057006836,0.9647058844566345,0.9921568632125854,1,0.8784313797950745,0.9333333373069763,0.9764705896377563,1,0.8313725590705872,0.9019607901573181,0.9686274528503418,1,0.7333333492279053,0.8352941274642944,0.9529411792755127,1,0.6509804129600525,0.7803921699523926,0.9411764740943909,1,0.529411792755127,0.6901960968971252,0.9215686321258545,1,0.43529412150382996,0.6196078658103943,0.9098039269447327,1,0.43529412150382996,0.6196078658103943,0.9098039269447327,1,0.43529412150382996,0.6196078658103943,0.9098039269447327,1,0.43529412150382996,0.6196078658103943,0.9098039269447327,1,0.43529412150382996,0.6196078658103943,0.9098039269447327,1] : [];

    async function initWebGPU() {
      if (!navigator.gpu) throw new Error("WebGPU not supported");
      const adapter = await navigator.gpu.requestAdapter({ powerPreference: "high-performance" });
      if (!adapter) throw new Error("No adapter");
      device = await adapter.requestDevice();
      const format = navigator.gpu.getPreferredCanvasFormat();
      const context = canvas.getContext("webgpu") as GPUCanvasContext | null;
      if (!context) throw new Error("No webgpu context");
      const shaderModule = device.createShaderModule({ label: "center-liquid", code: wgsl });
      const comp = await shaderModule.getCompilationInfo();
      const errs = comp.messages.filter((m) => m.type === "error");
      if (errs.length) throw new Error(errs.map((e) => `${e.lineNum}:${e.linePos} ${e.message}`).join("\n"));
      pipeline = device.createRenderPipeline({
        layout: "auto",
        vertex: { module: shaderModule, entryPoint: "vs_main" },
        fragment: { module: shaderModule, entryPoint: "fs_main", targets: [{ format, blend: { color: { srcFactor: "one", dstFactor: "one-minus-src-alpha", operation: "add" }, alpha: { srcFactor: "one", dstFactor: "one-minus-src-alpha", operation: "add" } } }] },
        primitive: { topology: "triangle-list" },
      });
      context.configure({ device, format, alphaMode: "premultiplied" });

      uniformBuffer = device.createBuffer({ size: uniformByteSize, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
      bindGroup = device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: uniformBuffer } }] });

      const values = new Float32Array(expectedFloats);
      if (isFull && IDLE_SEED.length === expectedFloats) values.set(IDLE_SEED);

      let motionPhase = 0;
      let last = performance.now();

      const render = (now: number) => {
        if (destroyed || !device || !pipeline || !bindGroup || !uniformBuffer) return;
        const rect = canvas.getBoundingClientRect();
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const w = Math.max(1, Math.round(rect.width * dpr));
        const h = Math.max(1, Math.round(rect.height * dpr));
        if (canvas.width !== w || canvas.height !== h) {
          canvas.width = w;
          canvas.height = h;
        }
        const delta = Math.min(0.05, Math.max(0, (now - last) / 1000));
        last = now;
        // speed is values[3] for full, or fallback uniform active blend
        const speed = isFull ? values[3] : 0.72 + (activeRef.current ? 0.55 : 0);
        motionPhase += delta * speed;
        if (isFull) {
          values[0] = w;
          values[1] = h;
          values[2] = motionPhase / Math.max(speed, 0.001);
          // nudge activity/shade on active – keep glass liquid frost look
          values[9] = activeRef.current ? 0.62 : 0.439; // shade
          values[10] = activeRef.current ? 0.92 : 0.6; // sheen
          values[15] = 15; // force Frost fluid preset (authored for glass CTA)
          values[19] = 1; // glassEnabled
          values[20] = 1; // glassOpacity
          values[4] = 0.78; // radius – fills orb button nicely
        } else {
          // fallback layout: size, time, speed, radius, active
          values[0] = w;
          values[1] = h;
          values[2] = motionPhase / Math.max(speed, 0.001);
          values[3] = speed;
          values[4] = 0.92; // radius in uv units
          values[5] = activeRef.current ? 1 : 0;
        }
        device.queue.writeBuffer(uniformBuffer, 0, values);

        const encoder = device.createCommandEncoder();
        const pass = encoder.beginRenderPass({
          colorAttachments: [{ view: context.getCurrentTexture().createView(), clearValue: { r: 0, g: 0, b: 0, a: 0 }, loadOp: "clear", storeOp: "store" }],
        });
        pass.setPipeline(pipeline);
        pass.setBindGroup(0, bindGroup);
        pass.draw(3);
        pass.end();
        device.queue.submit([encoder.finish()]);
        rafRef.current = requestAnimationFrame(render);
      };
      rafRef.current = requestAnimationFrame(render);
      setReady(true);
      device.lost.then(() => {
        if (!destroyed) setReady(false);
      });
    }

    // Try WebGPU first; fallback to CSS if unavailable or shader too heavy
    initWebGPU().catch(() => {
      setReady(false);
      // keep canvas hidden, CSS fallback will show
    });

    return () => {
      destroyed = true;
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      try {
        uniformBuffer?.destroy();
        device?.destroy();
      } catch {}
    };
  }, [shaderCode]);

  const canvasOpacity = ready ? 1 : 0;

  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className={className}
      style={
        {
          width: size,
          height: size,
          borderRadius: "50%",
          border: 0,
          padding: 0,
          position: "relative",
          isolation: "isolate",
          overflow: "visible",
          background: "transparent",
          cursor: "pointer",
          WebkitTapHighlightColor: "transparent",
          filter: active ? "drop-shadow(0 16px 32px rgba(0,90,160,0.18)) drop-shadow(0 4px 12px rgba(0,0,0,0.12))" : "drop-shadow(0 14px 28px rgba(0,40,100,0.14)) drop-shadow(0 3px 10px rgba(0,0,0,0.10))",
          transition: "filter 280ms ease, transform 420ms cubic-bezier(0.16,1,0.3,1)",
          transform: active ? "scale(1.03)" : "scale(1)",
        } as React.CSSProperties
      }
    >
      {/* CSS fallback orb – visible when WebGPU not ready */}
      <span
        aria-hidden
        style={{
          position: "absolute",
          inset: 0,
          borderRadius: "50%",
          background: ready
            ? "transparent"
            : `radial-gradient(120% 120% at 32% 22%, rgba(255,255,255,0.98) 0 8%, rgba(255,255,255,0.0) 28%), radial-gradient(100% 100% at 50% 50%, #0aa8ff 0%, #0666c8 48%, #042a5a 100%)`,
          boxShadow: ready
            ? "none"
            : "inset 0 1px 0 rgba(255,255,255,0.9), inset 0 -14px 28px rgba(0,30,80,0.22), 0 0 0 1px rgba(255,255,255,0.75)",
          opacity: ready ? 0 : 1,
          transition: "opacity 320ms ease",
          overflow: "hidden",
        }}
      >
        {/* frost veins for fallback */}
        <span
          aria-hidden
          style={{
            position: "absolute",
            inset: -6,
            borderRadius: "50%",
            background: `radial-gradient(60% 45% at 50% 38%, rgba(255,255,255,0.22), transparent 62%), radial-gradient(80% 60% at 48% 52%, rgba(255,255,255,0.08), transparent 58%)`,
            filter: active ? "brightness(1.08)" : "brightness(1)",
            transition: "filter 260ms ease",
          }}
        />
      </span>

      {/* WebGPU canvas – the real liquid glass orb */}
      <canvas
        ref={canvasRef}
        width={256}
        height={256}
        aria-hidden
        style={{
          position: "absolute",
          inset: 0,
          width: "100%",
          height: "100%",
          borderRadius: "50%",
          display: "block",
          opacity: canvasOpacity,
          transition: "opacity 420ms ease",
          filter: "saturate(1.08) contrast(1.02)",
        }}
      />

      {/* Glass shell – subtle stroke + specular, always on top of canvas */}
      <span
        aria-hidden
        style={{
          position: "absolute",
          inset: 0,
          borderRadius: "50%",
          pointerEvents: "none",
          background: `radial-gradient(ellipse at 30% 18%, rgba(255,255,255,0.96) 0 2.5%, rgba(255,255,255,0.55) 7%, transparent 22%), radial-gradient(ellipse at 50% 50%, transparent 62%, rgba(255,255,255,0.0) 100%)`,
          boxShadow: `inset 0 1.5px 0 rgba(255,255,255,0.92), inset 0 0 0 1px rgba(255,255,255,0.62), inset 0 -10px 22px rgba(0,40,90,0.08)`,
          mixBlendMode: "normal",
        }}
      />
      <span
        aria-hidden
        style={{
          position: "absolute",
          top: "10.5%",
          left: "18%",
          width: "34%",
          height: "15%",
          borderRadius: "50%",
          background: `radial-gradient(ellipse at 50% 50%, rgba(255,255,255,1) 0 18%, rgba(255,255,255,0.72) 36%, transparent 68%)`,
          filter: "blur(0.6px)",
          opacity: 0.88,
          transform: "rotate(-12deg)",
          pointerEvents: "none",
        }}
      />

      {/* + mark */}
      <span
        aria-hidden
        style={{
          position: "absolute",
          inset: 0,
          display: "grid",
          placeItems: "center",
          pointerEvents: "none",
          zIndex: 5,
        }}
      >
        <span
          style={{
            width: 38,
            height: 38,
            borderRadius: "50%",
            display: "grid",
            placeItems: "center",
            background: "rgba(255,255,255,0.92)",
            backdropFilter: "blur(6px)",
            WebkitBackdropFilter: "blur(6px)",
            boxShadow: "0 1px 0 rgba(255,255,255,1), 0 8px 18px rgba(0,40,90,0.12)",
            border: "1px solid rgba(255,255,255,0.9)",
            fontSize: 26,
            fontWeight: 300,
            lineHeight: 1,
            color: "#0a2540",
            transform: active ? "rotate(45deg) scale(1.05)" : "rotate(0deg)",
            transition: "transform 520ms cubic-bezier(0.16,1,0.3,1), background 220ms ease",
          }}
        >
          +
        </span>
      </span>
    </button>
  );
}
