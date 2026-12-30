import React from "react";
import { AnimatePresence, motion } from "motion/react";
import NumberFlow from "@number-flow/react";
import { SPRINGS, TAPS, TRANSITIONS } from "../lib/motion";
import { getVendor, shortCompareName } from "../lib/leaderboard";
import { LiquidGlassSurface } from "./LiquidGlassSurface";

export function CompareDock({ data, models, onRemove, onClear, onOpenCompare }) {
  return (
    <AnimatePresence>
      {models.length > 0 && (
        <motion.div
          key="compare-dock"
          id="compare-dock"
          className="compare-dock-wrap"
          aria-live="polite"
          initial={{ y: 84, opacity: 0, scale: 0.95 }}
          animate={{ y: 0, opacity: 1, scale: 1 }}
          exit={{ y: 76, opacity: 0, scale: 0.96, transition: TRANSITIONS.exitFast }}
          transition={SPRINGS.island}
          style={{ willChange: "transform, opacity" }}
        >
          <LiquidGlassSurface variant="dock" className="compare-dock-glass">
            <div className="compare-dock-chips" id="compare-dock-chips">
              <AnimatePresence mode="popLayout" initial={false}>
                {models.map((m) => {
                  const v = getVendor(data, m.vendor);
                  return (
                    <motion.span
                      key={m.id}
                      layout="position"
                      className="dock-chip"
                      title={m.name}
                      initial={{ opacity: 0, scale: 0.84 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.8, transition: { duration: 0.14 } }}
                      transition={SPRINGS.pop}
                    >
                      {v.icon && <img src={v.icon} alt={v.name} data-mono={v.mono ? "true" : "false"} />}
                      <span className="dock-chip-full">{m.name}</span>
                      <span className="dock-chip-short">{shortCompareName(m.name)}</span>
                      <motion.button
                        type="button"
                        aria-label={`移除 ${m.name}`}
                        whileTap={{ scale: 0.84 }}
                        onClick={() => onRemove(m.id)}
                      >
                        ×
                      </motion.button>
                    </motion.span>
                  );
                })}
              </AnimatePresence>
            </div>

            <div className="compare-dock-actions">
              <motion.button
                type="button"
                id="btn-clear-compare"
                className="btn btn-ghost btn-xs"
                whileTap={TAPS.button}
                onClick={onClear}
              >
                清空
              </motion.button>
              <motion.button
                type="button"
                id="btn-open-compare"
                className="btn btn-primary btn-xs"
                disabled={models.length < 2}
                whileTap={models.length >= 2 ? TAPS.button : undefined}
                onClick={onOpenCompare}
              >
                {models.length < 2 ? (
                  "再选 1 款"
                ) : (
                  <>
                    对比 (<NumberFlow value={models.length} />)
                  </>
                )}
              </motion.button>
            </div>
          </LiquidGlassSurface>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
