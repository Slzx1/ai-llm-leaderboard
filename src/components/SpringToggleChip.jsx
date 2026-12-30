import React from "react";
import { motion } from "motion/react";
import { SPRINGS, TAPS } from "../lib/motion";

/**
 * Animate UI inspired Spring Toggle Chip:
 * Displays an animated spring dot/switch thumb inside the compact chip with tactile bounce.
 */
export function SpringToggleChip({ id, checked, onChange, label, title, hidden = false }) {
  if (hidden) return null;
  return (
    <motion.button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      title={title}
      className={`toggle-chip${checked ? " is-active" : ""}`}
      onClick={() => onChange(!checked)}
      whileTap={TAPS.chip}
    >
      <span className="toggle-track" aria-hidden="true">
        <motion.span
          className="toggle-thumb"
          animate={{ x: checked ? 9 : 0, scale: checked ? 1.05 : 0.92 }}
          transition={SPRINGS.toggle}
        />
      </span>
      <span>{label}</span>
    </motion.button>
  );
}
