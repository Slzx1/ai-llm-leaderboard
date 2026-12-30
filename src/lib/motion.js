import BezierEasing from "bezier-easing";

/* =========================================================
   Apple / Linear 120fps Fluid Physics & Easing System
   - Uses Motion v12 visualDuration + bounce springs for long,
     creamy asymptotic deceleration tails (zero plastic snap)
   - Asymmetric exits: quick, clean dismissal without lag
   - Pure GPU transforms (transform / opacity / scaleX) only
   ========================================================= */

// Apple's signature iOS fluid ease-out curve
export const APPLE_EASE = [0.22, 1, 0.36, 1];
export const EXIT_EASE = [0.32, 0.72, 0, 1];

export const SPRINGS = {
  // Sliding tab / segmented / vendor capsules: creamy momentum glide, imperceptible cushion
  pill: { type: "spring", visualDuration: 0.34, bounce: 0.12 },
  // Floating islands (Dynamic Island toast, Compare Dock): fluid iOS island morph
  island: { type: "spring", visualDuration: 0.38, bounce: 0.16 },
  // Modals: silky scale-in lift with soft settle
  modal: { type: "spring", visualDuration: 0.34, bounce: 0.08 },
  // Slide-over detail sheet: immediate lift-off + long feather-soft 120fps landing
  drawer: { type: "spring", visualDuration: 0.42, bounce: 0.04 },
  // Table row FLIP reordering on sort/filter: smooth critically damped glide
  row: { type: "spring", visualDuration: 0.34, bounce: 0.04 },
  // Small micro-badges (checkmarks, filter counts, copy tick): organic pop
  pop: { type: "spring", visualDuration: 0.28, bounce: 0.26 },
  // Toggle switch thumb: tactile iOS switch spring
  toggle: { type: "spring", visualDuration: 0.3, bounce: 0.2 },
  // Tactile press release
  tap: { type: "spring", stiffness: 520, damping: 32, mass: 0.7 },
};

export const TRANSITIONS = {
  // Data bars (scaleX): smooth exponential ease-out, never rubbery
  bar: { duration: 0.54, ease: APPLE_EASE },
  // View / track directional content glide
  view: { duration: 0.32, ease: APPLE_EASE },
  // Smooth container expand / collapse (Apple iOS sheet curve: continuous finish, zero flat stall tail)
  collapse: { duration: 0.3, ease: [0.32, 0.72, 0, 1] },
  // Backdrop scrim fade (GPU opacity only)
  scrim: { duration: 0.24, ease: APPLE_EASE },
  // Crisp asymmetric exit for overlays
  exitFast: { duration: 0.18, ease: EXIT_EASE },
};

export const TAPS = {
  button: { scale: 0.975, transition: SPRINGS.tap },
  icon: { scale: 0.93, transition: SPRINGS.tap },
  chip: { scale: 0.97, transition: SPRINGS.tap },
  node: { scale: 0.94, transition: SPRINGS.tap },
};

export const BEZIERS = {
  // Pareto coordinate flight when switching $/1M <-> $/Task <-> tok/s or Log <-> Linear
  chartMorph: BezierEasing(0.22, 1, 0.36, 1),
  // Radar polygon sweep-out on Compare Modal open / model change
  radarSweep: BezierEasing(0.16, 1, 0.3, 1),
  // Smooth ease-out for Canvas opacity/scale blends
  smoothOut: BezierEasing(0.2, 0.8, 0.2, 1),
};
