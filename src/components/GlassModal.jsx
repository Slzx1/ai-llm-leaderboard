import React from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import { OVERLAY_MOTION } from "../lib/motion";
import { LiquidGlassSurface } from "./LiquidGlassSurface";

/**
 * Single Source of Truth Portaled Liquid-Glass Modal:
 * - Rendered via document.body portal so GPU scene transitions never trap position:fixed.
 * - Neutral `.modal-backdrop` host carries ZERO opacity/transform/will-change.
 * - `.modal-scrim` is a sibling of `.modal-card-wrap` so Chromium & Android WebView
 *   composite real-time frosted Gaussian blur on BOTH scrim and glass card on every frame.
 */
export function GlassModal({
  open,
  id,
  ariaLabelledBy,
  sizeClass = "modal-wide",
  onClose,
  children,
}) {
  const node = (
    <AnimatePresence>
      {open && (
        <div
          key={id || "glass-modal"}
          id={id}
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby={ariaLabelledBy}
          onClick={onClose}
        >
          <motion.div
            className="modal-scrim"
            {...OVERLAY_MOTION.scrim}
            aria-hidden="true"
          />
          <motion.div
            className={`modal-card-wrap ${sizeClass}`.trim()}
            {...OVERLAY_MOTION.modal}
            onClick={(e) => e.stopPropagation()}
          >
            <LiquidGlassSurface variant="modal" className="modal-card">
              {children}
            </LiquidGlassSurface>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );

  if (typeof document !== "undefined") {
    return createPortal(node, document.body);
  }
  return node;
}
