import React, { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { SPRINGS, TAPS } from "../lib/motion";

/**
 * Magic UI / Animate UI inspired Copy Button:
 * Smoothly morphs Copy icon -> spring Checkmark -> auto-resets, with tactile press & loading state.
 */
export function AnimatedCopyButton({
  onCopy,
  disabled = false,
  label = "复制",
  copiedLabel = "已复制",
  className = "btn btn-secondary",
}) {
  const [status, setStatus] = useState("idle"); // idle | loading | copied
  const timerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const handleClick = async () => {
    if (disabled || status === "loading") return;
    setStatus("loading");
    try {
      const ok = await onCopy();
      if (ok) {
        setStatus("copied");
        if (timerRef.current) clearTimeout(timerRef.current);
        timerRef.current = setTimeout(() => setStatus("idle"), 1900);
      } else {
        setStatus("idle");
      }
    } catch {
      setStatus("idle");
    }
  };

  return (
    <motion.button
      type="button"
      className={`${className} copy-animated-btn${status === "copied" ? " is-copied" : ""}`}
      disabled={disabled || status === "loading"}
      onClick={handleClick}
      whileTap={disabled ? undefined : TAPS.button}
    >
      <span className="copy-icon-slot" aria-hidden="true">
        <AnimatePresence mode="wait" initial={false}>
          {status === "loading" ? (
            <motion.svg
              key="spin"
              className="btn-spinner"
              viewBox="0 0 24 24"
              width="14"
              height="14"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              initial={{ opacity: 0, scale: 0.7 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.7 }}
              transition={{ duration: 0.14 }}
            >
              <path d="M21 12a9 9 0 1 1-6.219-8.56" />
            </motion.svg>
          ) : status === "copied" ? (
            <motion.svg
              key="check"
              viewBox="0 0 24 24"
              width="14"
              height="14"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
              initial={{ opacity: 0, scale: 0.45, rotate: -18 }}
              animate={{ opacity: 1, scale: 1, rotate: 0 }}
              exit={{ opacity: 0, scale: 0.6 }}
              transition={SPRINGS.pop}
            >
              <polyline points="20 6 9 17 4 12" />
            </motion.svg>
          ) : (
            <motion.svg
              key="copy"
              viewBox="0 0 24 24"
              width="14"
              height="14"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinecap="round"
              strokeLinejoin="round"
              initial={{ opacity: 0, scale: 0.75 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.75 }}
              transition={{ duration: 0.14 }}
            >
              <rect x="9" y="9" width="13" height="13" rx="2" />
              <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
            </motion.svg>
          )}
        </AnimatePresence>
      </span>
      <span>{status === "copied" ? copiedLabel : label}</span>
    </motion.button>
  );
}
