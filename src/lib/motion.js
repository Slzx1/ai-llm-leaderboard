import BezierEasing from "bezier-easing";

/* =========================================================
   Single Source of Truth: Global 120fps Physics & Motion System
   Adjusting any curve or preset here updates every surface,
   collapsible, pill, modal, drawer, and chart app-wide.
   ========================================================= */

export const APPLE_EASE = [0.22, 1, 0.36, 1];
export const SHEET_EASE = [0.32, 0.72, 0, 1];

export const SPRINGS = {
  // Sliding tab / segmented / vendor / card capsules
  pill: { type: "spring", visualDuration: 0.34, bounce: 0.12 },
  // Floating islands (Dynamic Island toast, Compare Dock)
  island: { type: "spring", visualDuration: 0.38, bounce: 0.14 },
  // Modals: silky scale-in lift with soft settle
  modal: { type: "spring", visualDuration: 0.34, bounce: 0.08 },
  // Slide-over detail sheet: immediate lift-off + feather-soft landing
  drawer: { type: "spring", visualDuration: 0.4, bounce: 0.04 },
  // Table row FLIP reordering on sort/filter
  row: { type: "spring", visualDuration: 0.32, bounce: 0.04 },
  // Small micro-badges & rotating chevrons
  pop: { type: "spring", visualDuration: 0.26, bounce: 0.22 },
  // Toggle switch thumb
  toggle: { type: "spring", visualDuration: 0.3, bounce: 0.18 },
  // Tactile tap release
  tap: { type: "spring", stiffness: 520, damping: 32, mass: 0.7 },
};

export const TRANSITIONS = {
  // Data bars (GPU scaleX): smooth exponential ease-out
  bar: { duration: 0.5, ease: APPLE_EASE },
  // View / track directional content glide
  view: { duration: 0.28, ease: APPLE_EASE },
  // Universal collapse / expand curve (Apple iOS sheet curve: smooth finish, zero stall)
  collapse: { duration: 0.32, ease: SHEET_EASE },
  // Backdrop scrim fade (GPU opacity only)
  scrim: { duration: 0.22, ease: APPLE_EASE },
  // Crisp asymmetric exit for overlays
  exitFast: { duration: 0.17, ease: SHEET_EASE },
};

export const TAPS = {
  button: { scale: 0.975, transition: SPRINGS.tap },
  icon: { scale: 0.93, transition: SPRINGS.tap },
  chip: { scale: 0.97, transition: SPRINGS.tap },
  node: { scale: 0.94, transition: SPRINGS.tap },
};

// Unified overlay motion specs — NEVER uses filter or will-change: opacity
// so child LiquidGlassSurface backdrop-filter always composites cleanly!
export const OVERLAY_MOTION = {
  scrim: {
    initial: { opacity: 0 },
    animate: { opacity: 1 },
    exit: { opacity: 0, transition: TRANSITIONS.exitFast },
    transition: TRANSITIONS.scrim,
  },
  modal: {
    initial: { opacity: 0, scale: 0.96, y: 12 },
    animate: { opacity: 1, scale: 1, y: 0 },
    exit: { opacity: 0, scale: 0.97, y: 6, transition: TRANSITIONS.exitFast },
    transition: SPRINGS.modal,
  },
  drawer: {
    initial: { x: "100%" },
    animate: { x: 0 },
    exit: { x: "100%", transition: TRANSITIONS.exitFast },
    transition: SPRINGS.drawer,
  },
  dock: {
    initial: { y: 76, opacity: 0, scale: 0.96 },
    animate: { y: 0, opacity: 1, scale: 1 },
    exit: { y: 68, opacity: 0, scale: 0.96, transition: TRANSITIONS.exitFast },
    transition: SPRINGS.island,
  },
  toast: {
    initial: { opacity: 0, y: -12, scale: 0.86 },
    animate: { opacity: 1, y: 0, scale: 1 },
    exit: { opacity: 0, y: -10, scale: 0.88, transition: TRANSITIONS.exitFast },
    transition: SPRINGS.island,
  },
};

export const BEZIERS = {
  chartMorph: BezierEasing(0.22, 1, 0.36, 1),
  radarSweep: BezierEasing(0.16, 1, 0.3, 1),
  smoothOut: BezierEasing(0.2, 0.8, 0.2, 1),
};
