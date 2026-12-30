import React from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import { OVERLAY_MOTION, SPRINGS } from "../lib/motion";
import { LiquidGlassSurface } from "./LiquidGlassSurface";

/**
 * Portaled Apple Dynamic Island + Liquid Glass single-capsule toast:
 * Neutral fixed host carries zero Backdrop-Root properties.
 */
export function DynamicIslandToast({ toast, onDismiss }) {
  const content = (
    <div id="toast-container" className="toast-container" aria-live="polite">
      <AnimatePresence mode="wait">
        {toast && (
          <motion.div
            key={toast.seq}
            {...OVERLAY_MOTION.toast}
            onClick={onDismiss}
            style={{ pointerEvents: "auto", cursor: "pointer" }}
          >
            <LiquidGlassSurface variant="pill" className={`toast toast-${toast.type || "info"}`} interactive={false}>
              <motion.span
                className="toast-dot"
                initial={{ scale: 0.5 }}
                animate={{ scale: 1 }}
                transition={SPRINGS.pop}
              />
              <span className="toast-text">{toast.message}</span>
            </LiquidGlassSurface>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );

  if (typeof document !== "undefined") {
    return createPortal(content, document.body);
  }
  return content;
}
