"use client";

import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef } from "react";
import * as THREE from "three";

export default function OrbitScene({
  pulses,
  still,
}: {
  pulses: { id: string; type: string }[];
  still: boolean;
}) {
  const mobile = typeof window !== "undefined" && window.innerWidth < 768;
  return (
    <Canvas
      orthographic
      camera={{ position: [0, 0, 14], zoom: 75 }}
      dpr={mobile ? 1 : [1, 2]}
      frameloop={still ? "demand" : "always"}
      gl={{ antialias: !mobile, powerPreference: "low-power", alpha: true }}
      aria-hidden="true"
    >
      <ambientLight intensity={1.1} />
      <directionalLight position={[4, 6, 8]} intensity={0.9} color="#ffffff" />
      <OrbitalObjects pulses={pulses} still={still} />
    </Canvas>
  );
}

function OrbitalObjects({
  pulses,
  still,
}: {
  pulses: { id: string; type: string }[];
  still: boolean;
}) {
  const { width, height } = useThree((state) => state.viewport);
  const scale = Math.min(width / 10, height / 6);
  const ringRef = useRef<THREE.Mesh>(null);
  const pointer = useRef({ x: 0, y: 0 });

  useEffect(() => {
    if (still || typeof window === "undefined") return;
    const onMove = (e: MouseEvent) => {
      pointer.current.x = (e.clientX / window.innerWidth - 0.5) * 0.35;
      pointer.current.y = (e.clientY / window.innerHeight - 0.5) * 0.25;
    };
    window.addEventListener("mousemove", onMove, { passive: true });
    return () => window.removeEventListener("mousemove", onMove);
  }, [still]);

  useFrame((state, dt) => {
    if (still || !ringRef.current) return;
    const t = state.clock.elapsedTime;
    ringRef.current.rotation.z = t * 0.14;
    ringRef.current.rotation.x = 0.65 + pointer.current.y;
    ringRef.current.rotation.y = -0.22 + pointer.current.x;
    void dt;
  });

  return (
    <>
      <mesh ref={ringRef} scale={Math.max(0.7, scale * 0.9)}>
        <torusGeometry args={[2.1, 0.022, 16, 80]} />
        <meshStandardMaterial color="#b9a7f0" transparent opacity={still ? 0.22 : 0.38} roughness={0.18} />
      </mesh>
      {!still &&
        pulses.map((pulse, i) => (
          <Spark
            key={pulse.id}
            index={i}
            scale={scale}
            color={
              pulse.type === "tool.blocked" || pulse.type === "incident.created"
                ? "#e11d48"
                : pulse.type === "approval.observed"
                  ? "#d97706"
                  : "#059669"
            }
          />
        ))}
    </>
  );
}

function Spark({ index, scale, color }: { index: number; scale: number; color: string }) {
  const node = useRef<THREE.Group>(null);
  const mesh = useRef<THREE.Mesh>(null);
  const age = useRef(0);
  useFrame((_, dt) => {
    age.current += Math.min(dt, 0.1);
    if (!node.current || !mesh.current) return;
    const t = age.current;
    const a = t * 1.6 + index * 0.7;
    node.current.position.set(Math.cos(a) * scale * (1.1 + t * 0.46), Math.sin(a) * scale * (0.6 + t * 0.27), 0.65);
    mesh.current.visible = t < 4;
    mesh.current.scale.setScalar(Math.max(0.001, 1 - t / 4));
  });
  return (
    <group ref={node}>
      <mesh ref={mesh}>
        <sphereGeometry args={[0.085 * scale, 12, 8]} />
        <meshBasicMaterial color={color} />
      </mesh>
    </group>
  );
}
