import React from "react";
import { motion } from "motion/react";
import { TAPS } from "../lib/motion";
import { REPO_URL, formatDateTimeLocal, getConfiguredEdgeApi } from "../lib/leaderboard";
import { GlassModal } from "./GlassModal";

export function SourcesModal({ open, data, swrSource, onClose }) {
  const meta = data?.meta;
  const hash = meta?.contentHash ? meta.contentHash.slice(0, 8) : "—";
  const edgeApi = getConfiguredEdgeApi();

  return (
    <GlassModal
      open={Boolean(open && meta)}
      id="sources-modal"
      ariaLabelledBy="sources-modal-title"
      sizeClass="modal-narrow"
      onClose={onClose}
    >
      {meta && (
        <>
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
            <div id="sources-modal-body" className="sources-list">
              <div className="sources-meta-grid">
                <div className="sources-kv">
                  <span>同步时间</span>
                  <strong className="mono">{formatDateTimeLocal(meta.generatedAt)}</strong>
                </div>
                <div className="sources-kv">
                  <span>数据版本</span>
                  <strong className="mono">{hash}</strong>
                </div>
                <div className="sources-kv">
                  <span>当前通道</span>
                  <strong className="mono">{swrSource || (edgeApi ? "Edge" : "Static")}</strong>
                </div>
                <div className="sources-kv">
                  <span>代码仓库</span>
                  <a href={REPO_URL} target="_blank" rel="noopener noreferrer">
                    GitHub ↗
                  </a>
                </div>
              </div>

              {(meta.sources || []).map((s) => (
                <div className="source-row" key={s.id}>
                  <div>
                    <div className="source-row-name">{s.name}</div>
                    <div className="source-row-sub">
                      {s.methodology || ""}
                      {s.license ? ` · ${s.license}` : ""}
                    </div>
                  </div>
                  <a className="btn btn-secondary btn-xs" href={s.url} target="_blank" rel="noopener noreferrer">
                    官网 ↗
                  </a>
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </GlassModal>
  );
}
