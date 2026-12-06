"use client";

import { useReducedMotion } from "motion/react";
import { useRef, useState, type CSSProperties, type MouseEvent, type ReactNode } from "react";

interface GlassCardProps {
  children: ReactNode;
  className?: string;
  tilt?: boolean;
  maxTilt?: number;
  style?: CSSProperties;
  as?: "section" | "div" | "article";
  ariaLabel?: string;
}

export function GlassCard({
  children,
  className = "",
  tilt = false,
  maxTilt = 2.4,
  style,
  as = "section",
  ariaLabel,
}: GlassCardProps) {
  const reduced = useReducedMotion();
  const ref = useRef<HTMLElement>(null);
  const [coords, setCoords] = useState({ rx: 0, ry: 0, gx: 50, gy: 15, active: false });

  const canTilt = tilt && !reduced;

  const handleMove = (event: MouseEvent<HTMLElement>) => {
    if (!canTilt || !ref.current) return;
    if (typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches) return;
    const rect = ref.current.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const px = (event.clientX - rect.left) / rect.width;
    const py = (event.clientY - rect.top) / rect.height;
    setCoords({
      rx: (0.5 - py) * maxTilt * 2,
      ry: (px - 0.5) * maxTilt * 2,
      gx: Math.round(px * 100),
      gy: Math.round(py * 100),
      active: true,
    });
  };

  const handleLeave = () => {
    if (!canTilt) return;
    setCoords({ rx: 0, ry: 0, gx: 50, gy: 15, active: false });
  };

  const Tag = as;
  const cardStyle: CSSProperties = {
    ...style,
    transform:
      canTilt && coords.active
        ? `perspective(960px) rotateX(${coords.rx.toFixed(2)}deg) rotateY(${coords.ry.toFixed(2)}deg) translateZ(0)`
        : undefined,
    "--sheen-x": `${coords.gx}%`,
    "--sheen-y": `${coords.gy}%`,
    "--sheen-opacity": coords.active ? 1 : 0,
  } as CSSProperties;

  return (
    <Tag
      ref={ref as React.RefObject<never>}
      className={`panel glass-card film-edge ${canTilt ? "glass-card--interactive" : ""} ${className}`.trim()}
      style={cardStyle}
      aria-label={ariaLabel}
      onMouseMove={handleMove}
      onMouseLeave={handleLeave}
    >
      {children}
    </Tag>
  );
}

export default GlassCard;
