# Dashboard design

## Approved visual direction

Use a colorful, light-themed animated orbital scene with soft white and pastel gradient backgrounds. Realistic floating 3D spheres orbit an animated AgentGuard security core. Use natural floating motion, lighting, and shadows. Orbital activity particles represent actual agent activity.

The [approved design reference](../references/dashboard-reference.webp) is present in the workspace. Preserve the orbital composition in implementation and design review. A dark cybersecurity theme or rectangular KPI cards as the primary layout would depart from the approved design.

## Interaction and information

- Use compact vertical navigation and floating glass-style notifications.
- Make sphere properties interactive and show details in an expandable right-side inspector.
- Display connection, protection, and execution states separately. A lost connection makes live data stale, while protection state requires independent evidence.
- Provide governance command controls with authorization and confirmation where required.
- Visualize six incident resolution steps. Place execution analytics and test results at the bottom.
- Keep text minimal and use concise labels where users need to understand state or act.

Every production activity particle and metric must originate from real plugin events. Display explicit empty, stale, or unavailable states when evidence is absent. Ambient scene motion may continue without implying agent activity.

## Phase 2B implementation

Flowgrid uses a distinct violet shield, translucent tilted rings, pastel spheres arranged around the core, and a compact branded rail. The six metrics keep the approved agent, decision, policy, approval, and incident colors. The mobile inspector becomes a bottom overlay. WebGL adds light, depth, and slow floating motion, while corresponding HTML controls support keyboard, reduced-motion, and non-WebGL use.
