import BezierEasing from "bezier-easing";

/* =========================================================
   Unified 120fps Motion & Easing System (ModelRank)
   Calibrated for locked 120Hz GPU compositor responsiveness
   across Desktop Chromium and Android WebView.
   ========================================================= */

export const CURVES = {
  /** Silky exponential deceleration (Apple / Motion signature feel) */
  expoOut: [0.16, 1, 0.3, 1],
  /** Fast initial response with long, smooth deceleration */
  emphasizedDecel: [0.05, 0.7, 0.1, 1],
  /** Balanced spatial curve for layout and state changes */
  standard: [0.2, 0, 0, 1],
  /** Spatial scene cross-slide curve: smooth ramp-up with unhurried 120Hz landing */
  scene: [0.22, 0.06, 0.12, 1],
  /** Crisp exit that never lingers */
  exit: [0.3, 0, 0.8, 0.15],
  /** Gentle organic curve for subtle transitions */
  smooth: [0.22, 1, 0.36, 1],
};

export const APPLE_EASE = CURVES.expoOut;

export const CSS_EASE = {
  expoOut: `cubic-bezier(${CURVES.expoOut.join(", ")})`,
  emphasizedDecel: `cubic-bezier(${CURVES.emphasizedDecel.join(", ")})`,
  standard: `cubic-bezier(${CURVES.standard.join(", ")})`,
  scene: `cubic-bezier(${CURVES.scene.join(", ")})`,
  exit: `cubic-bezier(${CURVES.exit.join(", ")})`,
  smooth: `cubic-bezier(${CURVES.smooth.join(", ")})`,
};

export const SPRINGS = {
  /** Topbar nav capsule & segmented sliders: unhurried glide synced with 420ms scene cross-slide */
  pill: { type: "spring", stiffness: 215, damping: 25, mass: 1.05 },
  /** Floating islands (Dynamic Island toast, Compare Dock) */
  island: { type: "spring", stiffness: 260, damping: 28, mass: 0.95 },
  /** Modals: crisp hydraulic scale-in with zero cheap wobble */
  modal: { type: "spring", stiffness: 270, damping: 30, mass: 0.95 },
  /** Slide-over detail drawer: smooth hydraulic glide with zero overshoot */
  drawer: { type: "spring", stiffness: 260, damping: 32, mass: 0.95 },
  /** Table row GPU FLIP reorder on sort */
  row: { type: "spring", stiffness: 260, damping: 28, mass: 1.0 },
  /** Tactile switch thumb, chevrons, check badges */
  pop: { type: "spring", stiffness: 330, damping: 22, mass: 0.8 },
  toggle: { type: "spring", stiffness: 330, damping: 22, mass: 0.8 },
  tap: { type: "spring", stiffness: 380, damping: 24, mass: 0.78 },
};

export const TRANSITIONS = {
  bar: { duration: 0.52, ease: CURVES.expoOut },
  view: { duration: 0.36, ease: CURVES.scene },
  collapse: { duration: 0.36, ease: CURVES.expoOut },
  scrim: { duration: 0.24, ease: CURVES.expoOut },
  exitFast: { duration: 0.18, ease: CURVES.exit },
};

export const TAPS = {
  button: { scale: 0.96, transition: SPRINGS.tap },
  icon: { scale: 0.9, transition: SPRINGS.tap },
  chip: { scale: 0.95, transition: SPRINGS.tap },
  node: { scale: 0.92, transition: SPRINGS.tap },
};

/** Shared timing props for @number-flow/react so digit rolls feel silky at 120Hz */
export const NUMBER_FLOW_TIMING = {
  transformTiming: { duration: 620, easing: CSS_EASE.expoOut },
  spinTiming: { duration: 660, easing: CSS_EASE.expoOut },
  opacityTiming: { duration: 300, easing: CSS_EASE.standard },
};

/**
 * Unified overlay motion specs — NEVER sets filter or will-change: opacity on glass ancestors.
 * Scrim is always a sibling of panel so backdrop-filter composites live on every frame.
 */
export const OVERLAY_MOTION = {
  scrim: {
    initial: { opacity: 0 },
    animate: { opacity: 1 },
    exit: { opacity: 0 },
    transition: TRANSITIONS.scrim,
  },
  modal: {
    initial: { opacity: 0, scale: 0.95, y: 14 },
    animate: { opacity: 1, scale: 1, y: 0 },
    exit: { opacity: 0, scale: 0.97, y: 8, transition: TRANSITIONS.exitFast },
    transition: SPRINGS.modal,
  },
  drawer: {
    initial: { x: "100%" },
    animate: { x: 0 },
    exit: { x: "100%", transition: TRANSITIONS.exitFast },
    transition: SPRINGS.drawer,
  },
  dock: {
    initial: { y: 80, opacity: 0, scale: 0.94 },
    animate: { y: 0, opacity: 1, scale: 1 },
    exit: { y: 64, opacity: 0, scale: 0.96, transition: TRANSITIONS.exitFast },
    transition: SPRINGS.island,
  },
  toast: {
    initial: { opacity: 0, y: -18, scale: 0.92 },
    animate: { opacity: 1, y: 0, scale: 1 },
    exit: { opacity: 0, y: -12, scale: 0.95, transition: TRANSITIONS.exitFast },
    transition: {
      opacity: { duration: 0.2, ease: CURVES.scene },
      y: SPRINGS.pop,
      scale: SPRINGS.pop,
    },
  },
};

export const BEZIERS = {
  chartMorph: BezierEasing(...CURVES.expoOut),
  radarSweep: BezierEasing(...CURVES.expoOut),
  smoothOut: BezierEasing(...CURVES.smooth),
};
