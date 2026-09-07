"use client";

import {
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  memo,
  useRef,
} from "react";

import styles from "./Orb.module.css";

export type OrbProps = {
  src: string;
  alt?: string;
  size?: number | string;
  gradient?: string;
  colors?: string[];
  /** Reserved for the dedicated liquid-glass study tab. */
  intensity?: number;
  /** Kept for the gallery API; the full renderer lives in the study tab. */
  withLiquid?: boolean;
  /** Start loading the image immediately for above-the-fold compositions. */
  eager?: boolean;
  /** Mouse tilt + glare hover effect. Disable for dense scenes (e.g. footer pile). */
  tilt?: boolean;
  className?: string;
  style?: CSSProperties;
  onClick?: () => void;
};

function resolveGradient(gradient: string | undefined, colors: string[] | undefined) {
  if (gradient) return gradient;
  if (colors && colors.length > 0) {
    if (colors.length === 1) return colors[0];
    const stops = colors.map((color, index) => {
      const position = (index / Math.max(colors.length - 1, 1)) * 100;
      return `${color} ${position.toFixed(1)}%`;
    });
    return `radial-gradient(120% 120% at 30% 22%, ${stops.join(", ")})`;
  }
  return undefined;
}

function resolveSize(size: number | string | undefined) {
  if (size === undefined) return "180px";
  if (typeof size === "number") return `${size}px`;
  return size;
}

function sizeBucket(size: number) {
  if (size < 96) return "sm";
  if (size > 220) return "lg";
  return "md";
}

export default memo(function Orb({
  src,
  alt = "",
  size,
  gradient,
  colors,
  eager = false,
  tilt = true,
  className,
  style,
  onClick,
}: OrbProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const cssSize = resolveSize(size);
  const numericSize =
    typeof size === "number"
      ? size
      : typeof size === "string" && size.endsWith("px")
        ? Number.parseFloat(size)
        : 180;
  const cssGradient = resolveGradient(gradient, colors);

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const element = rootRef.current;
    if (!element) return;
    const rect = element.getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width;
    const y = (event.clientY - rect.top) / rect.height;
    element.style.setProperty("--mx", `${(x * 100).toFixed(1)}%`);
    element.style.setProperty("--my", `${(y * 100).toFixed(1)}%`);
    element.style.setProperty("--tilt-y", `${((x - 0.5) * 10).toFixed(2)}deg`);
    element.style.setProperty("--tilt-x", `${((0.5 - y) * 8).toFixed(2)}deg`);
  };

  const handlePointerLeave = () => {
    const element = rootRef.current;
    if (!element) return;
    element.style.setProperty("--mx", "30%");
    element.style.setProperty("--my", "26%");
    element.style.setProperty("--tilt-y", "0deg");
    element.style.setProperty("--tilt-x", "0deg");
  };

  const hideBrokenImage = (event: React.SyntheticEvent<HTMLImageElement>) => {
    event.currentTarget.style.display = "none";
  };

  return (
    <div
      ref={rootRef}
      className={[styles.orb, className].filter(Boolean).join(" ")}
      data-size={sizeBucket(numericSize)}
      data-tilt={tilt ? "on" : "off"}
      style={
        {
          "--orb-size": cssSize,
          "--orb-gradient": cssGradient,
          ...style,
        } as CSSProperties
      }
      role={onClick ? "button" : "img"}
      aria-label={alt || undefined}
      tabIndex={onClick ? 0 : undefined}
      onClick={onClick}
      onPointerMove={tilt ? handlePointerMove : undefined}
      onPointerLeave={tilt ? handlePointerLeave : undefined}
      onKeyDown={
        onClick
          ? (event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                onClick();
              }
            }
          : undefined
      }
    >
      <div className={styles.orbFrame} aria-hidden="true">
        <div className={styles.media}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={src}
            alt={alt}
            className={styles.mediaImage}
            draggable={false}
            loading={eager ? "eager" : "lazy"}
            fetchPriority={eager ? "high" : "auto"}
            decoding="async"
            referrerPolicy="no-referrer"
            onError={hideBrokenImage}
          />
          {tilt ? (
            <div className={styles.chromatic} aria-hidden="true">
              {/* Chromatic rim channels are masked to a thin edge band and sit
                below the fold in the footer pile: always lazy, even when the
                main image is eager. Same pixels, no LCP contention. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={src}
                alt=""
                className={`${styles.chromaticChannel} ${styles.chromaticR}`}
                draggable={false}
                loading="lazy"
                decoding="async"
                referrerPolicy="no-referrer"
                onError={hideBrokenImage}
              />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={src}
                alt=""
                className={`${styles.chromaticChannel} ${styles.chromaticB}`}
                draggable={false}
                loading="lazy"
                decoding="async"
                referrerPolicy="no-referrer"
                onError={hideBrokenImage}
              />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={src}
                alt=""
                className={`${styles.chromaticChannel} ${styles.chromaticG}`}
                draggable={false}
                loading="lazy"
                decoding="async"
                referrerPolicy="no-referrer"
                onError={hideBrokenImage}
              />
            </div>
          ) : null}
        </div>

        <div className={styles.glass} aria-hidden="true" />
        <div className={styles.specular} aria-hidden="true" />
        <div className={styles.rim} aria-hidden="true" />
        <div className={styles.edgeDark} aria-hidden="true" />
      </div>
    </div>
  );
})
