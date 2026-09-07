"use client";

import {
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

import { BUBBLES, SCENE_SOURCES } from "./RadiatingOrbField";
import Orb from "./Orb";
import "./OrbAccumulationFooter.css";

type MotionOrb = {
  x: number;
  y: number;
  size: number;
  velocityX: number;
  velocityY: number;
  rotation: number;
  angularVelocity: number;
  grabbed: boolean;
  settled: boolean;
  restTime: number;
};

type DragState = {
  index: number;
  pointerId: number;
  offsetX: number;
  offsetY: number;
  lastX: number;
  lastY: number;
  lastTime: number;
  travelled: number;
};

type FieldSize = {
  width: number;
  height: number;
};

const INITIAL_DRAG: DragState = {
  index: -1,
  pointerId: -1,
  offsetX: 0,
  offsetY: 0,
  lastX: 0,
  lastY: 0,
  lastTime: 0,
  travelled: 0,
};

const FOOTER_IMAGE_WIDTH = 320;
const FOOTER_IMAGE_QUALITY = 78;

const ACCUMULATION_BUBBLES = (() => {
  const sorted = [...BUBBLES].sort((first, second) => second.size - first.size);
  const ordered = [] as typeof sorted;
  let start = 0;
  let end = sorted.length - 1;

  while (start <= end) {
    ordered.push(sorted[start]);
    start += 1;
    if (start <= end) {
      ordered.push(sorted[end]);
      end -= 1;
    }
  }

  return ordered;
})();

function clamp(value: number, minimum: number, maximum: number) {
  return Math.min(Math.max(value, minimum), maximum);
}

function imageSource(source: string) {
  // Local public/ assets serve directly. Remote footer artwork is requested as
  // a square WebP sized for a marble instead of downloading multi-megabyte
  // source PNGs into a dense pile.
  if (source.startsWith("/")) return source;
  const params = new URLSearchParams({
    src: source,
    width: String(FOOTER_IMAGE_WIDTH),
    quality: String(FOOTER_IMAGE_QUALITY),
  });
  return `/api/orb-image?${params.toString()}`;
}

const PRELOADED_IMAGE_SOURCES = [...new Set(SCENE_SOURCES.map(imageSource))];

function pileBubbleSize(diameter: number) {
  const scaled = diameter * 0.94;
  const minimum = Math.max(34, Math.round(scaled * 0.56));
  const preferred = (scaled / 8.1).toFixed(2);
  const maximum = Math.max(minimum, Math.round(scaled * 1.06));
  return `clamp(${minimum}px, ${preferred}vw, ${maximum}px)`;
}

function readFieldSize(field: HTMLDivElement): FieldSize | null {
  const rect = field.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return null;
  return { width: rect.width, height: rect.height };
}

// Tuned to feel like glass marbles: strong gravity, thin air, grippy
// contacts, and rolling resistance instead of syrupy global damping.
const GRAVITY = 2300;
const AIR_DRAG_X = 0.55;
const AIR_DRAG_Y = 0.92;
const AIR_SPIN_DAMPING = 0.5;
const WALL_RESTITUTION = 0.55;
const FLOOR_RESTITUTION = 0.5;
const FLOOR_BOUNCE_THRESHOLD = 110;
const CONTACT_RESTITUTION = 0.32;
const CONTACT_FRICTION = 0.3;
const ROLLING_RESISTANCE = 0.05;
const SETTLE_SPEED = 150;
const SETTLE_SPEED_SQ = SETTLE_SPEED * SETTLE_SPEED;
const SETTLE_SPIN = 130;
const SETTLE_REST_TIME = 0.3;
// The field hugs the settled pile — pile height plus a little throw room —
// so the footer sits at the page bottom with no tall void above it and the
// bottom row is never clipped.
const PILE_HEADROOM = 48;
const FIELD_MIN_HEIGHT = 200;

type Support = {
  index: number;
  x: number;
  y: number;
  size: number;
};

function isSupported(
  supports: Support[],
  fieldSize: FieldSize,
  index: number,
  x: number,
  y: number,
  size: number,
) {
  if (y + size >= fieldSize.height - 1) return true;
  const centerX = x + size * 0.5;
  const centerY = y + size * 0.5;
  for (let otherIndex = 0; otherIndex < supports.length; otherIndex += 1) {
    const other = supports[otherIndex];
    if (other.index === index || centerY >= other.y) continue;
    const dx = centerX - other.x;
    const dy = centerY - other.y;
    const maxDist = (size + other.size) * 0.5 + 12;
    if (dx * dx + dy * dy <= maxDist * maxDist) return true;
  }
  return false;
}

export default function OrbAccumulationFooter() {
  const fieldRef = useRef<HTMLDivElement>(null);
  const orbRefs = useRef<Array<HTMLDivElement | null>>([]);
  const motionsRef = useRef<MotionOrb[]>([]);
  const fieldSizeRef = useRef<FieldSize | null>(null);
  const lastWidthRef = useRef(0);
  const dragRef = useRef<DragState>(INITIAL_DRAG);
  const frameRef = useRef<number | null>(null);
  const lastFrameTimeRef = useRef<number | null>(null);
  const animateRef = useRef<(now: number) => void>(() => undefined);
  const [activeIndex, setActiveIndex] = useState(-1);
  // Last applied motion state per orb ("dragging" | "settled" | "flying").
  // zIndex / dataset / cheap-paint flags are only touched on transitions —
  // the per-frame hot path writes transform alone.
  const motionStateRef = useRef<string[]>([]);

  const renderOrbs = useCallback(() => {
    const states = motionStateRef.current;
    motionsRef.current.forEach((motion, index) => {
      const orb = orbRefs.current[index];
      if (!orb) return;
      orb.style.transform = `translate3d(${motion.x.toFixed(1)}px, ${motion.y.toFixed(1)}px, 0) rotate(${motion.rotation.toFixed(1)}deg)`;
      const state = motion.grabbed
        ? "dragging"
        : motion.settled
          ? "settled"
          : "flying";
      if (states[index] === state) return;
      states[index] = state;
      // Keep the grabbed orb in its authored pile order. It remains a
      // pointer-captured kinematic body, but is no longer painted above
      // every other marble while it is being moved through the pile.
      orb.style.zIndex = motion.grabbed
        ? String(10 + index)
        : String(10 + index + (motion.settled ? 0 : 40));
      orb.dataset.motion = state;
      // While an orb moves, drop its most expensive paint work
      // (backdrop sampling, drop shadows). Restored on settle.
      const inner = orb.firstElementChild as HTMLElement | null;
      if (state === "settled") {
        inner?.removeAttribute("data-cheap");
      } else {
        inner?.setAttribute("data-cheap", "true");
      }
    });
  }, []);

  const stopAnimation = useCallback(() => {
    if (frameRef.current !== null) {
      cancelAnimationFrame(frameRef.current);
      frameRef.current = null;
    }
    lastFrameTimeRef.current = null;
  }, []);

  // Advances the simulation one step. Shared by the rAF loop and the
  // instant pre-settle on mount. Returns true while anything still moves.
  const stepPhysics = useCallback((delta: number) => {
    const fieldSize = fieldSizeRef.current;
    if (!fieldSize) return false;

    motionsRef.current.forEach((motion) => {
      if (motion.grabbed || motion.settled) return;

      motion.velocityY += GRAVITY * delta;
      motion.x += motion.velocityX * delta;
      motion.y += motion.velocityY * delta;
      motion.rotation += motion.angularVelocity * delta;
      // Thin air: barely slows flight; rolling resistance stops piles.
      motion.velocityX *= Math.pow(AIR_DRAG_X, delta);
      motion.velocityY *= Math.pow(AIR_DRAG_Y, delta);
      motion.angularVelocity *= Math.pow(AIR_SPIN_DAMPING, delta);

      const radius = Math.max(motion.size * 0.5, 1);
      if (motion.x < 0) {
        motion.x = 0;
        motion.velocityX = Math.abs(motion.velocityX) * WALL_RESTITUTION;
        motion.angularVelocity += ((motion.velocityY / radius) * 57.2958) * 0.2;
      } else if (motion.x + motion.size > fieldSize.width) {
        motion.x = fieldSize.width - motion.size;
        motion.velocityX = -Math.abs(motion.velocityX) * WALL_RESTITUTION;
        motion.angularVelocity -= ((motion.velocityY / radius) * 57.2958) * 0.2;
      }

      if (motion.y < 0) {
        motion.y = 0;
        motion.velocityY = Math.abs(motion.velocityY) * WALL_RESTITUTION;
      } else if (motion.y + motion.size > fieldSize.height - 1) {
        motion.y = fieldSize.height - motion.size;
        if (Math.abs(motion.velocityY) > FLOOR_BOUNCE_THRESHOLD) {
          motion.restTime = 0;
          motion.velocityY = -Math.abs(motion.velocityY) * FLOOR_RESTITUTION;
          // Bounces pick up rolling spin from sideways motion.
          motion.angularVelocity +=
            ((motion.velocityX / radius) * 57.2958 - motion.angularVelocity) * 0.35;
        } else {
          motion.velocityY = 0;
        }
      }
    });

    // Resolve full circle contacts so momentum travels through the pile. A
    // settled orb acts like a heavy body until a hard impact wakes it up.
    // Pointer moves use a zero-duration step, so three contact passes push a
    // dragged orb through a short chain instead of letting it tunnel through.
    const contactPasses = delta === 0 ? 3 : 1;
    for (let contactPass = 0; contactPass < contactPasses; contactPass += 1) {
      for (let firstIndex = 0; firstIndex < motionsRef.current.length; firstIndex += 1) {
        const firstOrb = motionsRef.current[firstIndex];
        for (let secondIndex = firstIndex + 1; secondIndex < motionsRef.current.length; secondIndex += 1) {
          const secondOrb = motionsRef.current[secondIndex];
          if (firstOrb.grabbed && secondOrb.grabbed) continue;
          if (firstOrb.settled && secondOrb.settled) continue;

          const distanceX = (secondOrb.x + secondOrb.size * 0.5) - (firstOrb.x + firstOrb.size * 0.5);
          const distanceY = (secondOrb.y + secondOrb.size * 0.5) - (firstOrb.y + firstOrb.size * 0.5);
          const minimumDistance = (firstOrb.size + secondOrb.size) * 0.5;
          // Broad phase on squared distance — skips the sqrt for separated pairs.
          const distSq = distanceX * distanceX + distanceY * distanceY;
          if (distSq >= minimumDistance * minimumDistance) continue;
          const distance = Math.sqrt(distSq);

          // A grabbed orb is a kinematic body controlled by the pointer. Any
          // resting neighbor it overlaps must become dynamic before the mass
          // solve, otherwise both bodies have zero inverse mass and the
          // original contact was silently skipped.
          if (firstOrb.grabbed !== secondOrb.grabbed) {
            const restingOrb = firstOrb.grabbed ? secondOrb : firstOrb;
            if (restingOrb.settled) {
              restingOrb.settled = false;
              restingOrb.restTime = 0;
            }
          }

          const normalX = distance > 0.001 ? distanceX / distance : 1;
          const normalY = distance > 0.001 ? distanceY / distance : 0;
          const separation = minimumDistance - distance;
          const relativeVelocityX = secondOrb.velocityX - firstOrb.velocityX;
          const relativeVelocityY = secondOrb.velocityY - firstOrb.velocityY;
          const normalVelocity = relativeVelocityX * normalX + relativeVelocityY * normalY;

          if (normalVelocity < -160) {
            if (firstOrb.settled && !firstOrb.grabbed) {
              firstOrb.settled = false;
              firstOrb.restTime = 0;
            }
            if (secondOrb.settled && !secondOrb.grabbed) {
              secondOrb.settled = false;
              secondOrb.restTime = 0;
            }
          }

          const firstInverseMass = firstOrb.grabbed || firstOrb.settled
            ? 0
            : 1 / Math.max(firstOrb.size * firstOrb.size, 1);
          const secondInverseMass = secondOrb.grabbed || secondOrb.settled
            ? 0
            : 1 / Math.max(secondOrb.size * secondOrb.size, 1);
          const inverseMassTotal = firstInverseMass + secondInverseMass;
          if (inverseMassTotal <= 0) continue;

          firstOrb.x -= normalX * separation * (firstInverseMass / inverseMassTotal);
          firstOrb.y -= normalY * separation * (firstInverseMass / inverseMassTotal);
          secondOrb.x += normalX * separation * (secondInverseMass / inverseMassTotal);
          secondOrb.y += normalY * separation * (secondInverseMass / inverseMassTotal);

          if (normalVelocity >= 0) continue;
          const normalImpulse = -(1 + CONTACT_RESTITUTION) * normalVelocity / inverseMassTotal;
          firstOrb.velocityX -= normalImpulse * normalX * firstInverseMass;
          firstOrb.velocityY -= normalImpulse * normalY * firstInverseMass;
          secondOrb.velocityX += normalImpulse * normalX * secondInverseMass;
          secondOrb.velocityY += normalImpulse * normalY * secondInverseMass;

          const tangentX = -normalY;
          const tangentY = normalX;
          const tangentVelocity = relativeVelocityX * tangentX + relativeVelocityY * tangentY;
          const tangentImpulse = clamp(
            -tangentVelocity / inverseMassTotal,
            -normalImpulse * CONTACT_FRICTION,
            normalImpulse * CONTACT_FRICTION,
          );
          firstOrb.velocityX -= tangentImpulse * tangentX * firstInverseMass;
          firstOrb.velocityY -= tangentImpulse * tangentY * firstInverseMass;
          secondOrb.velocityX += tangentImpulse * tangentX * secondInverseMass;
          secondOrb.velocityY += tangentImpulse * tangentY * secondInverseMass;
        }
      }
    }

    motionsRef.current.forEach((motion) => {
      if (motion.grabbed) return;
      motion.x = clamp(motion.x, 0, Math.max(0, fieldSize.width - motion.size));
      motion.y = clamp(motion.y, 0, Math.max(0, fieldSize.height - motion.size));
    });

    // Settled + held orbs never move mid-frame: snapshot once as anchors.
    const supports: Support[] = [];
    let anyAwake = false;
    motionsRef.current.forEach((motion, motionIndex) => {
      if (motion.grabbed || motion.settled) {
        supports.push({
          index: motionIndex,
          x: motion.x + motion.size * 0.5,
          y: motion.y + motion.size * 0.5,
          size: motion.size,
        });
      } else {
        anyAwake = true;
      }
    });

    // While anything moves, orbs that lost their perch (e.g. the orb below
    // was dragged out) wake up instead of hovering mid-air.
    if (anyAwake) {
      motionsRef.current.forEach((motion, motionIndex) => {
        if (motion.grabbed || !motion.settled) return;
        if (
          isSupported(
            supports,
            fieldSize,
            motionIndex,
            motion.x,
            motion.y,
            motion.size,
          )
        ) {
          return;
        }
        motion.settled = false;
        motion.restTime = 0;
      });
    }

    motionsRef.current.forEach((motion, motionIndex) => {
      if (motion.grabbed || motion.settled) return;
      const supported = isSupported(
        supports,
        fieldSize,
        motionIndex,
        motion.x,
        motion.y,
        motion.size,
      );
      if (supported) {
        // Rolling resistance + roll coupling: spin eases toward the
        // rolling-without-slipping rate instead of damping to zero.
        motion.velocityX *= Math.pow(ROLLING_RESISTANCE, delta);
        const rollingSpin =
          (motion.velocityX / Math.max(motion.size * 0.5, 1)) * 57.2958;
        motion.angularVelocity +=
          (rollingSpin - motion.angularVelocity) * Math.min(1, 10 * delta);
      }
      const lowEnergy =
        motion.velocityX * motion.velocityX + motion.velocityY * motion.velocityY
          < SETTLE_SPEED_SQ
        && Math.abs(motion.angularVelocity) < SETTLE_SPIN;

      if (supported && lowEnergy) {
        motion.restTime += delta;
        if (motion.restTime > SETTLE_REST_TIME) {
          motion.velocityX = 0;
          motion.velocityY = 0;
          motion.angularVelocity = 0;
          motion.settled = true;
        }
      } else {
        motion.restTime = 0;
      }
    });

    return motionsRef.current.some((motion) => !motion.grabbed && !motion.settled);
  }, []);

  const animate = useCallback((now: number) => {
    const field = fieldRef.current;
    if (!field || !fieldSizeRef.current) {
      stopAnimation();
      return;
    }

    const previousTime = lastFrameTimeRef.current ?? now;
    const delta = clamp((now - previousTime) / 1000, 0, 0.034);
    lastFrameTimeRef.current = now;
    // Two half-steps: stiffer piles, no tunneling on hard throws.
    const half = delta * 0.5;
    stepPhysics(half);
    const moving = stepPhysics(half);
    renderOrbs();
    if (moving) {
      frameRef.current = requestAnimationFrame((nextNow) => animateRef.current(nextNow));
    } else {
      stopAnimation();
    }
  }, [renderOrbs, stepPhysics, stopAnimation]);

  const startAnimation = useCallback(() => {
    if (frameRef.current !== null) return;
    lastFrameTimeRef.current = null;
    frameRef.current = requestAnimationFrame((nextNow) => animateRef.current(nextNow));
  }, []);

  // Resizes the field to hug the settled pile plus throw room, then
  // re-anchors every orb by the same delta — without the shift, a shrink
  // would leave the bottom row buried below the new floor where
  // overflow:hidden clips it.
  const fitFieldToPile = useCallback(() => {
    const field = fieldRef.current;
    const size = fieldSizeRef.current;
    if (!field || !size || motionsRef.current.length === 0) return;
    let top = Infinity;
    let bottom = -Infinity;
    for (const motion of motionsRef.current) {
      top = Math.min(top, motion.y);
      bottom = Math.max(bottom, motion.y + motion.size);
    }
    if (!Number.isFinite(top)) return;
    const nextHeight = Math.max(
      FIELD_MIN_HEIGHT,
      Math.round(bottom - top + PILE_HEADROOM),
    );
    const shift = nextHeight - size.height;
    if (shift !== 0) {
      motionsRef.current = motionsRef.current.map((motion) => ({
        ...motion,
        y: clamp(motion.y + shift, 0, Math.max(0, nextHeight - motion.size)),
      }));
    }
    field.style.height = `${nextHeight}px`;
    fieldSizeRef.current = { width: size.width, height: nextHeight };
    renderOrbs();
  }, [renderOrbs]);

  // Pre-settles the pile on mount: the grid from layoutOrbs is re-simulated
  // to rest synchronously so orbs appear in an organic pile with no animation.
  const settlePileInstantly = useCallback(() => {
    const fieldSize = fieldSizeRef.current;
    if (!fieldSize || motionsRef.current.length !== BUBBLES.length) {
      return;
    }

    // Reduced-motion users get the composed grid pile as-is: no drop, no
    // simulation, same settled look.
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      renderOrbs();
      fitFieldToPile();
      return;
    }

    motionsRef.current.forEach((motion, index) => {
      const lane = (index * 0.61803398875 + 0.17) % 1;
      const maxX = Math.max(0, fieldSize.width - motion.size);
      motion.x = clamp(lane * maxX, 0, maxX);
      motion.y = -motion.size - (index % 7) * 28 - Math.floor(index / 7) * 62;
      motion.velocityX = Math.sin(index * 2.17) * 80;
      motion.velocityY = 0;
      motion.rotation = ((index * 17) % 11 - 5) * 2.4;
      motion.angularVelocity = Math.sin(index * 1.83) * 120;
      motion.grabbed = false;
      motion.settled = false;
      motion.restTime = 0;
    });

    // 900 steps (15s of sim time) is plenty: the early-exit above breaks as
    // soon as everything rests, typically within a few hundred steps. The old
    // 1800-step budget only burned main-thread time on already-settled piles.
    for (let step = 0; step < 900; step += 1) {
      if (!stepPhysics(1 / 60)) break;
    }
    // Safety net: anything still moving drops straight to the floor instead
    // of hovering — the pile never renders mid-air.
    motionsRef.current.forEach((motion) => {
      if (motion.settled) return;
      motion.x = clamp(motion.x, 0, Math.max(0, fieldSize.width - motion.size));
      motion.y = Math.max(0, fieldSize.height - motion.size);
      motion.velocityX = 0;
      motion.velocityY = 0;
      motion.angularVelocity = 0;
      motion.settled = true;
      motion.restTime = 0;
    });

    renderOrbs();
    fitFieldToPile();
  }, [fitFieldToPile, renderOrbs, stepPhysics]);

  useEffect(() => {
    animateRef.current = animate;
  }, [animate]);

  const layoutOrbs = useCallback(() => {
    const field = fieldRef.current;
    if (!field) return;
    const nextSize = readFieldSize(field);
    if (!nextSize) return;

    const previousSize = fieldSizeRef.current;
    const existingMotions = motionsRef.current;
    if (previousSize && existingMotions.length === BUBBLES.length) {
      const scaleX = nextSize.width / Math.max(previousSize.width, 1);
      const scaleY = nextSize.height / Math.max(previousSize.height, 1);
      existingMotions.forEach((motion, index) => {
        motion.size = orbRefs.current[index]?.offsetWidth || motion.size;
        motion.x = clamp(motion.x * scaleX, 0, Math.max(0, nextSize.width - motion.size));
        motion.y = clamp(motion.y * scaleY, 0, Math.max(0, nextSize.height - motion.size));
      });
      fieldSizeRef.current = nextSize;
      renderOrbs();
      fitFieldToPile();
      return;
    }

    // First mount: derive the field height from the content (rows × step +
    // tallest orb) instead of the CSS placeholder, so the grid never clamps
    // rows on top of each other and the footer opens at pile height.
    const columnCount = Math.max(9, Math.ceil(nextSize.width / 116));
    const rowStep = clamp(nextSize.width * 0.15, 52, 180);
    const orbSizes = ACCUMULATION_BUBBLES.map(
      (bubble, index) => orbRefs.current[index]?.offsetWidth || bubble.size,
    );
    const totalRows = Math.ceil(BUBBLES.length / columnCount);
    const pileHeight = (totalRows - 1) * rowStep + Math.max(...orbSizes);
    const size = {
      width: nextSize.width,
      height: Math.max(FIELD_MIN_HEIGHT, Math.round(pileHeight + PILE_HEADROOM)),
    };
    field.style.height = `${size.height}px`;
    motionsRef.current = ACCUMULATION_BUBBLES.map((bubble, index) => {
      const orbSize = orbSizes[index];
      const row = Math.floor(index / columnCount);
      const column = index % columnCount;
      const rowCount = Math.min(columnCount, BUBBLES.length - row * columnCount);
      const jitterX = ((index * 17) % 13) - 6;
      const jitterY = ((index * 29) % 9) - 4;
      const x = clamp(
        ((column + 0.5) / rowCount) * size.width - orbSize * 0.5 + jitterX,
        0,
        Math.max(0, size.width - orbSize),
      );
      const y = clamp(
        size.height - orbSize - row * rowStep + jitterY,
        0,
        Math.max(0, size.height - orbSize),
      );

      return {
        x,
        y,
        size: orbSize,
        velocityX: 0,
        velocityY: 0,
        rotation: (index % 5) * 1.8 - 3.6,
        angularVelocity: 0,
        grabbed: false,
        settled: true,
        restTime: 0,
      };
    });
    fieldSizeRef.current = size;
    field.dataset.ready = "true";
    renderOrbs();
  }, [fitFieldToPile, renderOrbs]);

  useEffect(() => {
    const field = fieldRef.current;
    if (!field) return;

    layoutOrbs();
    lastWidthRef.current = field.clientWidth;
    // The drop simulation is pure main-thread physics (~hundreds of collision
    // passes). The grid pile from layoutOrbs is already settled and correct,
    // so defer the organic re-settle until the browser is idle: identical
    // final pile, zero first-paint blocking.
    const scheduleIdle = (
      callback: () => void,
    ): { cancel: () => void } => {
      const idleWindow = window as unknown as {
        requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
        cancelIdleCallback?: (id: number) => void;
      };
      if (typeof idleWindow.requestIdleCallback === "function") {
        const id = idleWindow.requestIdleCallback(callback, { timeout: 1200 });
        return {
          cancel: () => idleWindow.cancelIdleCallback?.(id),
        };
      }
      const id = window.setTimeout(callback, 0);
      return { cancel: () => window.clearTimeout(id) };
    };
    const idleSettle = scheduleIdle(() => {
      // A user interaction before idle work runs wins: never yank a dragged
      // or flying orb back to the simulated spawn.
      if (dragRef.current.index !== -1 || frameRef.current !== null) return;
      settlePileInstantly();
    });
    // fitFieldToPile() writes field height, which would otherwise re-trigger
    // this observer and rescale the pile in a feedback loop. Width-only
    // relayout converges: height follows the pile, never leads it.
    const resizeObserver = new ResizeObserver(() => {
      const nextWidth = field.clientWidth;
      if (Math.abs(nextWidth - lastWidthRef.current) <= 1) return;
      lastWidthRef.current = nextWidth;
      layoutOrbs();
    });
    resizeObserver.observe(field);

    return () => {
      idleSettle.cancel();
      resizeObserver.disconnect();
      stopAnimation();
    };
  }, [layoutOrbs, settlePileInstantly, stopAnimation]);

  // No entrance animation: orbs render directly in their settled pile.
  // The physics loop only runs for user interactions (drag / throw / nudge).

  const pointerPosition = (event: ReactPointerEvent<HTMLDivElement>) => {
    const field = fieldRef.current;
    if (!field) return { x: event.clientX, y: event.clientY };
    const rect = field.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };

  const handlePointerDown = (index: number, event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    const motion = motionsRef.current[index];
    if (!motion) return;

    event.preventDefault();
    const pointer = pointerPosition(event);
    motion.grabbed = true;
    motion.settled = false;
    motion.restTime = 0;
    motion.velocityX = 0;
    motion.velocityY = 0;
    dragRef.current = {
      index,
      pointerId: event.pointerId,
      offsetX: pointer.x - motion.x,
      offsetY: pointer.y - motion.y,
      lastX: pointer.x,
      lastY: pointer.y,
      lastTime: event.timeStamp,
      travelled: 0,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    setActiveIndex(index);
    renderOrbs();
  };

  const handlePointerMove = (index: number, event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (drag.index !== index || drag.pointerId !== event.pointerId) return;
    const motion = motionsRef.current[index];
    const fieldSize = fieldSizeRef.current;
    if (!motion || !fieldSize) return;

    event.preventDefault();
    const pointer = pointerPosition(event);
    const now = Math.max(event.timeStamp, drag.lastTime + 1);
    const delta = Math.max((now - drag.lastTime) / 1000, 0.001);
    const nextX = pointer.x - drag.offsetX;
    const nextY = pointer.y - drag.offsetY;
    drag.travelled = Math.max(
      drag.travelled,
      Math.hypot(nextX - motion.x, nextY - motion.y),
    );
    const targetX = clamp(nextX, -motion.size * 0.20, fieldSize.width - motion.size + motion.size * 0.20);
    const targetY = clamp(nextY, -motion.size * 0.20, fieldSize.height - motion.size + motion.size * 0.20);
    motion.velocityX = clamp((pointer.x - drag.lastX) / delta, -1300, 1300);
    motion.velocityY = clamp((pointer.y - drag.lastY) / delta, -1300, 1300);
    motion.rotation += motion.velocityX * delta * 0.018;
    drag.lastX = pointer.x;
    drag.lastY = pointer.y;
    drag.lastTime = now;

    // Sweep the kinematic body along the pointer path. A single large pointer
    // jump could otherwise move from one side of a neighbor to the other
    // without ever entering a colliding frame.
    const startX = motion.x;
    const startY = motion.y;
    const distance = Math.hypot(targetX - startX, targetY - startY);
    const dragSteps = Math.min(10, Math.max(1, Math.ceil(distance / Math.max(motion.size * 0.35, 14))));
    let pileMoving = false;
    for (let dragStep = 1; dragStep <= dragSteps; dragStep += 1) {
      const progress = dragStep / dragSteps;
      motion.x = startX + (targetX - startX) * progress;
      motion.y = startY + (targetY - startY) * progress;
      pileMoving = stepPhysics(0) || pileMoving;
    }
    renderOrbs();
    if (pileMoving) startAnimation();
  };

  const finishPointer = (index: number, event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (drag.index !== index || drag.pointerId !== event.pointerId) return;
    const motion = motionsRef.current[index];
    if (!motion) return;

    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    const wasTap = drag.travelled < 8;
    motion.grabbed = false;
    motion.restTime = 0;
    if (wasTap) {
      motion.velocityX = clamp((index % 2 === 0 ? 1 : -1) * 120, -260, 260);
      motion.velocityY = -260;
      motion.angularVelocity = (index % 2 === 0 ? 1 : -1) * 80;
    } else {
      motion.velocityX = clamp(motion.velocityX, -1100, 1100);
      motion.velocityY = clamp(motion.velocityY, -1100, 1100);
      motion.angularVelocity = clamp(motion.velocityX * 0.11, -150, 150);
    }
    dragRef.current = INITIAL_DRAG;
    setActiveIndex(-1);
    renderOrbs();
    startAnimation();
  };

  const handlePointerCancel = (index: number, event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (drag.index !== index || drag.pointerId !== event.pointerId) return;
    const motion = motionsRef.current[index];
    if (!motion) return;
    motion.grabbed = false;
    motion.restTime = 0;
    motion.velocityX = 0;
    motion.velocityY = -180;
    motion.angularVelocity = 0;
    dragRef.current = INITIAL_DRAG;
    setActiveIndex(-1);
    renderOrbs();
    startAnimation();
  };

  const handleKeyDown = (index: number, event: React.KeyboardEvent<HTMLDivElement>) => {
    const motion = motionsRef.current[index];
    const fieldSize = fieldSizeRef.current;
    if (!motion || !fieldSize) return;

    const step = event.shiftKey ? 56 : 28;
    if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Enter", " "].includes(event.key)) {
      event.preventDefault();
    } else {
      return;
    }

    if (event.key === "Enter" || event.key === " ") {
      motion.velocityY = -260;
      motion.velocityX = index % 2 === 0 ? 110 : -110;
      motion.angularVelocity = index % 2 === 0 ? 70 : -70;
      motion.settled = false;
      motion.restTime = 0;
    } else {
      const horizontal = event.key === "ArrowLeft" ? -step : event.key === "ArrowRight" ? step : 0;
      const vertical = event.key === "ArrowUp" ? -step : event.key === "ArrowDown" ? step : 0;
      motion.x = clamp(motion.x + horizontal, 0, Math.max(0, fieldSize.width - motion.size));
      motion.y = clamp(motion.y + vertical, 0, Math.max(0, fieldSize.height - motion.size));
      motion.settled = true;
    }
    renderOrbs();
    startAnimation();
  };

  return (
    <>
      {PRELOADED_IMAGE_SOURCES.map((source) => (
        <link key={source} rel="preload" as="image" href={source} />
      ))}
      <footer aria-label="Collected orb footer" className="orbAccumulationFooter">
        <div
          ref={fieldRef}
          className="orbPlayground"
          data-ready="false"
        >
          <div className="orbPile">
            {ACCUMULATION_BUBBLES.map((bubble, index) => {
              const source = SCENE_SOURCES[bubble.source % SCENE_SOURCES.length];
              return (
                <div
                  key={`${bubble.source}-${index}`}
                  ref={(node) => {
                    orbRefs.current[index] = node;
                  }}
                  className="pileOrb"
                  role="button"
                  tabIndex={0}
                  aria-label={`Move collected orb ${index + 1}`}
                  aria-grabbed={activeIndex === index}
                  style={{ "--pile-size": pileBubbleSize(bubble.size) } as CSSProperties}
                  onPointerDown={(event) => handlePointerDown(index, event)}
                  onPointerMove={(event) => handlePointerMove(index, event)}
                  onPointerUp={(event) => finishPointer(index, event)}
                  onPointerCancel={(event) => handlePointerCancel(index, event)}
                  onKeyDown={(event) => handleKeyDown(index, event)}
                >
                  <Orb
                    src={imageSource(source)}
                    alt=""
                    size="var(--pile-size)"
                    colors={["#ffffff", "#dbe8f1", "#b6c7d6"]}
                    eager={index < 8}
                    tilt={false}
                  />
                </div>
              );
            })}
          </div>
        </div>
      </footer>
    </>
  );
}
