import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import NumberFlow, { NumberFlowGroup } from "@number-flow/react";
import { APPLE_EASE, BEZIERS, NUMBER_FLOW_TIMING, SPRINGS, TAPS } from "../lib/motion";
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

function estimateInitialStageSize() {
  if (typeof window === "undefined") return { width: 960, height: 410 };
  const vw = window.innerWidth || 960;
  const isMobile = vw <= 640;
  if (isMobile) {
    // 10px*2 main padding + 10px*2 card padding + 2px borders
    return { width: Math.max(260, vw - 42), height: 300 };
  }
  const containerW = Math.min(1360, vw) - 40;
  return { width: Math.max(300, containerW - 34), height: 410 };
}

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
  const [stageSize, setStageSize] = useState(estimateInitialStageSize);
  const [hovered, setHovered] = useState(null);

  // Imperative 120fps DOM refs — ZERO React re-renders during coordinate morph flight
  const prevCoordsRef = useRef(new Map());
  const prevLabelsRef = useRef(new Map());
  const prevMorphSigRef = useRef("");
  const dotRefs = useRef(new Map());
  const nodeRefs = useRef(new Map());
  const labelRefs = useRef(new Map());
  const frontierLineRef = useRef(null);
  const envelopeRef = useRef(null);
  const rafRef = useRef(null);

  // Fine-tune stage size on actual DOM box & window resize (snaps silently without fake data-morph flight)
  useLayoutEffect(() => {
    const node = stageRef.current;
    if (!node) return;
    const measure = () => {
      const w = node.clientWidth;
      const h = node.clientHeight;
      if (w > 0 && h > 0) {
        setStageSize((prev) => {
          const nw = Math.max(260, Math.round(w));
          const nh = Math.max(240, Math.round(h));
          if (Math.abs(prev.width - nw) > 2 || Math.abs(prev.height - nh) > 2) {
            return { width: nw, height: nh };
          }
          return prev;
        });
      }
    };
    measure();
    if (typeof ResizeObserver === "undefined") return undefined;
    const ro = new ResizeObserver(measure);
    ro.observe(node);
    return () => ro.disconnect();
  }, []);

  const morphSignature = useMemo(() => {
    const fIds = pareto.frontier.map((p) => p.model.id).join(",");
    return `${paretoMode}|${paretoScale}|${pareto.valid.length}|${fIds}`;
  }, [paretoMode, paretoScale, pareto]);

  const layout = useMemo(() => {
    const { cfg, valid, frontier, frontierSet, dominatorMap } = pareto;
    const { width, height } = stageSize;
    const pad = { top: 24, right: 28, bottom: 44, left: 50 };
    const plotW = Math.max(120, width - pad.left - pad.right);
    const plotH = Math.max(120, height - pad.top - pad.bottom);

    if (!valid.length) {
      return {
        ready: true,
        cfg,
        valid,
        frontier,
        frontierSet,
        dominatorMap,
        width,
        height,
        pad,
        plotW,
        plotH,
        xTicks: [],
        yTicks: [],
        targetCoords: new Map(),
        labels: new Map(),
      };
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

    return {
      ready: true,
      cfg,
      valid,
      frontier,
      frontierSet,
      dominatorMap,
      width,
      height,
      pad,
      plotW,
      plotH,
      xTicks,
      yTicks,
      targetCoords,
      labels,
    };
  }, [pareto, paretoScale, stageSize]);

  // Apply coordinates imperatively to DOM & SVG with ZERO React re-renders (pure 120fps)
  useLayoutEffect(() => {
    if (!layout.ready) return;
    const target = layout.targetCoords;
    const targetLabels = layout.labels;
    const prev = prevCoordsRef.current;
    const prevLbls = prevLabelsRef.current;
    const prevSig = prevMorphSigRef.current;
    const dataChanged = Boolean(prevSig && prevSig !== morphSignature);
    prevMorphSigRef.current = morphSignature;

    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }

    const baseY = (layout.pad.top + layout.plotH).toFixed(1);

    const paintFrame = (coordsMap, labelsMap) => {
      for (const [id, c] of coordsMap.entries()) {
        const circle = dotRefs.current.get(id);
        if (circle) {
          circle.setAttribute("cx", c.px.toFixed(2));
          circle.setAttribute("cy", c.py.toFixed(2));
        }
        const nodeEl = nodeRefs.current.get(id);
        if (nodeEl) {
          nodeEl.style.transform = `translate3d(${c.px.toFixed(2)}px, ${c.py.toFixed(2)}px, 0) translate(-50%, -50%)`;
        }
      }

      for (const [id, lp] of labelsMap.entries()) {
        const lblEl = labelRefs.current.get(id);
        if (lblEl) {
          lblEl.style.transform = `translate3d(${lp.x.toFixed(2)}px, ${lp.y.toFixed(2)}px, 0)`;
        }
      }

      if (layout.frontier.length >= 2) {
        const pts = [];
        let first = null;
        let last = null;
        for (const fpt of layout.frontier) {
          const c = coordsMap.get(fpt.model.id);
          if (c) {
            if (!first) first = c;
            last = c;
            pts.push(`${c.px.toFixed(2)},${c.py.toFixed(2)}`);
          }
        }
        if (pts.length >= 2 && first && last) {
          const lineStr = pts.join(" ");
          if (frontierLineRef.current) frontierLineRef.current.setAttribute("points", lineStr);
          if (envelopeRef.current) {
            envelopeRef.current.setAttribute(
              "points",
              `${first.px.toFixed(2)},${baseY} ${lineStr} ${last.px.toFixed(2)},${baseY}`
            );
          }
        }
      }
    };

    // Only animate Bézier coordinate flight when mode/scale/filter changed — NEVER on initial mount or resize!
    if (!dataChanged || prev.size === 0 || target.size === 0) {
      prevCoordsRef.current = new Map(target);
      prevLabelsRef.current = new Map(targetLabels);
      paintFrame(target, targetLabels);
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

    const startLblMap = new Map();
    for (const [id, dst] of targetLabels.entries()) {
      const prevL = prevLbls.get(id);
      if (prevL) {
        startLblMap.set(id, prevL);
        if (Math.abs(prevL.x - dst.x) > 0.5 || Math.abs(prevL.y - dst.y) > 0.5) hasMovement = true;
      } else {
        // Newly surfaced frontier label starts near its node's start position
        const nodeStart = startMap.get(id);
        startLblMap.set(
          id,
          nodeStart ? { ...dst, x: nodeStart.px - 40, y: nodeStart.py - 12 } : dst
        );
      }
    }

    if (!hasMovement) {
      prevCoordsRef.current = new Map(target);
      prevLabelsRef.current = new Map(targetLabels);
      paintFrame(target, targetLabels);
      return;
    }

    // Long, creamy 580ms Apple Bézier flight — visually buttery at 120Hz
    const duration = 580;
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

      const curLbl = new Map();
      for (const [id, dst] of targetLabels.entries()) {
        const src = startLblMap.get(id) || dst;
        curLbl.set(id, {
          ...dst,
          x: src.x + (dst.x - src.x) * eased,
          y: src.y + (dst.y - src.y) * eased,
        });
      }

      prevCoordsRef.current = cur;
      prevLabelsRef.current = curLbl;
      paintFrame(cur, curLbl);

      if (rawT < 1) {
        rafRef.current = requestAnimationFrame(step);
      } else {
        rafRef.current = null;
      }
    };

    // Paint initial frame immediately so first paint never flickers at destination
    paintFrame(startMap, startLblMap);
    rafRef.current = requestAnimationFrame(step);

    return () => {
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [layout, morphSignature]);

  const initialFrontierPoints = useMemo(() => {
    if (!layout.ready || layout.frontier.length < 2) return null;
    const pts = layout.frontier
      .map((p) => layout.targetCoords.get(p.model.id))
      .filter(Boolean)
      .map((c) => `${c.px.toFixed(2)},${c.py.toFixed(2)}`);
    if (pts.length < 2) return null;
    const first = layout.targetCoords.get(layout.frontier[0].model.id);
    const last = layout.targetCoords.get(layout.frontier[layout.frontier.length - 1].model.id);
    const baseY = (layout.pad.top + layout.plotH).toFixed(1);
    return {
      line: pts.join(" "),
      poly: `${first.px.toFixed(2)},${baseY} ${pts.join(" ")} ${last.px.toFixed(2)},${baseY}`,
    };
  }, [layout]);

  const tooltipInfo = useMemo(() => {
    if (!hovered || !layout.ready) return null;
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
    <section id="pareto-section" className="surface-card pareto-card" aria-label="帕累托前沿图表">
      <div className="pareto-header">
        <div className="pareto-controls">
          <SlidingSegmented
            id="pareto-axis-seg"
            layoutId="pareto-axis-pill"
            items={MODE_ITEMS}
            value={paretoMode}
            onChange={onModeChange}
            ariaLabel="帕累托横轴"
          />
          <SlidingSegmented
            id="pareto-scale-seg"
            layoutId="pareto-scale-pill"
            items={SCALE_ITEMS}
            value={paretoScale}
            onChange={onScaleChange}
            ariaLabel="坐标轴刻度"
          />
        </div>

        <NumberFlowGroup>
          <div className="pareto-meta" id="pareto-meta">
            <span className="pareto-legend-item">
              <span className="pareto-line-sample" />
              <strong className="mono">
                <NumberFlow value={layout.frontier.length} {...NUMBER_FLOW_TIMING} willChange />
              </strong>{" "}
              前沿
            </span>
            <span className="pareto-legend-item">
              <span className="pareto-dot-sample" />
              <span className="mono">
                <NumberFlow
                  value={Math.max(0, layout.valid.length - layout.frontier.length)}
                  {...NUMBER_FLOW_TIMING}
                  willChange
                />
              </span>{" "}
              候选
            </span>
          </div>
        </NumberFlowGroup>
      </div>

      <div className="pareto-stage" id="pareto-stage" ref={stageRef}>
        {!layout.ready ? null : layout.valid.length === 0 ? (
          <div className="empty-state">无符合条件数据</div>
        ) : (
          <>
            <svg
              id="pareto-svg"
              className="pareto-svg"
              viewBox={`0 0 ${layout.width} ${layout.height}`}
              preserveAspectRatio="none"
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
                    {t.val}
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
                    y={(layout.pad.top + layout.plotH + 17).toFixed(1)}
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
                y={(layout.height - 8).toFixed(1)}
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

              {initialFrontierPoints && (
                <>
                  <polygon
                    ref={envelopeRef}
                    className="pareto-envelope"
                    points={initialFrontierPoints.poly}
                  />
                  <polyline
                    ref={frontierLineRef}
                    className="pareto-frontier-line"
                    points={initialFrontierPoints.line}
                  />
                </>
              )}

              {layout.valid.map((pt) => {
                if (layout.frontierSet.has(pt.model.id)) return null;
                const c = layout.targetCoords.get(pt.model.id);
                if (!c) return null;
                return (
                  <circle
                    key={pt.model.id}
                    ref={(el) => {
                      if (el) dotRefs.current.set(pt.model.id, el);
                      else dotRefs.current.delete(pt.model.id);
                    }}
                    className={`pareto-dot${pt.model.isOpen ? " is-open" : ""}`}
                    cx={c.px.toFixed(2)}
                    cy={c.py.toFixed(2)}
                    r="5"
                    style={paretoOnly ? { opacity: 0.18 } : undefined}
                    onMouseEnter={() => {
                      const live = prevCoordsRef.current.get(pt.model.id) || c;
                      setHovered({ id: pt.model.id, px: live.px, py: live.py });
                    }}
                    onMouseLeave={() => setHovered(null)}
                    onClick={() => onSelectModel(pt.model.id)}
                  />
                );
              })}
            </svg>

            <div className="pareto-overlay" id="pareto-overlay">
              {layout.frontier.map((pt) => {
                const c = layout.targetCoords.get(pt.model.id);
                if (!c) return null;
                const v = getVendor(data, pt.model.vendor);
                const lp = layout.labels.get(pt.model.id);
                return (
                  <React.Fragment key={pt.model.id}>
                    <div
                      ref={(el) => {
                        if (el) nodeRefs.current.set(pt.model.id, el);
                        else nodeRefs.current.delete(pt.model.id);
                      }}
                      className="pareto-node-anchor"
                      style={{
                        transform: `translate3d(${c.px.toFixed(2)}px, ${c.py.toFixed(2)}px, 0) translate(-50%, -50%)`,
                      }}
                    >
                      <motion.button
                        type="button"
                        className="pareto-node"
                        aria-label={pt.model.name}
                        whileHover={{ scale: 1.16, transition: SPRINGS.pop }}
                        whileTap={TAPS.node}
                        onMouseEnter={() => {
                          const live = prevCoordsRef.current.get(pt.model.id) || c;
                          setHovered({ id: pt.model.id, px: live.px, py: live.py });
                        }}
                        onMouseLeave={() => setHovered(null)}
                        onFocus={() => {
                          const live = prevCoordsRef.current.get(pt.model.id) || c;
                          setHovered({ id: pt.model.id, px: live.px, py: live.py });
                        }}
                        onBlur={() => setHovered(null)}
                        onClick={() => onSelectModel(pt.model.id)}
                      >
                        {v.icon ? (
                          <img src={v.icon} alt={v.name} data-mono={v.mono ? "true" : "false"} />
                        ) : (
                          <span className="vendor-fallback-text">{v.name.slice(0, 2)}</span>
                        )}
                      </motion.button>
                    </div>
                    {lp && (
                      <div
                        ref={(el) => {
                          if (el) labelRefs.current.set(pt.model.id, el);
                          else labelRefs.current.delete(pt.model.id);
                        }}
                        className="pareto-node-label"
                        style={{
                          transform: `translate3d(${lp.x.toFixed(2)}px, ${lp.y.toFixed(2)}px, 0)`,
                        }}
                      >
                        {lp.shortLbl}
                        <span className="mono">{lp.scoreTxt}</span>
                      </div>
                    )}
                  </React.Fragment>
                );
              })}
            </div>

            <AnimatePresence>
              {tooltipInfo && (
                <motion.div
                  key="pareto-tooltip"
                  className="pareto-tooltip visible"
                  id="pareto-tooltip"
                  role="tooltip"
                  initial={{ opacity: 0, scale: 0.94, x: tooltipInfo.left, y: tooltipInfo.top }}
                  animate={{ opacity: 1, scale: 1, x: tooltipInfo.left, y: tooltipInfo.top }}
                  exit={{ opacity: 0, scale: 0.95 }}
                  transition={{
                    x: { type: "spring", visualDuration: 0.22, bounce: 0 },
                    y: { type: "spring", visualDuration: 0.22, bounce: 0 },
                    opacity: { duration: 0.16, ease: APPLE_EASE },
                    scale: { duration: 0.18, ease: APPLE_EASE },
                  }}
                >
                  <div className="pareto-tt-head">
                    <VendorIcon vendor={tooltipInfo.v} size="sm" />
                    <div>
                      <div className="pareto-tt-name">{tooltipInfo.m.name}</div>
                      <div className="pareto-tt-vendor">
                        {tooltipInfo.v.name} · {tooltipInfo.m.license || (tooltipInfo.m.isOpen ? "Open Weights" : "Proprietary")}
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
                        {tooltipInfo.priceVal != null ? formatColValue(tooltipInfo.priceVal, { format: "price" }) : "—"}
                      </span>
                    </div>
                    <div className="pareto-tt-kv">
                      <span className="pareto-tt-k">$/Task</span>
                      <span className="pareto-tt-v">
                        {tooltipInfo.taskVal != null ? formatColValue(tooltipInfo.taskVal, { format: "cost" }) : "—"}
                      </span>
                    </div>
                    <div className="pareto-tt-kv">
                      <span className="pareto-tt-k">tok/s</span>
                      <span className="pareto-tt-v">
                        {tooltipInfo.speedVal != null ? formatColValue(tooltipInfo.speedVal, { format: "speed" }) : "—"}
                      </span>
                    </div>
                  </div>
                  {tooltipInfo.isFrontier ? (
                    <div className="pareto-tt-status">
                      <strong className="is-opt">帕累托最优</strong>
                    </div>
                  ) : (
                    <div className="pareto-tt-status">
                      优于其的模型：{tooltipInfo.dom ? tooltipInfo.dom.model.name : "—"}
                    </div>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </>
        )}
      </div>
    </section>
  );
}
