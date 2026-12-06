"use client";

import { motion, useReducedMotion } from "motion/react";
import { useCallback, useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";

export interface AnimatedListEntry {
  id: string;
  title: ReactNode;
  description?: ReactNode;
  meta?: ReactNode;
  icon?: ReactNode;
  badge?: ReactNode;
}

interface AnimatedListProps<T extends AnimatedListEntry> {
  items: T[];
  onItemSelect?: (item: T, index: number) => void;
  renderItem?: (item: T, index: number, isSelected: boolean) => ReactNode;
  theme?: "light" | "dark";
  frame?: boolean;
  showGradients?: boolean;
  maxHeight?: number | string;
  className?: string;
  emptyLabel?: string;
  ordered?: boolean;
  ariaLabel?: string;
}

export function AnimatedList<T extends AnimatedListEntry>({
  items,
  onItemSelect,
  renderItem,
  theme = "light",
  frame = true,
  showGradients = true,
  maxHeight = 340,
  className = "",
  emptyLabel = "No items recorded.",
  ordered = false,
  ariaLabel,
}: AnimatedListProps<T>) {
  const reduced = useReducedMotion();
  const listRef = useRef<HTMLDivElement>(null);
  const [selectedIndex, setSelectedIndex] = useState(-1);
  const [topFade, setTopFade] = useState(0);
  const [bottomFade, setBottomFade] = useState(0);

  const syncFades = useCallback(() => {
    const el = listRef.current;
    if (!el || !showGradients) return;
    const { scrollTop, scrollHeight, clientHeight } = el;
    setTopFade(Math.min(scrollTop / 28, 1));
    const remaining = scrollHeight - (scrollTop + clientHeight);
    setBottomFade(scrollHeight <= clientHeight ? 0 : Math.min(remaining / 28, 1));
  }, [showGradients]);

  useEffect(() => {
    const frameId = requestAnimationFrame(syncFades);
    return () => cancelAnimationFrame(frameId);
  }, [items.length, syncFades]);

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!items.length || !onItemSelect) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setSelectedIndex((prev) => Math.min(prev + 1, items.length - 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setSelectedIndex((prev) => Math.max(prev - 1, 0));
    } else if (event.key === "Enter" && selectedIndex >= 0 && items[selectedIndex]) {
      event.preventDefault();
      onItemSelect(items[selectedIndex], selectedIndex);
    }
  };

  const ListTag = ordered ? "ol" : "ul";
  const style = { "--al-max-h": typeof maxHeight === "number" ? `${maxHeight}px` : maxHeight } as CSSProperties;

  if (!items.length) {
    return <p className="muted">{emptyLabel}</p>;
  }

  return (
    <div
      className={`al-root al-theme-${theme} ${frame ? "al-framed" : ""} ${className}`.trim()}
      style={style}
      onKeyDown={handleKeyDown}
    >
      <div
        ref={listRef}
        className="al-scroll"
        onScroll={syncFades}
        tabIndex={onItemSelect ? 0 : undefined}
        aria-label={ariaLabel}
      >
        <ListTag className="al-list">
          {items.map((item, index) => {
            const isSelected = index === selectedIndex;
            const body = renderItem ? (
              renderItem(item, index, isSelected)
            ) : (
              <div className="al-tile-inner">
                {item.icon && <span className="al-tile-icon">{item.icon}</span>}
                <div className="al-tile-copy">
                  <div className="al-tile-title">{item.title}</div>
                  {item.description && <small className="al-tile-desc">{item.description}</small>}
                </div>
                {item.meta && <span className="al-tile-meta">{item.meta}</span>}
                {item.badge}
              </div>
            );

            return (
              <motion.li
                key={item.id}
                className={`al-item ${isSelected ? "is-selected" : ""}`}
                initial={reduced ? false : { opacity: 0, y: 8, scale: 0.985 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={
                  reduced
                    ? { duration: 0 }
                    : { duration: 0.24, delay: Math.min(index, 8) * 0.035, ease: [0.22, 1, 0.36, 1] }
                }
                onClick={
                  onItemSelect
                    ? () => {
                        setSelectedIndex(index);
                        onItemSelect(item, index);
                      }
                    : undefined
                }
              >
                {body}
              </motion.li>
            );
          })}
        </ListTag>
      </div>
      {showGradients && <div className="al-fade al-fade-top" style={{ opacity: topFade }} aria-hidden="true" />}
      {showGradients && <div className="al-fade al-fade-bottom" style={{ opacity: bottomFade }} aria-hidden="true" />}
    </div>
  );
}

export default AnimatedList;
