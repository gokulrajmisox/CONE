# Frontend performance

The production dashboard retains the approved light orbital design. The orbit uses less tessellation and simpler materials for peripheral spheres. It caps the scene at one device pixel per CSS pixel and pauses the WebGL render loop outside the viewport. The reduced-motion and non-WebGL views remain available.

The [design reference](../references/dashboard-reference.webp) and [command center capture](screenshots/command-center.png) share a compact rail, pastel gradient, shaded spheres and a prominent center. The AgentGuard implementation uses a shield core, a properties inspector and governance labels. The capture shows committed canary results.

The Playwright probe samples 30 animation frame intervals and records DOM interactive time and encoded Next.js JavaScript observed during navigation. The Windows Edge run uses SwiftShader. It measures software rendering and is sensitive to concurrent build, database and native test load.

| Observation | Phase 2B | Phase 2C capture under concurrent load |
| --- | ---: | ---: |
| Frame interval p95 | 100 ms | 216.7 ms |
| DOM interactive | 117 ms | 616 ms |
| Encoded JavaScript | 612,755 bytes | 612,852 bytes |
| WebGL canvases | 1 | 1 |

A follow-up capture measured 250 ms frame interval p95 and 418 ms DOM interactive with the same 612,852 encoded JavaScript bytes and one canvas.

The final passing integration run measured 216.7 ms frame interval p95, 523 ms DOM interactive, 612,839 encoded JavaScript bytes and one canvas. It sampled animation before testing the remaining workflow with reduced motion. The mobile test verified a 390-pixel document both before and after the analytics chart measured its container.

To reproduce, follow the [demo prerequisites](DEMO_GUIDE.md), point `FLOWGRID_NATIVE_RUN` at a successful allow/deny run and use the disposable database. From `frontend`, run `npm run build` and then `npm run test:e2e` with ports 3000 and 8000 free. Record the `Browser performance sample` lines. Keep the browser, graphics backend, viewport and concurrent workload fixed for comparisons.

The captures used different system loads. They provide no evidence of a frame-rate improvement. A matched hardware-accelerated baseline remains open. The CSS fallback keeps the orbit controls accessible without WebGL.

The SSE client cancels resource snapshots started before a committed update and then revalidates those resources. Committed API responses remain the source of dashboard metrics.
