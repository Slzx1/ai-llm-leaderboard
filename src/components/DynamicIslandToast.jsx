import React from "react";
import { AnimatePresence, motion } from "motion/react";
import { SPRINGS } from "../lib/motion";
import { LiquidGlassSurface } from "./LiquidGlassSurface";

/**
 * Apple Dynamic Island + Liquid Glass single-capsule toast:
 * Morphs width smoothly via Motion `layout` spring without stacking.
 */
export function DynamicIslandToast({ toast, onDismiss }) {
  return (
    <div id="toast-container" className="toast-container" aria-live="polite">
      <AnimatePresence>
        {toast && (
          <motion.div
            key="dynamic-island"
            layout
            initial={{ opacity: 0, y: -12, scale: 0.78, filter: "blur(4px)" }}
            animate={{ opacity: 1, y: 0, scale: 1, filter: "blur(0px)" }}
            exit={{ opacity: 0, y: -10, scale: 0.8, filter: "blur(3px)" }}
            transition={SPRINGS.island}
            onClick={onDismiss}
            style={{ pointerEvents: "auto", cursor: "pointer" }}
          >
            <LiquidGlassSurface variant="pill" className={`toast toast-${toast.type || "info"}`} interactive={false}>
              <motion.span
                key={`dot-${toast.seq}`}
                className="toast-dot"
                initial={{ scale: 0.5 }}
                animate={{ scale: 1 }}
                transition={SPRINGS.pop}
              />
              <motion.span
                key={`txt-${toast.seq}`}
                className="toast-text"
                initial={{ opacity: 0, y: 3 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.18 }}
              >
                {toast.message}
              </motion.span>
            </LiquidGlassSurface>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
