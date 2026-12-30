import React from "react";
import { AnimatePresence, motion } from "motion/react";
import { CURVES, TRANSITIONS } from "../lib/motion";

/**
 * Single Source of Truth Zero-Hitch Collapsible Primitive (Vertical):
 * - Uses CSS Grid 0fr <-> 1fr + GPU opacity so height NEVER needs mid-flight JS
 *   re-measurement ("auto" stutter) and NEVER drops frames on heavy SVG/chart mounts.
 * - Built-in spaceBefore / spaceAfter internal padding makes flex-gap / margin
 *   2-stage hitches ("二段卡") structurally impossible for every consumer.
 */
export function FluidCollapse({
  open,
  id,
  className = "",
  spaceBefore = 0,
  spaceAfter = 0,
  children,
}) {
  return (
    <AnimatePresence initial={false}>
      {open && (
        <motion.div
          key={id || "fluid-collapse"}
          id={id}
          className={`fluid-collapse ${className}`.trim()}
          initial={{ gridTemplateRows: "0fr", opacity: 0 }}
          animate={{ gridTemplateRows: "1fr", opacity: 1 }}
          exit={{ gridTemplateRows: "0fr", opacity: 0 }}
          transition={TRANSITIONS.collapse}
        >
          <div className="fluid-collapse-track">
            <div
              className="fluid-collapse-inner"
              style={{
                paddingTop: spaceBefore || undefined,
                paddingBottom: spaceAfter || undefined,
              }}
            >
              {children}
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

const INLINE_TRANSITION = { duration: 0.24, ease: CURVES.expoOut };

/**
 * Single Source of Truth Zero-Hitch Inline Slot Primitive (Horizontal):
 * - Uses CSS Grid `grid-template-columns: 0fr <-> 1fr` with internal spaceBefore/spaceAfter
 *   so inline badges (e.g. mobile filter count dot) & clear buttons expand/retract their
 *   parent container width in exact lockstep with opacity + scale — ZERO post-fade width jump!
 */
export function FluidInline({
  open,
  id,
  className = "",
  spaceBefore = 0,
  spaceAfter = 0,
  children,
}) {
  return (
    <AnimatePresence initial={false}>
      {open && (
        <motion.span
          key={id || "fluid-inline"}
          className={`fluid-inline ${className}`.trim()}
          initial={{ gridTemplateColumns: "0fr" }}
          animate={{ gridTemplateColumns: "1fr" }}
          exit={{ gridTemplateColumns: "0fr" }}
          transition={INLINE_TRANSITION}
        >
          <span className="fluid-inline-track">
            <motion.span
              className="fluid-inline-inner"
              style={{
                paddingLeft: spaceBefore || undefined,
                paddingRight: spaceAfter || undefined,
              }}
              initial={{ opacity: 0, scale: 0.68 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.68 }}
              transition={INLINE_TRANSITION}
            >
              {children}
            </motion.span>
          </span>
        </motion.span>
      )}
    </AnimatePresence>
  );
}
