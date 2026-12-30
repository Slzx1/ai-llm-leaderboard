import React, { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { SPRINGS } from "../lib/motion";

export function VendorIcon({ vendor, size = "", selected = false, onClick }) {
  const [failed, setFailed] = useState(false);
  const cls = size ? `vendor-icon-box ${size}` : "vendor-icon-box";
  const showImg = Boolean(vendor?.icon && !failed);

  return (
    <span
      className={`${cls}${selected ? " is-selected" : ""}`}
      title={vendor?.name || ""}
      onClick={onClick}
    >
      {showImg ? (
        <img
          className="vendor-icon-img"
          src={vendor.icon}
          alt={vendor.name}
          data-mono={vendor.mono ? "true" : "false"}
          loading="lazy"
          onError={() => setFailed(true)}
        />
      ) : (
        <span className="vendor-fallback-text">{(vendor?.name || "?").slice(0, 2)}</span>
      )}
      <AnimatePresence>
        {selected && (
          <motion.span
            className="vendor-check-badge"
            aria-hidden="true"
            initial={{ opacity: 0, scale: 0.35 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.35 }}
            transition={SPRINGS.pop}
          >
            ✓
          </motion.span>
        )}
      </AnimatePresence>
    </span>
  );
}
