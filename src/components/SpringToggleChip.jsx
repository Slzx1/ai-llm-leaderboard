import React, { useState } from "react";
import { motion } from "motion/react";
import { SPRINGS, TAPS } from "../lib/motion";

/**
 * Animate UI / iOS inspired Spring Toggle Chip:
 * - Thumb squishes/stretches subtly on press and glides smoothly via visualDuration spring
 * - Pure GPU transform (x, scaleX, scaleY) for 120fps feel
 */
export function SpringToggleChip({ id, checked, onChange, label, title, hidden = false }) {
  const [pressed, setPressed] = useState(false);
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
      onPointerDown={() => setPressed(true)}
      onPointerUp={() => setPressed(false)}
      onPointerLeave={() => setPressed(false)}
      onPointerCancel={() => setPressed(false)}
      whileTap={TAPS.chip}
    >
      <span className="toggle-track" aria-hidden="true">
        <motion.span
          className="toggle-thumb"
          animate={{
            x: checked ? 9 : 0,
            scaleX: pressed ? 1.28 : 1,
            scaleY: pressed ? 0.92 : 1,
          }}
          transition={SPRINGS.toggle}
        />
      </span>
      <span>{label}</span>
    </motion.button>
  );
}
