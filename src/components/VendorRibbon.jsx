import React, { useLayoutEffect, useMemo, useRef } from "react";
import { motion } from "motion/react";
import { CSS_EASE, SPRINGS, TAPS } from "../lib/motion";
import { getVendor } from "../lib/leaderboard";

/**
 * Smoothly animated Official-Logo Vendor Ribbon:
 * - Shared layoutId sliding pill for active vendor highlight
 * - Resting CSS height is ALWAYS `auto` (single row when nowrap, exact wrapped rows when expanded)
 *   so stale blank gaps after sub-track changes & hidden Keep-Alive 0px/2px traps are structurally impossible
 * - Uses true CSS layout `offsetHeight` (completely immune to child FLIP `transform` overflow)
 *   with interruptible Web Animations API transitions only while the pane is actively visible
 */
export function VendorRibbon({
  id,
  layoutId = "vendor-active-pill",
  isActive = true,
  data,
  sortedVendors,
  vendor,
  expanded,
  onSelectVendor,
  onToggleExpanded,
}) {
  const shellRef = useRef(null);
  const trackRef = useRef(null);
  const prevHeightRef = useRef(null);
  const animRef = useRef(null);

  const vendorSig = useMemo(
    () => sortedVendors.map(([vid, cnt]) => `${vid}:${cnt}`).join(","),
    [sortedVendors]
  );

  useLayoutEffect(() => {
    const shell = shellRef.current;
    const el = trackRef.current;
    if (!shell || !el) return;

    if (!expanded) {
      el.scrollLeft = 0;
    }

    // Only read live DOM height when interrupting an in-flight animation;
    // when resting at CSS `height: auto`, the DOM has already updated to the new height,
    // so the true starting height is `prevHeightRef.current`.
    const wasAnimating = Boolean(animRef.current);
    const liveShellH = wasAnimating ? shell.getBoundingClientRect().height : null;
    if (animRef.current) {
      animRef.current.cancel();
      animRef.current = null;
    }

    // Guard against hidden Keep-Alive panes (`display: none` -> offsetWidth/offsetHeight === 0):
    // never measure or animate 0px; let CSS `height: auto` show exact height immediately upon return.
    if (!isActive || el.offsetWidth === 0) {
      prevHeightRef.current = null;
      return;
    }

    // Use pure CSS layout box height (`offsetHeight`), NEVER `scrollHeight`, so child FLIP transforms
    // cannot inflate the measured height and leave blank voids below the chips.
    const toH = Math.ceil(el.offsetHeight);
    if (toH <= 0) {
      prevHeightRef.current = null;
      return;
    }

    const fromH =
      wasAnimating && liveShellH != null && liveShellH > 0
        ? Math.round(liveShellH)
        : prevHeightRef.current;
    prevHeightRef.current = toH;

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (!prefersReduced && fromH != null && fromH > 0 && Math.abs(fromH - toH) > 1 && typeof shell.animate === "function") {
      // No `fill: "forwards"` needed: once the animation finishes, CSS `height: auto` seamlessly takes over!
      const anim = shell.animate(
        [{ height: `${fromH}px` }, { height: `${toH}px` }],
        { duration: 360, easing: CSS_EASE.expoOut }
      );
      animRef.current = anim;
      anim.onfinish = () => {
        if (animRef.current === anim) animRef.current = null;
      };
      anim.oncancel = () => {
        if (animRef.current === anim) animRef.current = null;
      };
    }
  }, [isActive, expanded, vendorSig]);

  return (
    <div ref={shellRef} className="vendor-ribbon-shell">
      <div
        ref={trackRef}
        id={id}
        className={`vendor-ribbon${expanded ? " is-expanded" : ""}`}
        aria-label="厂商筛选"
      >
        <motion.button
          layout={isActive ? "position" : false}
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

        {(expanded || sortedVendors.length > 10) && (
          <motion.button
            layout={isActive ? "position" : false}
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
          const isChipActive = vendor === vid;
          return (
            <motion.button
              key={vid}
              layout={isActive ? "position" : false}
              transition={SPRINGS.pill}
              type="button"
              className={`vendor-chip${isChipActive ? " is-active" : ""}`}
              data-vendor={vid}
              whileTap={TAPS.chip}
              onClick={() => onSelectVendor(vid)}
            >
              {isChipActive && (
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
    </div>
  );
}
