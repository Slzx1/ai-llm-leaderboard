import React, { useEffect, useMemo, useRef, useState } from "react";
import { motion } from "motion/react";
import NumberFlow, { NumberFlowGroup } from "@number-flow/react";
import { BEZIERS, TAPS } from "../lib/motion";
import {
  PARETO_MODES,
  formatAxisTick,
  formatColValue,
  getModelParetoVal,
  getVendor,
  niceLinearTicks,
  niceLogTicks,
} from "../lib/leaderboard";
import { SlidingSegmented } from "./SlidingSegmented";
import { VendorIcon } from "./VendorIcon";

const MODE_ITEMS = Object.values(PARETO_MODES).map((m) => ({
  value: m.key,
  label: m.shortLabel,
}));

const SCALE_ITEMS = [
  { value: "log", label: "Log" },
  { value: "linear", label: "Linear" },
];

export function ParetoChart({
  data,
  pareto,
  paretoMode,
  paretoScale,
  paretoOnly,
  onModeChange,
  onScaleChange,
  onSelectModel,
}) {
  const stageRef = useRef(null);
  const [stageSize, setStageSize] = useState({ width: 960, height: 410 });
  const [hovered, setHovered] = useState(null);

  // Previous pixel positions per model.id for Bézier Easing coordinate morphing
  const prevCoordsRef = useRef(new Map());
  const rafRef = useRef(null);
  const [animCoords, setAnimCoords] = useState(() => new Map());

  useEffect(() => {
    const node = stageRef.current;
    if (!node || typeof ResizeObserver === "undefined") return;
    const update = () => {
      const rect = node.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setStageSize({
          width: Math.max(300, Math.round(rect.width)),
          height: Math.max(260, Math.round(rect.height)),
        });
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(node);
    return () => ro.disconnect();
  }, []);

  const layout = useMemo(() => {
    const { cfg, valid, frontier, frontierSet, dominatorMap } = pareto;
    const { width, height } = stageSize;
    const pad = { top: 24, right: 28, bottom: 44, left: 50 };
    const plotW = Math.max(120, width - pad.left - pad.right);
    const plotH = Math.max(120, height - pad.top - pad.bottom);

    if (!valid.length) {
      return { cfg, valid, frontier, frontierSet, dominatorMap, width, height, pad, plotW, plotH, xTicks: [], yTicks: [], targetCoords: new Map(), labels: new Map() };
    }

    const xs = valid.map((p) => p.x);
    const ys = valid.map((p) => p.y);
    const rawMinX = Math.min(...xs);
    const rawMaxX = Math.max(...xs);
    const rawMinY = Math.min(...ys);
    const rawMaxY = Math.max(...ys);

    const isLog = paretoScale === "log";
    const domMinX = isLog ? rawMinX * 0.82 : Math.max(0, rawMinX - (rawMaxX - rawMinX) * 0.06);
    const domMaxX = isLog ? rawMaxX * 1.24 : rawMaxX + Math.max(1, rawMaxX - rawMinX) * 0.08;
    const domMinY = Math.max(0, Math.floor((rawMinY - 4) / 5) * 5);
    const domMaxY = Math.min(100, Math.ceil((rawMaxY + 4) / 5) * 5);

    const mapX = (x) => {
      if (isLog) {
        const lMin = Math.log10(Math.max(1e-4, domMinX));
        const lMax = Math.log10(Math.max(domMinX * 1.1, domMaxX));
        return pad.left + ((Math.log10(Math.max(1e-4, x)) - lMin) / Math.max(1e-6, lMax - lMin)) * plotW;
      }
      return pad.left + ((x - domMinX) / Math.max(1e-6, domMaxX - domMinX)) * plotW;
    };
    const mapY = (y) => pad.top + plotH - ((y - domMinY) / Math.max(1e-6, domMaxY - domMinY)) * plotH;

    const xTicks = (isLog ? niceLogTicks(domMinX, domMaxX) : niceLinearTicks(domMinX, domMaxX, 5))
      .map((xv) => ({ val: xv, px: mapX(xv) }))
      .filter((t) => t.px >= pad.left - 2 && t.px <= pad.left + plotW + 2);
    const yTicks = niceLinearTicks(domMinY, domMaxY, 5)
      .map((yv) => ({ val: yv, py: mapY(yv) }))
      .filter((t) => t.py >= pad.top - 2 && t.py <= pad.top + plotH + 2);

    const targetCoords = new Map();
    for (const pt of valid) {
      targetCoords.set(pt.model.id, { px: mapX(pt.x), py: mapY(pt.y) });
    }

    // Collision-avoided labels for Pareto frontier models
    const placedBoxes = [];
    const collides = (box) =>
      placedBoxes.some((b) => !(box.x2 < b.x1 || box.x1 > b.x2 || box.y2 < b.y1 || box.y1 > b.y2));

    const frontierCoords = frontier.map((pt) => {
      const c = targetCoords.get(pt.model.id);
      placedBoxes.push({ x1: c.px - 15, y1: c.py - 15, x2: c.px + 15, y2: c.py + 15 });
      return { ...pt, px: c.px, py: c.py };
    });

    const labelOrder = [...frontierCoords].sort((a, b) => b.y - a.y);
    const labels = new Map();
    for (const pt of labelOrder) {
      const shortLbl = pt.model.name.length > 22 ? `${pt.model.name.slice(0, 21)}…` : pt.model.name;
      const scoreTxt = formatColValue(pt.y, { format: "index" });
      const estW = Math.min(200, shortLbl.length * 6.6 + scoreTxt.length * 6.6 + 18);
      const estH = 21;

      const candidates = cfg.lowerIsBetter
        ? [
            { x: pt.px - estW - 18, y: pt.py - estH / 2 },
            { x: pt.px - estW - 8, y: pt.py - estH - 18 },
            { x: pt.px - estW / 2, y: pt.py - estH - 18 },
            { x: pt.px + 18, y: pt.py - estH / 2 },
            { x: pt.px - estW - 8, y: pt.py + 18 },
            { x: pt.px + 8, y: pt.py + 18 },
            { x: pt.px - estW / 2, y: pt.py + 18 },
          ]
        : [
            { x: pt.px + 18, y: pt.py - estH / 2 },
            { x: pt.px + 8, y: pt.py - estH - 18 },
            { x: pt.px - estW / 2, y: pt.py - estH - 18 },
            { x: pt.px - estW - 18, y: pt.py - estH / 2 },
            { x: pt.px - estW - 8, y: pt.py + 18 },
            { x: pt.px + 8, y: pt.py + 18 },
            { x: pt.px - estW / 2, y: pt.py + 18 },
          ];

      for (const cand of candidates) {
        const box = { x1: cand.x - 3, y1: cand.y - 2, x2: cand.x + estW + 3, y2: cand.y + estH + 2 };
        const inside = box.x1 >= pad.left - 8 && box.x2 <= width - 6 && box.y1 >= 4 && box.y2 <= pad.top + plotH - 2;
        if (inside && !collides(box)) {
          placedBoxes.push(box);
          labels.set(pt.model.id, { x: cand.x, y: cand.y, shortLbl, scoreTxt });
          break;
        }
      }
    }

    return { cfg, valid, frontier, frontierSet, dominatorMap, width, height, pad, plotW, plotH, xTicks, yTicks, targetCoords, labels };
  }, [pareto, paretoScale, stageSize]);

  // Smooth Bézier Easing coordinate morph whenever target coordinates change
  useEffect(() => {
    const target = layout.targetCoords;
    const prev = prevCoordsRef.current;

    if (rafRef.current) cancelAnimationFrame(rafRef.current);

    if (prev.size === 0 || target.size === 0) {
      prevCoordsRef.current = new Map(target);
      setAnimCoords(new Map(target));
      return;
    }

    const startMap = new Map();
    let hasMovement = false;
    for (const [id, dst] of target.entries()) {
      const src = prev.get(id) || dst;
      if (Math.abs(src.px - dst.px) > 0.5 || Math.abs(src.py - dst.py) > 0.5) {
        hasMovement = true;
      }
      startMap.set(id, src);
    }

    if (!hasMovement) {
      prevCoordsRef.current = new Map(target);
      setAnimCoords(new Map(target));
      return;
    }

    const duration = 440;
    const t0 = performance.now();

    const step = (now) => {
      const rawT = Math.min(1, (now - t0) / duration);
      const eased = BEZIERS.chartMorph(rawT);
      const cur = new Map();
      for (const [id, dst] of target.entries()) {
        const src = startMap.get(id) || dst;
        cur.set(id, {
          px: src.px + (dst.px - src.px) * eased,
          py: src.py + (dst.py - src.py) * eased,
        });
      }
      prevCoordsRef.current = cur;
      setAnimCoords(cur);
      if (rawT < 1) {
        rafRef.current = requestAnimationFrame(step);
      } else {
        rafRef.current = null;
      }
    };

    rafRef.current = requestAnimationFrame(step);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [layout.targetCoords]);

  const getCoord = (id) => animCoords.get(id) || layout.targetCoords.get(id);

  const frontierLinePoints = useMemo(() => {
    if (layout.frontier.length < 2) return null;
    const pts = layout.frontier
      .map((p) => getCoord(p.model.id))
      .filter(Boolean)
      .map((c) => `${c.px.toFixed(1)},${c.py.toFixed(1)}`);
    if (pts.length < 2) return null;
    const first = getCoord(layout.frontier[0].model.id);
    const last = getCoord(layout.frontier[layout.frontier.length - 1].model.id);
    const baseY = (layout.pad.top + layout.plotH).toFixed(1);
    return {
      line: pts.join(" "),
      poly: `${first.px.toFixed(1)},${baseY} ${pts.join(" ")} ${last.px.toFixed(1)},${baseY}`,
    };
  }, [layout, animCoords]);

  const tooltipInfo = useMemo(() => {
    if (!hovered) return null;
    const pt = layout.valid.find((p) => p.model.id === hovered.id);
    if (!pt) return null;
    const m = pt.model;
    const v = getVendor(data, m.vendor);
    const isFrontier = layout.frontierSet.has(m.id);
    const dom = layout.dominatorMap.get(m.id);
    const ttW = 254;
    const ttH = 144;
    const left = hovered.px + 18 + ttW > layout.width ? Math.max(8, hovered.px - ttW - 18) : hovered.px + 18;
    const top = Math.max(8, Math.min(layout.height - ttH - 8, hovered.py - ttH / 2));
    return {
      pt,
      m,
      v,
      isFrontier,
      dom,
      left,
      top,
      priceVal: getModelParetoVal(m, "priceBlended"),
      taskVal: getModelParetoVal(m, "costPerTask"),
      speedVal: getModelParetoVal(m, "outputSpeed"),
    };
  }, [hovered, layout, data]);

  return (
    <section id="pareto-section" className="surface-card pareto-card" aria-label="帕累托前沿">
      <div className="pareto-header">
        <div className="pareto-controls">
          <SlidingSegmented
            id="pareto-mode-seg"
            layoutId="pareto-mode-pill"
            items={MODE_ITEMS}
            value={paretoMode}
            onChange={(nextMode) => onModeChange(nextMode)}
            ariaLabel="横轴维度"
          />
          <SlidingSegmented
            id="pareto-scale-seg"
            layoutId="pareto-scale-pill"
            items={SCALE_ITEMS}
            value={paretoScale}
            onChange={(nextScale) => onScaleChange(nextScale)}
            ariaLabel="刻度"
          />
        </div>
        <NumberFlowGroup>
          <div className="pareto-meta" id="pareto-meta">
            <span className="pareto-legend-item">
              <span className="pareto-line-sample" />
              <strong className="mono">
                <NumberFlow value={layout.frontier.length} />
              </strong>{" "}
              前沿
            </span>
            <span className="pareto-legend-item">
              <span className="pareto-dot-sample" />
              <span className="mono">
                <NumberFlow value={Math.max(0, layout.valid.length - layout.frontier.length)} />
              </span>{" "}
              候选
            </span>
          </div>
        </NumberFlowGroup>
      </div>

      <div className="pareto-stage" id="pareto-stage" ref={stageRef}>
        {layout.valid.length === 0 ? (
          <div className="empty-state" style={{ paddingTop: 140 }}>
            无匹配数据
          </div>
        ) : (
          <>
            <svg
              className="pareto-svg"
              id="pareto-svg"
              viewBox={`0 0 ${layout.width} ${layout.height}`}
              aria-label={layout.cfg.title}
            >
              {layout.yTicks.map((t) => (
                <g key={`y-${t.val}`}>
                  <line
                    className="pareto-grid-line"
                    x1={layout.pad.left}
                    y1={t.py.toFixed(1)}
                    x2={layout.pad.left + layout.plotW}
                    y2={t.py.toFixed(1)}
                  />
                  <text
                    className="pareto-tick-label"
                    x={layout.pad.left - 8}
                    y={(t.py + 3.5).toFixed(1)}
                    textAnchor="end"
                  >
                    {Math.round(t.val)}
                  </text>
                </g>
              ))}

              {layout.xTicks.map((t) => (
                <g key={`x-${t.val}`}>
                  <line
                    className="pareto-grid-line"
                    x1={t.px.toFixed(1)}
                    y1={layout.pad.top}
                    x2={t.px.toFixed(1)}
                    y2={layout.pad.top + layout.plotH}
                  />
                  <text
                    className="pareto-tick-label"
                    x={t.px.toFixed(1)}
                    y={(layout.pad.top + layout.plotH + 16).toFixed(1)}
                    textAnchor="middle"
                  >
                    {formatAxisTick(t.val, layout.cfg.format)}
                  </text>
                </g>
              ))}

              <line
                className="pareto-axis-line"
                x1={layout.pad.left}
                y1={layout.pad.top + layout.plotH}
                x2={layout.pad.left + layout.plotW}
                y2={layout.pad.top + layout.plotH}
              />
              <line
                className="pareto-axis-line"
                x1={layout.pad.left}
                y1={layout.pad.top}
                x2={layout.pad.left}
                y2={layout.pad.top + layout.plotH}
              />
              <text
                className="pareto-axis-title"
                x={(layout.pad.left + layout.plotW / 2).toFixed(1)}
                y={layout.height - 10}
                textAnchor="middle"
              >
                {layout.cfg.axisLabel}
              </text>
              <text
                className="pareto-axis-title"
                transform={`translate(15 ${(layout.pad.top + layout.plotH / 2).toFixed(1)}) rotate(-90)`}
                textAnchor="middle"
              >
                AA Index ↑
              </text>

              {frontierLinePoints && (
                <>
                  <polygon className="pareto-envelope" points={frontierLinePoints.poly} />
                  <polyline className="pareto-frontier-line" points={frontierLinePoints.line} />
                </>
              )}

              {layout.valid.map((pt) => {
                if (layout.frontierSet.has(pt.model.id)) return null;
                const c = getCoord(pt.model.id);
                if (!c) return null;
                return (
                  <circle
                    key={pt.model.id}
                    className={`pareto-dot${pt.model.isOpen ? " is-open" : ""}`}
                    cx={c.px.toFixed(1)}
                    cy={c.py.toFixed(1)}
                    r="5"
                    style={paretoOnly ? { opacity: 0.18 } : undefined}
                    onMouseEnter={() => setHovered({ id: pt.model.id, px: c.px, py: c.py })}
                    onMouseLeave={() => setHovered(null)}
                    onClick={() => onSelectModel(pt.model.id)}
                  />
                );
              })}
            </svg>

            <div className="pareto-overlay" id="pareto-overlay">
              {layout.frontier.map((pt) => {
                const c = getCoord(pt.model.id);
                if (!c) return null;
                const v = getVendor(data, pt.model.vendor);
                const lp = layout.labels.get(pt.model.id);
                return (
                  <React.Fragment key={pt.model.id}>
                    <motion.button
                      type="button"
                      className="pareto-node"
                      style={{ left: `${c.px.toFixed(1)}px`, top: `${c.py.toFixed(1)}px` }}
                      aria-label={pt.model.name}
                      whileHover={{ scale: 1.18 }}
                      whileTap={TAPS.node}
                      onMouseEnter={() => setHovered({ id: pt.model.id, px: c.px, py: c.py })}
                      onMouseLeave={() => setHovered(null)}
                      onFocus={() => setHovered({ id: pt.model.id, px: c.px, py: c.py })}
                      onBlur={() => setHovered(null)}
                      onClick={() => onSelectModel(pt.model.id)}
                    >
                      {v.icon ? (
                        <img src={v.icon} alt={v.name} data-mono={v.mono ? "true" : "false"} />
                      ) : (
                        <span className="vendor-fallback-text">{v.name.slice(0, 2)}</span>
                      )}
                    </motion.button>
                    {lp && (
                      <div
                        className="pareto-node-label"
                        style={{ left: `${lp.x.toFixed(1)}px`, top: `${lp.y.toFixed(1)}px` }}
                      >
                        {lp.shortLbl}
                        <span className="mono">{lp.scoreTxt}</span>
                      </div>
                    )}
                  </React.Fragment>
                );
              })}
            </div>

            <div
              className={`pareto-tooltip${tooltipInfo ? " visible" : ""}`}
              id="pareto-tooltip"
              role="tooltip"
              style={
                tooltipInfo
                  ? { left: `${tooltipInfo.left.toFixed(1)}px`, top: `${tooltipInfo.top.toFixed(1)}px` }
                  : undefined
              }
            >
              {tooltipInfo && (
                <>
                  <div className="pareto-tt-head">
                    <VendorIcon vendor={tooltipInfo.v} size="sm" />
                    <div>
                      <div className="pareto-tt-name">{tooltipInfo.m.name}</div>
                      <div className="pareto-tt-vendor">
                        {tooltipInfo.v.name} · {tooltipInfo.m.license}
                      </div>
                    </div>
                  </div>
                  <div className="pareto-tt-metrics">
                    <div className="pareto-tt-kv">
                      <span className="pareto-tt-k">AA Index</span>
                      <span className="pareto-tt-v">{formatColValue(tooltipInfo.pt.y, { format: "index" })}</span>
                    </div>
                    <div className="pareto-tt-kv">
                      <span className="pareto-tt-k">$/1M</span>
                      <span className="pareto-tt-v">
                        {tooltipInfo.priceVal != null ? formatColValue(tooltipInfo.priceVal, { format: "usd" }) : "—"}
                      </span>
                    </div>
                    <div className="pareto-tt-kv">
                      <span className="pareto-tt-k">$/Task</span>
                      <span className="pareto-tt-v">
                        {tooltipInfo.taskVal != null ? formatColValue(tooltipInfo.taskVal, { format: "usdTask" }) : "—"}
                      </span>
                    </div>
                    <div className="pareto-tt-kv">
                      <span className="pareto-tt-k">tok/s</span>
                      <span className="pareto-tt-v">
                        {tooltipInfo.speedVal != null ? Math.round(tooltipInfo.speedVal) : "—"}
                      </span>
                    </div>
                  </div>
                  {tooltipInfo.isFrontier ? (
                    <div className="pareto-tt-status">
                      <strong>Pareto Frontier</strong>
                    </div>
                  ) : tooltipInfo.dom ? (
                    <div className="pareto-tt-status">
                      参考：<strong>{tooltipInfo.dom.model.name}</strong> (
                      {formatColValue(tooltipInfo.dom.y, { format: "index" })} /{" "}
                      {formatColValue(tooltipInfo.dom.x, { format: layout.cfg.format })})
                    </div>
                  ) : null}
                </>
              )}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
