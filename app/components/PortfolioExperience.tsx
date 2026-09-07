"use client";

import type { ReactNode } from "react";
import { useCallback, useEffect, useRef, useState } from "react";

import LiquidGlassOrb from "./LiquidGlassOrb";
import "./PortfolioExperience.css";

const ENTRY_CONTENT_DELAY_MS = 720;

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

    // Entry is called after the refraction phase begins. Keep the story behind
    // that transition long enough for the new material to read as a separate
    // beat instead of arriving on the same frame as the hero.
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
