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
import styles from "../page.module.css";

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
  return `/api/orb-image?src=${encodeURIComponent(source)}`;
}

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

export default function OrbAccumulationFooter() {
  const fieldRef = useRef<HTMLDivElement>(null);
  const orbRefs = useRef<Array<HTMLDivElement | null>>([]);
  const motionsRef = useRef<MotionOrb[]>([]);
  const fieldSizeRef = useRef<FieldSize | null>(null);
  const dragRef = useRef<DragState>(INITIAL_DRAG);
  const frameRef = useRef<number | null>(null);
  const lastFrameTimeRef = useRef<number | null>(null);
  const animateRef = useRef<(now: number) => void>(() => undefined);
  const hasDroppedRef = useRef(false);
  const [activeIndex, setActiveIndex] = useState(-1);

  const renderOrbs = useCallback(() => {
    motionsRef.current.forEach((motion, index) => {
      const orb = orbRefs.current[index];
      if (!orb) return;
      orb.style.transform = `translate3d(${motion.x.toFixed(2)}px, ${motion.y.toFixed(2)}px, 0) rotate(${motion.rotation.toFixed(2)}deg)`;
      orb.style.zIndex = motion.grabbed
        ? "100"
        : String(10 + index + (motion.settled ? 0 : 40));
      orb.dataset.motion = motion.grabbed
        ? "dragging"
        : motion.settled ? "settled" : "flying";
    });
  }, []);

  const stopAnimation = useCallback(() => {
    if (frameRef.current !== null) {
      cancelAnimationFrame(frameRef.current);
      frameRef.current = null;
    }
    lastFrameTimeRef.current = null;
  }, []);

  const animate = useCallback((now: number) => {
    const field = fieldRef.current;
    const fieldSize = fieldSizeRef.current;
    if (!field || !fieldSize) {
      stopAnimation();
      return;
    }

    const previousTime = lastFrameTimeRef.current ?? now;
    const delta = clamp((now - previousTime) / 1000, 0, 0.034);
    lastFrameTimeRef.current = now;
    motionsRef.current.forEach((motion) => {
      if (motion.grabbed || motion.settled) return;

      motion.velocityY += 1120 * delta;
      motion.x += motion.velocityX * delta;
      motion.y += motion.velocityY * delta;
      motion.rotation += motion.angularVelocity * delta;
      motion.velocityX *= Math.pow(0.18, delta);
      motion.velocityY *= Math.pow(0.46, delta);
      motion.angularVelocity *= Math.pow(0.2, delta);

      if (motion.x < 0) {
        motion.x = 0;
        motion.velocityX = Math.abs(motion.velocityX) * 0.68;
      } else if (motion.x + motion.size > fieldSize.width) {
        motion.x = fieldSize.width - motion.size;
        motion.velocityX = -Math.abs(motion.velocityX) * 0.68;
      }

      if (motion.y < 0) {
        motion.y = 0;
        motion.velocityY = Math.abs(motion.velocityY) * 0.64;
      } else if (motion.y + motion.size > fieldSize.height - 1) {
        motion.y = fieldSize.height - motion.size;
        if (Math.abs(motion.velocityY) > 100) {
          motion.restTime = 0;
          motion.velocityY = -Math.abs(motion.velocityY) * 0.54;
        } else {
          motion.velocityY = 0;
          motion.velocityX *= Math.pow(0.08, delta);
          motion.angularVelocity *= Math.pow(0.06, delta);
        }
      }
    });

    // Resolve full circle contacts so momentum travels through the pile. A
    // settled orb acts like a heavy body until a hard impact wakes it up.
    for (let firstIndex = 0; firstIndex < motionsRef.current.length; firstIndex += 1) {
      const firstOrb = motionsRef.current[firstIndex];
      for (let secondIndex = firstIndex + 1; secondIndex < motionsRef.current.length; secondIndex += 1) {
        const secondOrb = motionsRef.current[secondIndex];
        if (firstOrb.grabbed && secondOrb.grabbed) continue;
        if (firstOrb.settled && secondOrb.settled) continue;

        const distanceX = (secondOrb.x + secondOrb.size * 0.5) - (firstOrb.x + firstOrb.size * 0.5);
        const distanceY = (secondOrb.y + secondOrb.size * 0.5) - (firstOrb.y + firstOrb.size * 0.5);
        const distance = Math.hypot(distanceX, distanceY);
        const minimumDistance = (firstOrb.size + secondOrb.size) * 0.5;
        if (distance >= minimumDistance) continue;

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
        const normalImpulse = -(1 + 0.42) * normalVelocity / inverseMassTotal;
        firstOrb.velocityX -= normalImpulse * normalX * firstInverseMass;
        firstOrb.velocityY -= normalImpulse * normalY * firstInverseMass;
        secondOrb.velocityX += normalImpulse * normalX * secondInverseMass;
        secondOrb.velocityY += normalImpulse * normalY * secondInverseMass;

        const tangentX = -normalY;
        const tangentY = normalX;
        const tangentVelocity = relativeVelocityX * tangentX + relativeVelocityY * tangentY;
        const tangentImpulse = clamp(
          -tangentVelocity / inverseMassTotal,
          -normalImpulse * 0.12,
          normalImpulse * 0.12,
        );
        firstOrb.velocityX -= tangentImpulse * tangentX * firstInverseMass;
        firstOrb.velocityY -= tangentImpulse * tangentY * firstInverseMass;
        secondOrb.velocityX += tangentImpulse * tangentX * secondInverseMass;
        secondOrb.velocityY += tangentImpulse * tangentY * secondInverseMass;
      }
    }

    motionsRef.current.forEach((motion) => {
      if (motion.grabbed) return;
      motion.x = clamp(motion.x, 0, Math.max(0, fieldSize.width - motion.size));
      motion.y = clamp(motion.y, 0, Math.max(0, fieldSize.height - motion.size));
    });

    motionsRef.current.forEach((motion, motionIndex) => {
      if (motion.grabbed || motion.settled) return;
      const centerX = motion.x + motion.size * 0.5;
      const centerY = motion.y + motion.size * 0.5;
      const supported = motion.y + motion.size >= fieldSize.height - 1 || motionsRef.current.some((other, otherIndex) => {
        if (motionIndex === otherIndex || !other.settled) return false;
        const otherCenterX = other.x + other.size * 0.5;
        const otherCenterY = other.y + other.size * 0.5;
        const distance = Math.hypot(centerX - otherCenterX, centerY - otherCenterY);
        return centerY < otherCenterY && distance <= (motion.size + other.size) * 0.5 + 12;
      });
      if (supported) {
        motion.velocityX *= Math.pow(0.002, delta);
        motion.angularVelocity *= Math.pow(0.002, delta);
      }
      const lowEnergy = Math.hypot(motion.velocityX, motion.velocityY) < 160
        && Math.abs(motion.angularVelocity) < 110;

      if (supported && lowEnergy) {
        motion.restTime += delta;
        if (motion.restTime > 0.28) {
          motion.velocityX = 0;
          motion.velocityY = 0;
          motion.angularVelocity = 0;
          motion.settled = true;
        }
      } else {
        motion.restTime = 0;
      }
    });

    renderOrbs();
    const moving = motionsRef.current.some((motion) => !motion.grabbed && !motion.settled);
    if (moving) {
      frameRef.current = requestAnimationFrame((nextNow) => animateRef.current(nextNow));
    } else {
      field.dataset.dropState = "settled";
      stopAnimation();
    }
  }, [renderOrbs, stopAnimation]);

  const startAnimation = useCallback(() => {
    if (fieldRef.current) fieldRef.current.dataset.dropState = "dropping";
    if (frameRef.current !== null) return;
    lastFrameTimeRef.current = null;
    frameRef.current = requestAnimationFrame((nextNow) => animateRef.current(nextNow));
  }, []);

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
      return;
    }

    const columnCount = Math.max(9, Math.ceil(nextSize.width / 116));
    const rowStep = clamp(nextSize.width * 0.15, 52, 180);
    motionsRef.current = ACCUMULATION_BUBBLES.map((bubble, index) => {
      const orbSize = orbRefs.current[index]?.offsetWidth || bubble.size;
      const row = Math.floor(index / columnCount);
      const column = index % columnCount;
      const rowCount = Math.min(columnCount, BUBBLES.length - row * columnCount);
      const jitterX = ((index * 17) % 13) - 6;
      const jitterY = ((index * 29) % 9) - 4;
      const x = clamp(
        ((column + 0.5) / rowCount) * nextSize.width - orbSize * 0.5 + jitterX,
        0,
        Math.max(0, nextSize.width - orbSize),
      );
      const y = clamp(
        nextSize.height - orbSize - row * rowStep + jitterY,
        0,
        Math.max(0, nextSize.height - orbSize),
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
    fieldSizeRef.current = nextSize;
    field.dataset.ready = "true";
    renderOrbs();
  }, [renderOrbs]);

  const dropPile = useCallback(() => {
    const field = fieldRef.current;
    const fieldSize = fieldSizeRef.current;
    if (
      hasDroppedRef.current ||
      !field ||
      !fieldSize ||
      motionsRef.current.length !== BUBBLES.length
    ) {
      return;
    }

    hasDroppedRef.current = true;
    stopAnimation();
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
    field.dataset.dropState = "dropping";
    renderOrbs();
    startAnimation();
  }, [renderOrbs, startAnimation, stopAnimation]);

  useEffect(() => {
    const field = fieldRef.current;
    if (!field) return;

    layoutOrbs();
    const resizeObserver = new ResizeObserver(layoutOrbs);
    resizeObserver.observe(field);

    return () => {
      resizeObserver.disconnect();
      stopAnimation();
    };
  }, [layoutOrbs, stopAnimation]);

  useEffect(() => {
    const field = fieldRef.current;
    if (!field) return;

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      field.dataset.dropState = "reduced-motion";
      return;
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        const page = field.closest<HTMLElement>("[data-entry]");
        if (
          page?.dataset.entry !== "entered"
          || !entry?.isIntersecting
          || entry.intersectionRatio < 0.08
        ) {
          return;
        }
        dropPile();
      },
      { threshold: 0.08 },
    );
    observer.observe(field);

    return () => observer.disconnect();
  }, [dropPile]);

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
    motion.x = clamp(nextX, -motion.size * 0.20, fieldSize.width - motion.size + motion.size * 0.20);
    motion.y = clamp(nextY, -motion.size * 0.20, fieldSize.height - motion.size + motion.size * 0.20);
    motion.velocityX = clamp((pointer.x - drag.lastX) / delta, -1300, 1300);
    motion.velocityY = clamp((pointer.y - drag.lastY) / delta, -1300, 1300);
    motion.rotation += motion.velocityX * delta * 0.018;
    drag.lastX = pointer.x;
    drag.lastY = pointer.y;
    drag.lastTime = now;
    renderOrbs();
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
    <footer className={styles.footer} aria-label="Collected orb footer">
      <div className={styles.footerPanel}>
        <div className={styles.footerTopRow}>
          <span className={styles.footerWordmark}>govi<span aria-hidden="true">.</span></span>
          <button
            className={styles.footerTopButton}
            type="button"
            onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
          >
            back to top <span aria-hidden="true">↗</span>
          </button>
        </div>

        <div className={styles.footerCopy}>
          <p className={styles.footerKicker}>everything ends up somewhere.</p>
          <p className={styles.footerDescription}>
            the orbs from the top found their way down here. pick one up, drag it around, and throw it into the pile.
          </p>
        </div>

        <div className={styles.footerBottomRow}>
          <nav className={styles.footerLinks} aria-label="Footer links">
            <a href="mailto:hello@example.com">email</a>
            <span aria-hidden="true">·</span>
            <a href="https://x.com/your-handle">x</a>
            <span aria-hidden="true">·</span>
            <a href="https://github.com/your-handle">github</a>
          </nav>
          <span className={styles.footerMeta}>full-stack, unfortunately</span>
        </div>
      </div>

      <div
        ref={fieldRef}
        className={styles.orbPlayground}
        data-ready="false"
        data-drop-state="ready"
        data-orb-count={BUBBLES.length}
      >
        <p className={styles.playgroundHint}>drag the pile around</p>
        <div className={styles.orbPile}>
          {ACCUMULATION_BUBBLES.map((bubble, index) => {
            const source = SCENE_SOURCES[bubble.source % SCENE_SOURCES.length];
            return (
              <div
                key={`${bubble.source}-${index}`}
                ref={(node) => {
                  orbRefs.current[index] = node;
                }}
                className={styles.pileOrb}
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
                />
              </div>
            );
          })}
        </div>
      </div>
    </footer>
  );
}
