"use client";

import type { ReactNode } from "react";
import { useCallback, useEffect, useRef, useState } from "react";

import LiquidGlassOrb from "./LiquidGlassOrb";
import "./PortfolioExperience.css";

const ENTRY_CONTENT_DELAY_MS = 1100;

type PortfolioExperienceProps = {
  children: ReactNode;
};

export default function PortfolioExperience({
  children,
}: PortfolioExperienceProps) {
  const [entered, setEntered] = useState(false);
  const revealTimerRef = useRef<number | null>(null);

  const handleEntryChange = useCallback((nextEntered: boolean) => {
    if (revealTimerRef.current !== null) {
      window.clearTimeout(revealTimerRef.current);
      revealTimerRef.current = null;
    }

    if (!nextEntered) {
      setEntered(false);
      return;
    }

    // The field becomes active as soon as the anchor settles, but its first
    // bubble still needs a moment to grow out from inside the hero. Keep the
    // story hidden until that first emission is visibly underway.
    revealTimerRef.current = window.setTimeout(() => {
      revealTimerRef.current = null;
      setEntered(true);
    }, ENTRY_CONTENT_DELAY_MS);
  }, []);

  useEffect(() => () => {
    if (revealTimerRef.current !== null) {
      window.clearTimeout(revealTimerRef.current);
    }
  }, []);

  return (
    <div
      className="portfolio-page min-h-full overflow-clip bg-[#fdfdfc] text-[#17191d]"
      data-entry={entered ? "entered" : "resting"}
    >
      <LiquidGlassOrb onEntryChange={handleEntryChange} />
      <div className="portfolio-shell" aria-hidden={!entered}>
        {children}
      </div>
    </div>
  );
}
