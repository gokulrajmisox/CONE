"use client";

import { useReducedMotion } from "motion/react";
import { useEffect, useRef, useState } from "react";

interface SlotWordProps {
  word: string;
  emphasis?: string;
  active?: boolean;
  className?: string;
}

/**
 * Editorial stacked sans-to-serif italic / vertical slot-roll word reveal inspired by loumi.tech.
 */
export function SlotWord({ word, emphasis, active = false, className = "" }: SlotWordProps) {
  const reduced = useReducedMotion();
  const [engaged, setEngaged] = useState(active);
  const shown = active || engaged;

  if (reduced) {
    return <em className={`slot-word-static ${className}`.trim()}>{emphasis ?? word}</em>;
  }

  return (
    <span
      className={`slot-word ${shown ? "is-active" : ""} ${className}`.trim()}
      onMouseEnter={() => setEngaged(true)}
      onMouseLeave={() => setEngaged(false)}
    >
      <span className="slot-word__plain" aria-hidden="true">
        {word}
      </span>
      <em className="slot-word__serif">{emphasis ?? word}</em>
    </span>
  );
}

/**
 * Smooth editorial count-up numeral in tabular figures that stays static under reduced motion.
 */
export function CountUpMetric({ value, suffix = "" }: { value?: number | null; suffix?: string }) {
  const reduced = useReducedMotion();
  const target = typeof value === "number" && Number.isFinite(value) ? value : null;
  const [display, setDisplay] = useState<number>(target ?? 0);
  const prevRef = useRef<number>(target ?? 0);

  useEffect(() => {
    if (target === null) return;
    if (reduced || prevRef.current === target) {
      prevRef.current = target;
      const frame = requestAnimationFrame(() => setDisplay(target));
      return () => cancelAnimationFrame(frame);
    }
    const start = prevRef.current;
    const duration = 520;
    const t0 = performance.now();
    let raf = 0;
    const step = (now: number) => {
      const p = Math.min(1, (now - t0) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      setDisplay(Math.round(start + (target - start) * eased));
      if (p < 1) {
        raf = requestAnimationFrame(step);
      } else {
        prevRef.current = target;
      }
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, reduced]);

  if (target === null) return <>—</>;
  const shown = reduced ? target : display;
  return (
    <>
      {shown.toLocaleString()}
      {suffix}
    </>
  );
}
