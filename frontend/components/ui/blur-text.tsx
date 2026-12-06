"use client";

import { motion, useReducedMotion, type Transition } from "motion/react";
import { useEffect, useMemo, useRef, useState } from "react";

type BlurTextProps = {
  text: string;
  as?: "h1" | "h2" | "h3" | "p" | "span";
  delay?: number;
  className?: string;
  animateBy?: "words" | "letters";
  direction?: "top" | "bottom";
  stepDuration?: number;
  blur?: number;
  distance?: number;
  onAnimationComplete?: () => void;
};

export function BlurText({
  text,
  as = "span",
  delay = 45,
  className = "",
  animateBy = "words",
  direction = "top",
  stepDuration = 0.28,
  blur = 8,
  distance = 12,
  onAnimationComplete,
}: BlurTextProps) {
  const reduced = useReducedMotion();
  const ref = useRef<HTMLElement>(null);
  const [inView, setInView] = useState(true);
  const completeRef = useRef(onAnimationComplete);

  useEffect(() => {
    completeRef.current = onAnimationComplete;
  }, [onAnimationComplete]);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setInView(true);
          observer.disconnect();
        }
      },
      { threshold: 0.1 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const tokens = useMemo(() => {
    if (animateBy === "letters") {
      return Array.from(text).map((char, idx) => ({
        key: `${idx}-${char}`,
        value: char === " " ? "\u00A0" : char,
      }));
    }
    const words = text.split(" ");
    return words.map((word, idx) => ({
      key: `${idx}-${word}`,
      value: idx === words.length - 1 ? word : `${word}\u00A0`,
    }));
  }, [text, animateBy]);

  const offset = direction === "top" ? -distance : distance;
  const Tag = as;

  if (reduced) {
    return <Tag className={className}>{text}</Tag>;
  }

  return (
    <Tag
      ref={ref as React.RefObject<never>}
      className={`blur-text ${className}`.trim()}
    >
      <span className="visually-hidden">{text}</span>
      {tokens.map((token, idx) => {
        const transition: Transition = {
          duration: stepDuration,
          delay: (idx * delay) / 1000,
          ease: [0.22, 1, 0.36, 1],
        };
        return (
          <motion.span
            key={token.key}
            aria-hidden="true"
            className="inline-block will-change-[transform,filter,opacity]"
            initial={{ filter: `blur(${blur}px)`, opacity: 0, y: offset }}
            animate={
              inView
                ? { filter: "blur(0px)", opacity: 1, y: 0 }
                : { filter: `blur(${blur}px)`, opacity: 0, y: offset }
            }
            transition={transition}
            onAnimationComplete={
              idx === tokens.length - 1 ? () => completeRef.current?.() : undefined
            }
          >
            {token.value}
          </motion.span>
        );
      })}
    </Tag>
  );
}

export default BlurText;
