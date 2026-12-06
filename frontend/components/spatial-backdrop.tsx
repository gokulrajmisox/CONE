"use client";

import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Lenis from "lenis";
import { useReducedMotion } from "motion/react";
import { Component, useEffect, useMemo, useSyncExternalStore, type ReactNode } from "react";
import { useLive } from "../lib/live";
import LiquidEther from "./LiquidEther";

const subscribe = () => () => {};
let webglCached: boolean | undefined;

function supportsWebGL2(): boolean {
  if (webglCached !== undefined) return webglCached;
  if (typeof document === "undefined") return false;
  try {
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl2");
    webglCached = !!gl;
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
  } catch {
    webglCached = false;
  }
  return webglCached;
}

function getIsMobile(): boolean {
  if (typeof window === "undefined") return false;
  return window.innerWidth < 768;
}

class EtherErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

export function SpatialBackdrop({ section }: { section: string }) {
  const supported = useSyncExternalStore(subscribe, supportsWebGL2, () => false);
  const mobile = useSyncExternalStore(subscribe, getIsMobile, () => false);
  const reduced = Boolean(useReducedMotion());
  const pulses = useLive((s) => s.pulses);
  const lastPulse = pulses.at(-1)?.type;

  const colors = useMemo(() => {
    if (lastPulse === "tool.blocked" || lastPulse === "incident.created") {
      return ["#ddd6fe", "#b9a7f0", "#fb7185"];
    }
    if (lastPulse === "approval.observed") {
      return ["#ddd6fe", "#b9a7f0", "#f59e0b"];
    }
    if (lastPulse?.startsWith("tool.")) {
      return ["#d8ccf8", "#93c5fd", "#10b981"];
    }
    return ["#d8ccf8", "#b9a7f0", "#7c6ae6"];
  }, [lastPulse]);

  useEffect(() => {
    if (reduced || mobile || typeof window === "undefined") return;
    gsap.registerPlugin(ScrollTrigger);
    const lenis = new Lenis({
      lerp: 0.085,
      smoothWheel: true,
    });
    lenis.on("scroll", ScrollTrigger.update);
    const tick = (time: number) => {
      lenis.raf(time * 1000);
    };
    gsap.ticker.add(tick);
    gsap.ticker.lagSmoothing(0);
    return () => {
      gsap.ticker.remove(tick);
      lenis.destroy();
    };
  }, [reduced, mobile, section]);

  return (
    <div className="spatial-backdrop" aria-hidden="true">
      {supported && !reduced && (
        <EtherErrorBoundary>
          <LiquidEther
            colors={colors}
            intensity={0.62}
            mouseForce={18}
            cursorSize={100}
            persistence={0.75}
            viscosity={0.18}
            resolution={mobile ? 0.35 : 0.5}
            autoDemo={true}
            autoSpeed={0.45}
            autoIntensity={1.9}
            lightMode={true}
            backgroundColor="#fcfcfe"
            maxDevicePixelRatio={mobile ? 1 : 2}
          />
        </EtherErrorBoundary>
      )}
    </div>
  );
}

export default SpatialBackdrop;
