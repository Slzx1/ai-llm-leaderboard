import React, { useMemo } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import NumberFlow, { NumberFlowGroup } from "@number-flow/react";
import { NUMBER_FLOW_TIMING, OVERLAY_MOTION, SPRINGS, TAPS, TRANSITIONS } from "../lib/motion";
import {
  computeAbsoluteBarPercent,
  computeColumnStats,
  computeTrackRankMap,
  formatColValue,
  formatContext,
  getNumberFlowProps,
  getVendor,
} from "../lib/leaderboard";
import { LiquidGlassSurface } from "./LiquidGlassSurface";
import { VendorIcon } from "./VendorIcon";

export function ModelDetailDrawer({
  data,
  track,
  model,
  dedupRelease,
  compareIds,
  onClose,
  onSelectSibling,
  onJumpTrack,
  onToggleCompare,
}) {
  const details = useMemo(() => {
    if (!data || !track || !model) return null;
    const v = getVendor(data, model.vendor);
    const stats = computeColumnStats(track);
    const primaryCol = track.columns[0];
    const dedupOn = Boolean(track.supportsReleaseDedup && dedupRelease);
    const trackRankMap = computeTrackRankMap(track, dedupOn);
    const canonicalRank = trackRankMap.get(model.id);
    const shownRank = canonicalRank != null ? canonicalRank : model.rank;

    const siblings =
      track.supportsReleaseDedup && model.releaseSlug
        ? track.models.filter((x) => x.releaseSlug === model.releaseSlug)
        : [];

    const normTarget = (model.releaseName || model.name).toLowerCase().replace(/[^a-z0-9]+/g, "");
    const exactTarget = model.name.toLowerCase().replace(/[^a-z0-9]+/g, "");
    const crossMatches = [];
    for (const [tid, t] of Object.entries(data.tracks)) {
      if (tid === track.id || tid === "aa_pareto") continue;
      const found =
        t.models.find((x) => x.id === model.id) ||
        t.models.find((x) => x.name.toLowerCase().replace(/[^a-z0-9]+/g, "") === exactTarget) ||
        t.models.find((x) => (x.releaseName || x.name).toLowerCase().replace(/[^a-z0-9]+/g, "") === normTarget);
      if (found) crossMatches.push({ track: t, model: found });
    }

    const priceStr =
      model.pricing && (model.pricing.input != null || model.pricing.output != null)
        ? `$${model.pricing.input} / $${model.pricing.output}`
        : "—";

    return { v, stats, primaryCol, shownRank, siblings, crossMatches, priceStr };
  }, [data, track, model, dedupRelease]);

  const isCompared = Boolean(model && compareIds.includes(model.id));

  const content = (
    <AnimatePresence>
      {model && details && (
        <>
          <motion.div
            key="drawer-backdrop"
            className="drawer-backdrop"
            {...OVERLAY_MOTION.scrim}
            onClick={onClose}
          />
          <motion.aside
            key="detail-drawer"
            id="detail-drawer"
            className="detail-drawer-wrap"
            aria-label="模型详情"
            {...OVERLAY_MOTION.drawer}
          >
            <LiquidGlassSurface variant="drawer" className="detail-drawer-glass">
              <div className="drawer-header">
                <div className="drawer-title-group">
                  <VendorIcon vendor={details.v} size="lg" />
                  <div style={{ minWidth: 0 }}>
                    <h2 className="drawer-title">{model.name}</h2>
                    <div className="drawer-subtitle">
                      <span>{details.v.name}</span>
                      <span className={`lic-tag ${model.isOpen ? "open" : "prop"}`}>{model.license}</span>
                      {model.isReasoning && <span className="pareto-badge">Reasoning</span>}
                    </div>
                  </div>
                </div>
                <motion.button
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

              <div className="drawer-body">
                <NumberFlowGroup>
                  <div className="drawer-kpi-grid">
                    <div className="drawer-kpi">
                      <div className="drawer-kpi-label">{track.shortName}</div>
                      <div className="drawer-kpi-val">
                        <NumberFlow value={details.shownRank} prefix="#" {...NUMBER_FLOW_TIMING} willChange />
                      </div>
                    </div>
                    <div className="drawer-kpi">
                      <div className="drawer-kpi-label">{details.primaryCol.label}</div>
                      <div className="drawer-kpi-val">
                        {model.score != null ? (
                          <NumberFlow
                            value={Number(model.score)}
                            {...getNumberFlowProps(details.primaryCol)}
                            {...NUMBER_FLOW_TIMING}
                            willChange
                          />
                        ) : (
                          "—"
                        )}
                        {model.ci != null && (
                          <span style={{ fontSize: 11, color: "var(--ink-muted)", fontWeight: 500 }}>
                            {" "}±{model.ci}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="drawer-kpi">
                      <div className="drawer-kpi-label">
                        {model.outputSpeed != null ? "tok/s" : model.votes != null ? "Votes" : "Context"}
                      </div>
                      <div className="drawer-kpi-val">
                        {model.outputSpeed != null ? (
                          <NumberFlow value={Math.round(model.outputSpeed)} {...NUMBER_FLOW_TIMING} willChange />
                        ) : model.votes != null ? (
                          <NumberFlow value={model.votes} {...NUMBER_FLOW_TIMING} willChange />
                        ) : (
                          formatContext(model.contextLength)
                        )}
                      </div>
                    </div>
                  </div>

                  {(model.contextLength || model.pricing || model.costPerTask != null) && (
                    <div className="drawer-kpi-grid" style={{ marginTop: -10 }}>
                      <div className="drawer-kpi">
                        <div className="drawer-kpi-label">Context</div>
                        <div className="drawer-kpi-val">{formatContext(model.contextLength)}</div>
                      </div>
                      <div className="drawer-kpi">
                        <div className="drawer-kpi-label">In / Out $/1M</div>
                        <div className="drawer-kpi-val" style={{ fontSize: 12.5 }}>
                          {details.priceStr}
                        </div>
                      </div>
                      <div className="drawer-kpi">
                        <div className="drawer-kpi-label">{model.costPerTask != null ? "$/Task" : "TTFT"}</div>
                        <div className="drawer-kpi-val" style={{ fontSize: 13 }}>
                          {model.costPerTask != null ? (
                            <NumberFlow
                              value={Number(model.costPerTask)}
                              prefix="$"
                              format={{ minimumFractionDigits: 2, maximumFractionDigits: 2 }}
                              {...NUMBER_FLOW_TIMING}
                              willChange
                            />
                          ) : model.ttft != null ? (
                            <NumberFlow
                              value={Number(model.ttft)}
                              suffix="s"
                              format={{ minimumFractionDigits: 2, maximumFractionDigits: 2 }}
                              {...NUMBER_FLOW_TIMING}
                              willChange
                            />
                          ) : (
                            "—"
                          )}
                        </div>
                      </div>
                    </div>
                  )}
                </NumberFlowGroup>

                <div>
                  <h3 className="drawer-section-title">指标</h3>
                  <div className="dim-bar-list">
                    {track.columns.map((col, idx) => {
                      const val = model.scores?.[col.key];
                      const pct = computeAbsoluteBarPercent(val, col, details.stats[col.key]);
                      const scaleVal = Math.max(0, Math.min(1, pct / 100));
                      return (
                        <div className="dim-bar-row" key={col.key}>
                          <div className="dim-bar-head">
                            <span>{col.label}</span>
                            <span className="mono">{val != null ? formatColValue(val, col) : "—"}</span>
                          </div>
                          <div className="dim-bar-track">
                            <motion.div
                              className="dim-bar-fill"
                              initial={{ scaleX: 0 }}
                              animate={{ scaleX: scaleVal }}
                              transition={{ ...TRANSITIONS.bar, delay: idx * 0.025 }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {details.siblings.length > 1 && (
                  <div>
                    <h3 className="drawer-section-title">档位 ({details.siblings.length})</h3>
                    <div className="cross-track-list">
                      {details.siblings.map((sb) => {
                        const isCur = sb.id === model.id;
                        return (
                          <motion.div
                            key={sb.id}
                            className={`cross-track-item${isCur ? " is-current" : ""}`}
                            whileTap={{ scale: 0.985 }}
                            onClick={() => onSelectSibling(sb.id)}
                          >
                            {isCur && (
                              <motion.span
                                layoutId="drawer-sibling-active"
                                className="sibling-active-bg"
                                transition={SPRINGS.pill}
                                aria-hidden="true"
                              />
                            )}
                            <span className="cross-track-label">{sb.name}</span>
                            <span className="mono cross-track-val">
                              <strong>{formatColValue(sb.score, details.primaryCol)}</strong>
                              {sb.outputSpeed != null ? ` · ${Math.round(sb.outputSpeed)} t/s` : ""}
                              {sb.costPerTask != null ? ` · $${Number(sb.costPerTask).toFixed(2)}` : ""}
                            </span>
                          </motion.div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {details.crossMatches.length > 0 && (
                  <div>
                    <h3 className="drawer-section-title">跨榜表现</h3>
                    <div className="cross-track-list">
                      {details.crossMatches.map(({ track: ct, model: cm }) => (
                        <motion.div
                          key={ct.id}
                          className="cross-track-item"
                          whileTap={{ scale: 0.985 }}
                          onClick={() => {
                            onClose();
                            onJumpTrack(ct.id);
                          }}
                        >
                          <span>{ct.name}</span>
                          <span className="mono">
                            <strong>#{cm.rank}</strong> · {formatColValue(cm.score, ct.columns[0])}
                          </span>
                        </motion.div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="drawer-footer">
                <motion.button
                  type="button"
                  className={`btn ${isCompared ? "btn-secondary" : "btn-primary"}`}
                  whileTap={TAPS.button}
                  onClick={() => onToggleCompare(model.id)}
                >
                  {isCompared ? "移出对比" : "加入对比"}
                </motion.button>
              </div>
            </LiquidGlassSurface>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );

  return typeof document !== "undefined" ? createPortal(content, document.body) : content;
}
