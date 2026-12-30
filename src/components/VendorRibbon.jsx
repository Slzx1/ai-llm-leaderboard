import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import { SPRINGS, TAPS, TRANSITIONS } from "../lib/motion";
import { getVendor } from "../lib/leaderboard";

const COLLAPSED_HEIGHT = 31;

/**
 * Smoothly animated Official-Logo Vendor Ribbon:
 * - Shared layoutId sliding pill for active vendor highlight
 * - Smooth height expand/collapse (+N <-> 收起) with chip FLIP reflow (layout="position")
 * - Native horizontal touch scroll when collapsed, wrapped grid when expanded
 */
export function VendorRibbon({
  id = "vendor-ribbon",
  layoutId = "vendor-active-pill",
  data,
  sortedVendors,
  vendor,
  expanded,
  onSelectVendor,
  onToggleExpanded,
}) {
  const trackRef = useRef(null);
  const [targetHeight, setTargetHeight] = useState(COLLAPSED_HEIGHT);

  useLayoutEffect(() => {
    const el = trackRef.current;
    if (!el) return;
    const firstChip = el.querySelector(".vendor-chip");
    const singleRowH = firstChip ? Math.ceil(firstChip.offsetHeight) + 2 : COLLAPSED_HEIGHT;
    if (expanded) {
      setTargetHeight(Math.max(singleRowH, el.scrollHeight));
    } else {
      setTargetHeight(singleRowH);
      el.scrollLeft = 0;
    }
  }, [expanded, sortedVendors.length]);

  useEffect(() => {
    if (!expanded) return undefined;
    const el = trackRef.current;
    if (!el || typeof ResizeObserver === "undefined") return undefined;
    const ro = new ResizeObserver(() => {
      const next = Math.max(COLLAPSED_HEIGHT, el.scrollHeight);
      setTargetHeight((prev) => (Math.abs(prev - next) > 1 ? next : prev));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [expanded]);

  return (
    <motion.div
      className="vendor-ribbon-shell"
      initial={false}
      animate={{ height: targetHeight }}
      transition={TRANSITIONS.collapse}
    >
      <div
        ref={trackRef}
        id={id}
        className={`vendor-ribbon${expanded ? " is-expanded" : ""}`}
        aria-label="厂商筛选"
      >
        <motion.button
          layout="position"
          transition={SPRINGS.pill}
          type="button"
          className={`vendor-chip${vendor === "all" ? " is-active" : ""}`}
          data-vendor="all"
          whileTap={TAPS.chip}
          onClick={() => onSelectVendor("all")}
        >
          {vendor === "all" && (
            <motion.span
              layoutId={layoutId}
              className="vendor-pill-bg"
              transition={SPRINGS.pill}
              aria-hidden="true"
            />
          )}
          <span className="vendor-chip-inner">
            <span>全部</span>
            <span className="vendor-chip-cnt">{sortedVendors.length}</span>
          </span>
        </motion.button>

        {sortedVendors.length > 10 && (
          <motion.button
            layout="position"
            transition={SPRINGS.pill}
            type="button"
            className="vendor-chip vendor-chip-toggle"
            aria-expanded={expanded}
            whileTap={TAPS.chip}
            onClick={onToggleExpanded}
          >
            <span className="vendor-chip-inner">
              <span>{expanded ? "收起" : `+${sortedVendors.length}`}</span>
              <motion.svg
                viewBox="0 0 24 24"
                width="12"
                height="12"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                animate={{ rotate: expanded ? 180 : 0 }}
                transition={SPRINGS.pop}
                aria-hidden="true"
              >
                <polyline points="6 9 12 15 18 9" />
              </motion.svg>
            </span>
          </motion.button>
        )}

        {sortedVendors.map(([vid, cnt]) => {
          const v = getVendor(data, vid);
          const isActive = vendor === vid;
          return (
            <motion.button
              key={vid}
              layout="position"
              transition={SPRINGS.pill}
              type="button"
              className={`vendor-chip${isActive ? " is-active" : ""}`}
              data-vendor={vid}
              whileTap={TAPS.chip}
              onClick={() => onSelectVendor(vid)}
            >
              {isActive && (
                <motion.span
                  layoutId={layoutId}
                  className="vendor-pill-bg"
                  transition={SPRINGS.pill}
                  aria-hidden="true"
                />
              )}
              <span className="vendor-chip-inner">
                {v.icon && <img src={v.icon} alt={v.name} data-mono={v.mono ? "true" : "false"} loading="lazy" />}
                <span>{v.name}</span>
                <span className="vendor-chip-cnt">{cnt}</span>
              </span>
            </motion.button>
          );
        })}
      </div>
    </motion.div>
  );
}
