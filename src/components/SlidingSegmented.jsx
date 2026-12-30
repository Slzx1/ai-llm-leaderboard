import React from "react";
import { motion } from "motion/react";
import { SPRINGS, TAPS } from "../lib/motion";

/**
 * Unified Motion layoutId spring segmented / pill navigation control.
 * Powers Primary Nav, Sub-Track Strip, License Filter, Pareto Axis/Scale, and Export Theme
 * with identical interruptible spring physics.
 */
export function SlidingSegmented({
  layoutId,
  items,
  value,
  onChange,
  variant = "segmented", // "nav" | "segmented"
  className = "",
  id,
  role = "group",
  ariaLabel,
}) {
  const isNav = variant === "nav";
  const containerClass = isNav ? `nav-tabs ${className}` : `segmented ${className}`;
  const btnBase = isNav ? "nav-tab" : "seg-btn";

  return (
    <div id={id} className={containerClass.trim()} role={role} aria-label={ariaLabel}>
      {items.map((item) => {
        const active = item.value === value;
        return (
          <motion.button
            key={item.value}
            type="button"
            role={role === "tablist" ? "tab" : undefined}
            aria-selected={role === "tablist" ? active : undefined}
            aria-pressed={role !== "tablist" ? active : undefined}
            data-value={item.value}
            className={`${btnBase}${active ? " is-active" : ""}`}
            onClick={() => onChange(item.value)}
            whileTap={TAPS.chip}
          >
            {active && (
              <motion.span
                layoutId={layoutId}
                className="motion-pill-bg"
                transition={SPRINGS.pill}
                aria-hidden="true"
              />
            )}
            <span className="seg-label">{item.label}</span>
            {item.count != null && <span className="seg-count">{item.count}</span>}
          </motion.button>
        );
      })}
    </div>
  );
}
