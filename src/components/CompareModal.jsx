import React, { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { BEZIERS, SPRINGS, TAPS, TRANSITIONS } from "../lib/motion";
import {
  COMPARE_COLORS,
  computeAbsoluteBarPercent,
  computeColumnStats,
  computeTrackRankMap,
  formatCanonicalRank,
  formatColValue,
} from "../lib/leaderboard";
import { LiquidGlassSurface } from "./LiquidGlassSurface";

function wrapRadarLabel(ctx, label, maxWidth) {
  if (ctx.measureText(label).width <= maxWidth) return [label];
  // Split at space or hyphen cleanly into at most 2 lines
  const spaceIdx = label.lastIndexOf(" ");
  if (spaceIdx > 0) {
    return [label.slice(0, spaceIdx), label.slice(spaceIdx + 1)];
  }
  const dashIdx = label.indexOf("-");
  if (dashIdx > 0 && dashIdx < label.length - 1) {
    return [label.slice(0, dashIdx + 1), label.slice(dashIdx + 1)];
  }
  return [label];
}

function drawRadarFrame(canvas, cols, models, stats, progress, isDark) {
  const dpr = window.devicePixelRatio || 1;
  const wrap = canvas.parentElement;
  // Use clientWidth (immune to parent CSS transform: scale during modal entrance)
  const wrapStyle = wrap ? getComputedStyle(wrap) : null;
  const padX = wrapStyle
    ? (parseFloat(wrapStyle.paddingLeft) || 0) + (parseFloat(wrapStyle.paddingRight) || 0)
    : 16;
  const availW = wrap && wrap.clientWidth > 0 ? wrap.clientWidth - padX : 320;
  const size = Math.round(Math.max(220, Math.min(340, availW)));
  const isCompact = size < 312;

  canvas.style.width = `${size}px`;
  canvas.style.height = `${size}px`;
  canvas.width = Math.round(size * dpr);
  canvas.height = Math.round(size * dpr);
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const gridColor = isDark ? "rgba(248,250,252,0.12)" : "rgba(15,23,42,0.1)";
  const labelColor = isDark ? "#cbd5e1" : "#475569";
  const ringTextColor = isDark ? "rgba(148,163,184,0.58)" : "rgba(71,85,105,0.55)";

  const cx = size / 2;
  const cy = size / 2;
  const r = Math.round(size * (isCompact ? 0.245 : 0.27));
  const n = cols.length;

  for (let ring = 1; ring <= 4; ring++) {
    const rr = (r * ring) / 4;
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const ang = (Math.PI * 2 * i) / n - Math.PI / 2;
      const x = cx + Math.cos(ang) * rr;
      const y = cy + Math.sin(ang) * rr;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.strokeStyle = gridColor;
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.font = `500 ${isCompact ? 8.5 : 9}px ui-monospace, SFMono-Regular, Menlo, monospace`;
    ctx.fillStyle = ringTextColor;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(String(ring * 25), cx + 4, cy - rr + 1);
  }

  const fontSize = isCompact ? 9.5 : 10.5;
  const lineH = fontSize + 2.5;
  ctx.font = `500 ${fontSize}px -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", sans-serif`;
  ctx.fillStyle = labelColor;
  ctx.textBaseline = "middle";

  for (let i = 0; i < n; i++) {
    const ang = (Math.PI * 2 * i) / n - Math.PI / 2;
    const cos = Math.cos(ang);
    const sin = Math.sin(ang);
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + cos * r, cy + sin * r);
    ctx.strokeStyle = gridColor;
    ctx.stroke();

    const rawLabel = cols[i].label;
    const maxLblW = isCompact ? Math.max(66, size * 0.27) : 112;
    const lines = wrapRadarLabel(ctx, rawLabel, maxLblW);
    const maxLineW = Math.max(...lines.map((l) => ctx.measureText(l).width));
    const halfW = maxLineW / 2;

    const radialPadX = isCompact ? 18 : 22;
    const radialPadY = isCompact ? 16 : 18;
    let lx = cx + cos * (r + radialPadX);
    let ly = cy + sin * (r + radialPadY);

    ctx.textAlign = "center";
    lx = Math.max(halfW + 6, Math.min(size - halfW - 6, lx));
    const halfBlockH = ((lines.length - 1) * lineH) / 2;
    ly = Math.max(halfBlockH + 8, Math.min(size - halfBlockH - 8, ly));

    lines.forEach((line, li) => {
      const yOffset = (li - (lines.length - 1) / 2) * lineH;
      ctx.fillText(line, lx, ly + yOffset);
    });
  }

  // Animated Bézier Easing polygon sweep from center to target scores
  const k = Math.max(0.02, Math.min(1, progress));
  models.forEach((m, mi) => {
    const color = COMPARE_COLORS[mi % COMPARE_COLORS.length];
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const col = cols[i];
      const val = m.scores?.[col.key];
      const targetNorm = val != null ? Math.max(0.05, computeAbsoluteBarPercent(val, col, stats[col.key]) / 100) : 0.04;
      const norm = targetNorm * k;
      const ang = (Math.PI * 2 * i) / n - Math.PI / 2;
      const x = cx + Math.cos(ang) * (r * norm);
      const y = cy + Math.sin(ang) * (r * norm);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = `${color}22`;
    ctx.fill();
  });
}

export function CompareModal({
  open,
  track,
  models,
  dedupRelease,
  resolvedTheme,
  onClose,
  onExportCompare,
}) {
  const canvasRef = useRef(null);
  const [exporting, setExporting] = useState(false);

  const computed = useMemo(() => {
    if (!track || models.length < 2) return null;
    const stats = computeColumnStats(track);
    const dedupOn = Boolean(track.supportsReleaseDedup && dedupRelease);
    const trackRankMap = computeTrackRankMap(track, dedupOn);
    const cols = track.columns;
    const radarCols = cols.filter((c) => !c.lowerIsBetter && c.format !== "speed");
    const effectiveRadarCols = radarCols.length >= 3 ? radarCols.slice(0, 7) : cols.slice(0, 7);
    const canRadar = effectiveRadarCols.length >= 3;
    return { stats, trackRankMap, cols, effectiveRadarCols, canRadar };
  }, [track, models, dedupRelease]);

  // Animate Radar Canvas smoothly using Bézier Easing on open / theme change / resize
  useEffect(() => {
    if (!open || !computed?.canRadar) return;
    let rafId = null;
    let animDone = false;
    const isDark = resolvedTheme === "dark";
    const t0 = performance.now();
    const duration = 620;

    const tick = (now) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const raw = Math.min(1, (now - t0) / duration);
      const eased = BEZIERS.radarSweep(raw);
      drawRadarFrame(canvas, computed.effectiveRadarCols, models, computed.stats, eased, isDark);
      if (raw < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        animDone = true;
        rafId = null;
      }
    };
    rafId = requestAnimationFrame(tick);

    const redrawSettled = () => {
      const canvas = canvasRef.current;
      if (canvas && animDone) {
        drawRadarFrame(canvas, computed.effectiveRadarCols, models, computed.stats, 1, isDark);
      }
    };

    const wrap = canvasRef.current?.parentElement;
    let ro = null;
    if (wrap && typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(redrawSettled);
      ro.observe(wrap);
    }
    window.addEventListener("resize", redrawSettled);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      if (ro) ro.disconnect();
      window.removeEventListener("resize", redrawSettled);
    };
  }, [open, computed, models, resolvedTheme]);

  const handleExport = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      await onExportCompare();
    } finally {
      setExporting(false);
    }
  };

  return (
    <AnimatePresence>
      {open && computed && (
        <motion.div
          key="compare-modal"
          id="compare-modal"
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="compare-modal-title"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, transition: TRANSITIONS.exitFast }}
          transition={TRANSITIONS.scrim}
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <motion.div
            className="modal-card-wrap modal-wide"
            initial={{ opacity: 0, scale: 0.96, y: 14 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 8, transition: TRANSITIONS.exitFast }}
            transition={SPRINGS.modal}
            style={{ willChange: "transform, opacity" }}
          >
            <LiquidGlassSurface variant="modal" className="modal-card">
              <div className="modal-head">
                <h2 id="compare-modal-title" className="modal-heading">
                  多维对比
                </h2>
                <div className="modal-head-actions">
                  <motion.button
                    id="btn-export-compare"
                    type="button"
                    className="btn btn-secondary btn-xs"
                    disabled={exporting}
                    whileTap={TAPS.button}
                    onClick={handleExport}
                  >
                    {exporting ? (
                      <svg className="btn-spinner" viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
                        <path d="M21 12a9 9 0 1 1-6.219-8.56" />
                      </svg>
                    ) : (
                      <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                        <polyline points="7 10 12 15 17 10" />
                        <line x1="12" y1="15" x2="12" y2="3" />
                      </svg>
                    )}
                    <span>{exporting ? "生成中" : "导出"}</span>
                  </motion.button>
                  <motion.button
                    id="compare-modal-close"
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
              </div>

              <div className="modal-body">
                <div className="compare-grid" style={computed.canRadar ? undefined : { gridTemplateColumns: "1fr" }}>
                  {computed.canRadar && (
                    <div className="radar-wrap" id="radar-wrap">
                      <canvas id="radar-canvas" ref={canvasRef} />
                      <div className="radar-legend">
                        {models.map((m, i) => (
                          <span className="legend-item" key={m.id}>
                            <span
                              className="legend-swatch"
                              style={{ background: COMPARE_COLORS[i % COMPARE_COLORS.length] }}
                            />
                            <span>{m.name}</span>
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="compare-table-scroll">
                    <table className="compare-table">
                      <thead>
                        <tr>
                          <th>Metric</th>
                          {models.map((m, i) => (
                            <th key={m.id}>
                              <span style={{ display: "inline-flex", alignItems: "center", gap: 5, justifyContent: "flex-end" }}>
                                <span
                                  className="legend-swatch"
                                  style={{ background: COMPARE_COLORS[i % COMPARE_COLORS.length] }}
                                />
                                <span>{m.name}</span>
                              </span>
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        <tr>
                          <td>Rank</td>
                          {models.map((m) => (
                            <td className="mono" key={m.id}>
                              {formatCanonicalRank(m, computed.trackRankMap)}
                            </td>
                          ))}
                        </tr>
                        <tr>
                          <td>License</td>
                          {models.map((m) => (
                            <td key={m.id}>{m.license}</td>
                          ))}
                        </tr>
                        {computed.cols.map((col) => {
                          const vals = models.map((m) => m.scores?.[col.key]);
                          const numericVals = vals.filter((v) => v != null && !Number.isNaN(v));
                          const bestVal = numericVals.length
                            ? col.lowerIsBetter
                              ? Math.min(...numericVals)
                              : Math.max(...numericVals)
                            : null;
                          return (
                            <tr key={col.key}>
                              <td>{col.label}</td>
                              {vals.map((v, idx) => {
                                const isBest = v != null && bestVal != null && v === bestVal;
                                return (
                                  <td className={`mono${isBest ? " compare-best" : ""}`} key={models[idx].id}>
                                    {v != null ? formatColValue(v, col) : "—"}
                                  </td>
                                );
                              })}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </LiquidGlassSurface>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
