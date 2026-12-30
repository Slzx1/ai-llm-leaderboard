import BezierEasing from "bezier-easing";

/* =========================================================
   Unified Physics & Easing System
   - Motion spring presets calibrated for crisp Studio Minimalist feel
   - Bézier Easing curves for 60/120fps Canvas & SVG chart morphing
   ========================================================= */

export const SPRINGS = {
  // Sliding tab / segmented capsules: snappy, minimal overshoot, interruptible
  pill: { type: "spring", stiffness: 470, damping: 35, mass: 0.78 },
  // Floating islands (Dynamic Island toast, Compare Dock): slightly buoyant Apple spring
  island: { type: "spring", stiffness: 410, damping: 30, mass: 0.82 },
  // Modals: crisp scale-in/out with subtle settle
  modal: { type: "spring", stiffness: 430, damping: 33, mass: 0.8 },
  // Slide-over detail drawer: smooth heavy-damped glide
  drawer: { type: "spring", stiffness: 360, damping: 34, mass: 0.9 },
  // Small micro-badges (checkmarks, filter counts, copy tick): playful micro-pop
  pop: { type: "spring", stiffness: 540, damping: 24, mass: 0.65 },
  // Score bars & progress fills
  bar: { type: "spring", stiffness: 280, damping: 32, mass: 0.9 },
  // Toggle switch / chip micro-bounce
  toggle: { type: "spring", stiffness: 500, damping: 28, mass: 0.7 },
};

export const TAPS = {
  button: { scale: 0.96 },
  icon: { scale: 0.9 },
  chip: { scale: 0.95 },
  node: { scale: 0.93 },
};

export const BEZIERS = {
  // Pareto coordinate flight when switching $/1M <-> $/Task <-> tok/s or Log <-> Linear
  chartMorph: BezierEasing(0.22, 1, 0.36, 1),
  // Radar polygon sweep-out on Compare Modal open / model change
  radarSweep: BezierEasing(0.16, 1, 0.3, 1),
  // Smooth ease-out for Canvas opacity/scale blends
  smoothOut: BezierEasing(0.2, 0.8, 0.2, 1),
};
