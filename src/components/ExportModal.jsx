import React, { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { SPRINGS, TAPS, TRANSITIONS } from "../lib/motion";
import { LiquidGlassSurface } from "./LiquidGlassSurface";
import { SlidingSegmented } from "./SlidingSegmented";
import { AnimatedCopyButton } from "./AnimatedCopyButton";

const EXPORT_TYPES = [
  { key: "table", title: "排行榜" },
  { key: "pareto", title: "帕累托图" },
  { key: "combined", title: "图表 + 榜单" },
  { key: "compare", title: "雷达对比" },
];

const THEME_ITEMS = [
  { value: "current", label: "当前" },
  { value: "light", label: "浅色" },
  { value: "dark", label: "深色" },
];

export function ExportModal({
  open,
  data,
  activeTrack,
  compareCount,
  defaultParetoMode,
  defaultParetoScale,
  resolvedTheme,
  buildCanvas,
  onClose,
  onToast,
}) {
  const [type, setType] = useState("table");
  const [trackId, setTrackId] = useState("aa_intelligence");
  const [limit, setLimit] = useState(20);
  const [scope, setScope] = useState("current");
  const [paretoMode, setParetoMode] = useState("priceBlended");
  const [paretoScale, setParetoScale] = useState("log");
  const [theme, setTheme] = useState("current");

  const [loading, setLoading] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [previewUrl, setPreviewUrl] = useState(null);
  const [previewMeta, setPreviewMeta] = useState("…");
  const lastResultRef = useRef({ canvas: null, filename: "ModelRank.png" });
  const renderTokenRef = useRef(0);

  // Sync defaults when modal opens
  useEffect(() => {
    if (!open || !activeTrack) return;
    setTrackId(activeTrack.id);
    setParetoMode(defaultParetoMode);
    setParetoScale(defaultParetoScale);
    setScope("current");
    setType(activeTrack.isParetoTrack ? "combined" : "table");
  }, [open, activeTrack, defaultParetoMode, defaultParetoScale]);

  // Revoke blob URL on unmount or close
  useEffect(() => {
    if (!open && previewUrl) {
      URL.revokeObjectURL(previewUrl);
      setPreviewUrl(null);
    }
  }, [open, previewUrl]);

  // Render live 2× Retina preview whenever options change
  useEffect(() => {
    if (!open || !data) return;
    if (type === "compare" && compareCount < 2) {
      setType("table");
      return;
    }

    const token = ++renderTokenRef.current;
    setLoading(true);
    setErrorMsg("");
    setPreviewMeta("…");

    let cancelled = false;
    (async () => {
      try {
        const res = await buildCanvas({
          type,
          trackId,
          limit,
          scope,
          paretoMode,
          paretoScale,
          theme,
        });
        if (cancelled || token !== renderTokenRef.current) return;
        const blob = await window.ModelRankExporter.canvasToBlob(res.canvas);
        if (cancelled || token !== renderTokenRef.current) return;

        const nextUrl = URL.createObjectURL(blob);
        lastResultRef.current = res;
        setPreviewUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return nextUrl;
        });
        setPreviewMeta(`${res.canvas.width}×${res.canvas.height} · ${Math.round(blob.size / 1024)} KB`);
        setLoading(false);
      } catch (err) {
        if (cancelled || token !== renderTokenRef.current) return;
        setErrorMsg(err?.message || "渲染失败");
        setPreviewMeta("Error");
        setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [open, data, type, trackId, limit, scope, paretoMode, paretoScale, theme, resolvedTheme, compareCount, buildCanvas]);

  const trackOptions = data
    ? (data.meta?.trackOrder || Object.keys(data.tracks)).filter((id) => data.tracks[id])
    : [];

  const showTrack = type === "table";
  const showTableOpts = type === "table" || type === "combined";
  const showParetoOpts = type === "pareto" || type === "combined";

  const handleDownload = async () => {
    if (downloading || loading) return;
    setDownloading(true);
    try {
      const res =
        lastResultRef.current.canvas
          ? lastResultRef.current
          : await buildCanvas({ type, trackId, limit, scope, paretoMode, paretoScale, theme });
      await window.ModelRankExporter.downloadCanvas(res.canvas, res.filename);
      onToast("已保存 PNG", "success");
    } catch (err) {
      onToast(`导出失败：${err.message}`, "error");
    } finally {
      setDownloading(false);
    }
  };

  const handleCopy = async () => {
    const res =
      lastResultRef.current.canvas
        ? lastResultRef.current
        : await buildCanvas({ type, trackId, limit, scope, paretoMode, paretoScale, theme });
    const clip = await window.ModelRankExporter.copyCanvasToClipboard(res.canvas);
    onToast(clip.ok ? "已复制图片" : clip.reason || "复制失败", clip.ok ? "success" : "error");
    return Boolean(clip.ok);
  };

  return (
    <AnimatePresence>
      {open && data && (
        <motion.div
          key="export-modal"
          id="export-modal"
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="export-modal-title"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, transition: TRANSITIONS.exitFast }}
          transition={TRANSITIONS.scrim}
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <motion.div
            className="modal-card-wrap modal-export"
            initial={{ opacity: 0, scale: 0.96, y: 14 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 8, transition: TRANSITIONS.exitFast }}
            transition={SPRINGS.modal}
            style={{ willChange: "transform, opacity" }}
          >
            <LiquidGlassSurface variant="modal" className="modal-card">
              <div className="modal-head">
                <h2 id="export-modal-title" className="modal-heading">
                  导出图片
                </h2>
                <motion.button
                  id="export-modal-close"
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

              <div className="modal-body export-modal-body">
                <div className="export-layout">
                  <div className="export-controls">
                    <div className="export-section">
                      <div className="field-group">
                        <span className="field-label">内容</span>
                        <div id="export-type-grid" className="export-type-grid" role="radiogroup" aria-label="导出类型">
                          {EXPORT_TYPES.map((item) => {
                            const disabled = item.key === "compare" && compareCount < 2;
                            const selected = type === item.key;
                            return (
                              <motion.button
                                key={item.key}
                                type="button"
                                disabled={disabled}
                                className={`export-type-card${selected ? " is-selected" : ""}`}
                                whileTap={disabled ? undefined : TAPS.chip}
                                onClick={() => setType(item.key)}
                              >
                                {selected && (
                                  <motion.span
                                    layoutId="export-type-highlight"
                                    className="export-type-bg"
                                    transition={SPRINGS.pill}
                                    aria-hidden="true"
                                  />
                                )}
                                <span className="export-type-inner">
                                  <span className="export-type-title">{item.title}</span>
                                  {item.key === "compare" && (
                                    <span className="export-type-sub">
                                      {compareCount >= 2 ? `已选 ${compareCount} 款` : "≥2 款"}
                                    </span>
                                  )}
                                </span>
                              </motion.button>
                            );
                          })}
                        </div>
                      </div>
                    </div>

                    <AnimatePresence initial={false}>
                      {showTrack && (
                        <motion.div
                          key="export-track-field"
                          className="export-collapse-wrap"
                          initial={{ opacity: 0, height: 0 }}
                          animate={{ opacity: 1, height: "auto" }}
                          exit={{ opacity: 0, height: 0 }}
                          transition={TRANSITIONS.collapse}
                        >
                          <div className="export-collapse-inner">
                            <div className="field-group">
                              <label className="field-label" htmlFor="export-track-select">
                                榜单
                              </label>
                              <select
                                id="export-track-select"
                                className="select-input"
                                value={trackId}
                                onChange={(e) => setTrackId(e.target.value)}
                              >
                                {trackOptions.map((id) => (
                                  <option key={id} value={id}>
                                    {data.tracks[id].name}
                                  </option>
                                ))}
                              </select>
                            </div>
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>

                    <AnimatePresence initial={false}>
                      {showTableOpts && (
                        <motion.div
                          key="export-table-opts"
                          className="export-collapse-wrap"
                          initial={{ opacity: 0, height: 0 }}
                          animate={{ opacity: 1, height: "auto" }}
                          exit={{ opacity: 0, height: 0 }}
                          transition={TRANSITIONS.collapse}
                        >
                          <div className="export-collapse-inner">
                            <div className="export-field-row">
                              <div className="field-group">
                                <label className="field-label" htmlFor="export-limit-select">
                                  数量
                                </label>
                                <select
                                  id="export-limit-select"
                                  className="select-input"
                                  value={limit}
                                  onChange={(e) => setLimit(Number(e.target.value) || 20)}
                                >
                                  <option value={10}>Top 10</option>
                                  <option value={20}>Top 20</option>
                                  <option value={30}>Top 30</option>
                                  <option value={50}>Top 50</option>
                                </select>
                              </div>

                              <div className="field-group">
                                <label className="field-label" htmlFor="export-scope-select">
                                  范围
                                </label>
                                <select
                                  id="export-scope-select"
                                  className="select-input"
                                  value={scope}
                                  onChange={(e) => setScope(e.target.value)}
                                >
                                  <option value="current">当前筛选</option>
                                  <option value="full">完整榜单</option>
                                </select>
                              </div>
                            </div>
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>

                    <AnimatePresence initial={false}>
                      {showParetoOpts && (
                        <motion.div
                          key="export-pareto-opts"
                          className="export-collapse-wrap"
                          initial={{ opacity: 0, height: 0 }}
                          animate={{ opacity: 1, height: "auto" }}
                          exit={{ opacity: 0, height: 0 }}
                          transition={TRANSITIONS.collapse}
                        >
                          <div className="export-collapse-inner">
                            <div className="export-field-row">
                              <div className="field-group">
                                <label className="field-label" htmlFor="export-pareto-mode">
                                  横轴
                                </label>
                                <select
                                  id="export-pareto-mode"
                                  className="select-input"
                                  value={paretoMode}
                                  onChange={(e) => {
                                    const next = e.target.value;
                                    setParetoMode(next);
                                    setParetoScale(next === "outputSpeed" ? "linear" : "log");
                                  }}
                                >
                                  <option value="priceBlended">$/1M</option>
                                  <option value="costPerTask">$/Task</option>
                                  <option value="outputSpeed">tok/s</option>
                                </select>
                              </div>

                              <div className="field-group">
                                <label className="field-label" htmlFor="export-pareto-scale">
                                  刻度
                                </label>
                                <select
                                  id="export-pareto-scale"
                                  className="select-input"
                                  value={paretoScale}
                                  onChange={(e) => setParetoScale(e.target.value)}
                                >
                                  <option value="log">Log</option>
                                  <option value="linear">Linear</option>
                                </select>
                              </div>
                            </div>
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>

                    <div className="export-section">
                      <div className="field-group">
                        <span className="field-label">主题</span>
                        <SlidingSegmented
                          id="export-theme-seg"
                          layoutId="export-theme-pill"
                          className="export-theme-seg"
                          items={THEME_ITEMS}
                          value={theme}
                          onChange={setTheme}
                          ariaLabel="导出主题"
                        />
                      </div>
                    </div>

                    <div className="export-actions">
                      <motion.button
                        id="btn-export-download"
                        type="button"
                        className="btn btn-primary"
                        disabled={loading || downloading || Boolean(errorMsg)}
                        whileTap={TAPS.button}
                        onClick={handleDownload}
                      >
                        {downloading && (
                          <svg className="btn-spinner" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
                            <path d="M21 12a9 9 0 1 1-6.219-8.56" />
                          </svg>
                        )}
                        <span>{downloading ? "保存中…" : "下载 PNG"}</span>
                      </motion.button>
                      <AnimatedCopyButton
                        disabled={loading || Boolean(errorMsg)}
                        onCopy={handleCopy}
                      />
                    </div>
                  </div>

                  <div className="export-preview-pane">
                    <div className="export-preview-head">
                      <span>预览</span>
                      <span id="export-preview-meta" className="mono">
                        {previewMeta}
                      </span>
                    </div>
                    <div className="export-preview-stage" id="export-preview-stage">
                      {loading ? (
                        <div className="export-preview-loading">生成中…</div>
                      ) : errorMsg ? (
                        <div className="export-preview-loading">生成失败：{errorMsg}</div>
                      ) : previewUrl ? (
                        <motion.img
                          key={previewUrl}
                          id="export-preview-img"
                          className="export-preview-img"
                          src={previewUrl}
                          alt="导出预览"
                          initial={{ opacity: 0, scale: 0.985 }}
                          animate={{ opacity: 1, scale: 1 }}
                          transition={{ duration: 0.2 }}
                        />
                      ) : null}
                    </div>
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
