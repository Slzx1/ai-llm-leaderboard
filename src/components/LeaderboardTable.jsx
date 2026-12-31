import React, { useEffect, useRef, useState } from "react";
import { LayoutGroup, motion } from "motion/react";
import NumberFlow, { NumberFlowGroup } from "@number-flow/react";
import { NUMBER_FLOW_TIMING, SPRINGS, TAPS, TRANSITIONS } from "../lib/motion";
import {
  PAGE_STEP,
  computeAbsoluteBarPercent,
  formatColValue,
  formatContext,
  formatNumber,
  getVendor,
} from "../lib/leaderboard";
import { VendorIcon } from "./VendorIcon";

export function LeaderboardTable({
  isActive = true,
  data,
  track,
  trackDirection = 1,
  models,
  visibleCount,
  globalStats,
  paretoFrontierSet,
  sortKey,
  sortDir,
  compareIds,
  onSort,
  onToggleCompare,
  onOpenDrawer,
  onLoadMore,
  onLoadAll,
}) {
  const cols = track.columns || [];
  const primaryCol = cols[0];
  const hasVotes = track.models.some((m) => m.votes != null);
  const slice = models.slice(0, visibleCount);
  const remaining = models.length - slice.length;
  const pGlobal = primaryCol ? globalStats[primaryCol.key] : null;

  // Only enable row FLIP when user explicitly sorts within the same track;
  // prevents 25-row layout projection from fighting above-table FluidCollapse unfolds!
  const prevTrackRef = useRef(track.id);
  const prevSortRef = useRef(`${sortKey}:${sortDir}`);
  const [allowRowFlip, setAllowRowFlip] = useState(false);

  useEffect(() => {
    const sortSig = `${sortKey}:${sortDir}`;
    if (prevTrackRef.current !== track.id) {
      prevTrackRef.current = track.id;
      prevSortRef.current = sortSig;
      setAllowRowFlip(false);
      return undefined;
    }
    if (prevSortRef.current !== sortSig) {
      prevSortRef.current = sortSig;
      setAllowRowFlip(true);
      const timer = setTimeout(() => setAllowRowFlip(false), 450);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [track.id, sortKey, sortDir]);

  const enableRowFlip = allowRowFlip && slice.length <= 60;

  const renderArrow = (key) => {
    if (sortKey !== key) return <span className="sort-arrow">⇅</span>;
    return (
      <motion.span
        className="sort-arrow is-active-arrow"
        animate={{ rotate: sortDir === "desc" ? 0 : 180 }}
        transition={SPRINGS.pop}
        aria-hidden="true"
      >
        ↓
      </motion.span>
    );
  };

  return (
    <section className="surface-card table-card" aria-label="排行榜">
      <div className="table-scroll">
        <LayoutGroup id={`table-${track.id}`}>
          <motion.div
            key={track.id}
            initial={trackDirection === 0 ? false : { opacity: 0, x: trackDirection * 16 }}
            animate={{ opacity: 1, x: 0 }}
            transition={TRANSITIONS.view}
          >
            <table
              className="lb-table"
              id={isActive ? "leaderboard-table" : undefined}
              data-col-density={
                cols.length + (hasVotes ? 1 : 0) >= 11
                  ? "ultra"
                  : cols.length + (hasVotes ? 1 : 0) >= 8
                    ? "wide"
                    : "normal"
              }
            >
              <thead id={isActive ? "table-head" : undefined}>
                <tr>
                  <th className="col-check" title="勾选最多 4 款对比" />
                  <th className="col-rank">#</th>
                  <th className="col-model">Model</th>
                  {cols.map((col, idx) => {
                    const sorted = sortKey === col.key;
                    return (
                      <th
                        key={col.key}
                        className={`${idx === 0 ? "col-primary-score" : "th-right"} sortable${sorted ? " sorted" : ""}`}
                        data-sort={col.key}
                        title={col.tooltip || col.label}
                        onClick={() => onSort(col.key)}
                      >
                        <span className="th-inner">
                          {col.label} {renderArrow(col.key)}
                        </span>
                      </th>
                    );
                  })}
                  {hasVotes && (
                    <th
                      className={`th-right sortable${sortKey === "votes" ? " sorted" : ""}`}
                      data-sort="votes"
                      onClick={() => onSort("votes")}
                    >
                      <span className="th-inner">Votes {renderArrow("votes")}</span>
                    </th>
                  )}
                </tr>
              </thead>

              <tbody id={isActive ? "table-body" : undefined}>
                {slice.length === 0 ? (
                  <tr>
                    <td colSpan={cols.length + (hasVotes ? 4 : 3)} className="empty-state">
                      无匹配模型
                    </td>
                  </tr>
                ) : (
                  slice.map((m, i) => {
                    const displayRank = i + 1;
                    const rankCls =
                      displayRank === 1 ? "rank-1" : displayRank === 2 ? "rank-2" : displayRank === 3 ? "rank-3" : "";
                    const v = getVendor(data, m.vendor);
                    const isCompared = compareIds.includes(m.id);
                    const isParetoOpt = Boolean(paretoFrontierSet && paretoFrontierSet.has(m.id));
                    const pVal = primaryCol ? m.scores?.[primaryCol.key] : null;
                    const pct = primaryCol ? computeAbsoluteBarPercent(pVal, primaryCol, pGlobal) : 0;
                    const scaleVal = Math.max(0, Math.min(1, pct / 100));

                    return (
                      <motion.tr
                        key={m.id}
                        layout={enableRowFlip ? "position" : false}
                        transition={SPRINGS.row}
                        data-model-id={m.id}
                        className={isCompared ? "is-compared" : undefined}
                        onClick={() => onOpenDrawer(m.id)}
                      >
                      <td className="col-check" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          className="compare-checkbox"
                          checked={isCompared}
                          onChange={() => onToggleCompare(m.id)}
                          aria-label={`对比 ${m.name}`}
                        />
                      </td>
                      <td className="col-rank">
                        <span className={`rank-badge ${rankCls}`}>{displayRank}</span>
                      </td>
                      <td className="col-model">
                        <div className="model-cell">
                          <VendorIcon
                            vendor={v}
                            selected={isCompared}
                            onClick={(e) => {
                              if (window.matchMedia && window.matchMedia("(max-width: 640px)").matches) {
                                e.stopPropagation();
                                onToggleCompare(m.id);
                              }
                            }}
                          />
                          <div className="model-meta">
                            <span className="model-name" title={m.name}>
                              {m.name}
                            </span>
                            <span className="model-sub">
                              <span>{v.name}</span>
                              <span className={`lic-tag ${m.isOpen ? "open" : "prop"}`}>
                                {m.isOpen ? "Open" : "Prop"}
                              </span>
                              {isParetoOpt && <span className="pareto-badge">Pareto</span>}
                              {m.contextLength && <span className="mono">{formatContext(m.contextLength)}</span>}
                            </span>
                          </div>
                        </div>
                      </td>
                      <td className="col-primary-score">
                        <div className="primary-score-wrap">
                          <div className="primary-score-top">
                            <span className="score-main">{formatColValue(pVal, primaryCol)}</span>
                            {m.ci != null && <span className="score-ci">±{m.ci}</span>}
                          </div>
                          <div className="score-bar-track">
                            <motion.div
                              className="score-bar-fill"
                              initial={{ scaleX: 0 }}
                              animate={{ scaleX: scaleVal }}
                              transition={{
                                ...TRANSITIONS.bar,
                                delay: Math.min(i, 12) * 0.014,
                              }}
                            />
                          </div>
                        </div>
                      </td>

                      {cols.slice(1).map((col) => {
                        const val = m.scores?.[col.key];
                        const isSortedCol = sortKey === col.key;
                        if (val == null) {
                          return (
                            <td key={col.key} className={`td-score${isSortedCol ? " sorted-col" : ""}`}>
                              <span className="dim-pill tier-empty">—</span>
                            </td>
                          );
                        }
                        const cStat = globalStats[col.key];
                        let tier = "";
                        if (cStat) {
                          if (col.lowerIsBetter) {
                            if (val <= cStat.top5) tier = "tier-top";
                            else if (val <= cStat.top15) tier = "tier-high";
                          } else {
                            if (val >= cStat.top5) tier = "tier-top";
                            else if (val >= cStat.top15) tier = "tier-high";
                          }
                        }
                        return (
                          <td key={col.key} className={`td-score${isSortedCol ? " sorted-col" : ""}`}>
                            <span className={`dim-pill ${tier}`}>{formatColValue(val, col)}</span>
                          </td>
                        );
                      })}

                      {hasVotes && <td className="td-votes">{formatNumber(m.votes)}</td>}
                    </motion.tr>
                  );
                })
              )}
            </tbody>
            </table>
          </motion.div>
        </LayoutGroup>
      </div>

      <div id={isActive ? "table-footer" : undefined} className="table-footer">
        <NumberFlowGroup>
          <span className="mono">
            <NumberFlow value={slice.length} {...NUMBER_FLOW_TIMING} willChange /> /{" "}
            <NumberFlow value={models.length} {...NUMBER_FLOW_TIMING} willChange />
          </span>
        </NumberFlowGroup>
        {remaining > 0 && (
          <div className="table-footer-actions">
            <motion.button
              type="button"
              className="btn btn-ghost btn-xs"
              whileTap={TAPS.button}
              onClick={onLoadMore}
            >
              +{Math.min(PAGE_STEP, remaining)}
            </motion.button>
            <motion.button
              type="button"
              className="btn btn-ghost btn-xs"
              whileTap={TAPS.button}
              onClick={onLoadAll}
            >
              全部
            </motion.button>
          </div>
        )}
      </div>
    </section>
  );
}
