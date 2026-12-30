import React from "react";
import { AnimatePresence, motion } from "motion/react";
import { TRANSITIONS } from "../lib/motion";

/**
 * Single Source of Truth Zero-Hitch Collapsible Primitive:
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
