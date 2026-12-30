import React from "react";
import { AnimatePresence, motion } from "motion/react";
import { SPRINGS, TAPS, TRANSITIONS } from "../lib/motion";
import { REPO_URL, formatDateTimeLocal, getConfiguredEdgeApi } from "../lib/leaderboard";
import { LiquidGlassSurface } from "./LiquidGlassSurface";

export function SourcesModal({ open, data, swrSource, onClose }) {
  const meta = data?.meta;
  const hash = meta?.contentHash ? meta.contentHash.slice(0, 8) : "—";
  const edgeApi = getConfiguredEdgeApi();

  return (
    <AnimatePresence>
      {open && meta && (
        <motion.div
          key="sources-modal"
          id="sources-modal"
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="sources-modal-title"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, transition: TRANSITIONS.exitFast }}
          transition={TRANSITIONS.scrim}
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <motion.div
            className="modal-card-wrap modal-narrow"
            initial={{ opacity: 0, scale: 0.96, y: 14 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 8, transition: TRANSITIONS.exitFast }}
            transition={SPRINGS.modal}
            style={{ willChange: "transform, opacity" }}
          >
            <LiquidGlassSurface variant="modal" className="modal-card">
              <div className="modal-head">
                <h2 id="sources-modal-title" className="modal-heading">
                  数据源
                </h2>
                <motion.button
                  id="sources-modal-close"
                  type="button"
                  className="icon-btn icon-btn-sm"
                  aria-label="关闭"
                  whileTap={TAPS.icon}
                  onClick={onClose}
                >
                  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                    <path d="M18 6L6 18M6 6l12 12" />
                  </svg>
                </motion.button>
              </div>

              <div className="modal-body">
                <div className="source-list">
                  <div className="source-card">
                    <div className="source-card-head">
                      <span className="source-card-title">SWR 同步</span>
                      <span className="source-card-meta">
                        {swrSource || "Cache"} · {hash}
                      </span>
                    </div>
                    <p className="source-card-desc">
                      更新于 {formatDateTimeLocal(meta.generatedAt)}
                      {edgeApi ? ` · ${edgeApi}` : ""}
                    </p>
                    <div className="source-card-links">
                      <a href={`${REPO_URL}/actions`} target="_blank" rel="noopener noreferrer">
                        Actions 日志 ↗
                      </a>
                    </div>
                  </div>

                  {(meta.sources || []).map((s) => (
                    <div className="source-card" key={s.id || s.name}>
                      <div className="source-card-head">
                        <span className="source-card-title">{s.name}</span>
                        <span className="source-card-meta">
                          {s.publishDate || Object.values(s.publishDates || {})[0] || ""}
                        </span>
                      </div>
                      <p className="source-card-desc">{s.description}</p>
                      <div className="source-card-links">
                        <a href={s.url} target="_blank" rel="noopener noreferrer">
                          官网 ↗
                        </a>
                        <a href={s.datasetUrl} target="_blank" rel="noopener noreferrer">
                          数据集 ↗
                        </a>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </LiquidGlassSurface>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
