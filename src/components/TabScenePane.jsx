import React, { useMemo } from "react";
import { AnimatePresence, motion } from "motion/react";
import NumberFlow, { NumberFlowGroup } from "@number-flow/react";
import { NUMBER_FLOW_TIMING, SPRINGS, TAPS } from "../lib/motion";
import {
  PAGE_STEP,
  PARETO_MODES,
  computeColumnStats,
  computeParetoFrontier,
  filterAndSortModels,
  getGlobalTierBaseline,
  getNavGroupTracks,
  getNumberFlowProps,
  getVendor,
  supportsPareto,
} from "../lib/leaderboard";
import { SlidingSegmented } from "./SlidingSegmented";
import { SpringToggleChip } from "./SpringToggleChip";
import { VendorIcon } from "./VendorIcon";
import { VendorRibbon } from "./VendorRibbon";
import { FluidCollapse } from "./FluidCollapse";
import { ParetoChart } from "./ParetoChart";
import { LeaderboardTable } from "./LeaderboardTable";

const LICENSE_ITEMS = [
  { value: "all", label: "全部" },
  { value: "open", label: "开源" },
  { value: "closed", label: "闭源" },
];

/**
 * Self-contained Keep-Alive Scene Pane for one Primary Nav tab ("index" | "pareto" | "arena").
 * Mirrors HHU-Pocket's 120fps GPU scene architecture:
 * - Mounted lazily on first visit, then kept alive in DOM for 0ms repeat switches
 * - Zero height/grid-template-rows layout reflow when switching between 榜单 / 帕累托 / 盲测
 * - Scoped layoutIds per paneGroup prevent Motion pill collisions with hidden Keep-Alive panes
 */
export const TabScenePane = React.memo(function TabScenePane({
  paneGroup,
  isActive,
  data,
  trackId,
  trackDirection,
  isMobileViewport,
  search,
  license,
  vendor,
  sortKey,
  sortDir,
  dedupRelease,
  flagshipOnly,
  paretoOnly,
  paretoMode,
  paretoScale,
  visibleCount,
  mobileFiltersOpen,
  vendorRibbonExpanded,
  compareIds,
  searchInputRef,
  onSwitchTrack,
  onSearchChange,
  onClearSearch,
  onToggleMobileFilters,
  onLicenseChange,
  onVendorChange,
  onToggleParetoOnly,
  onToggleDedup,
  onToggleFlagship,
  onToggleVendorRibbon,
  onParetoModeChange,
  onParetoScaleChange,
  onSort,
  onToggleCompare,
  onOpenDrawer,
  onLoadMore,
  onLoadAll,
}) {
  const track = data?.tracks?.[trackId] || null;

  const subTrackItems = useMemo(() => {
    if (!data) return [];
    const ids = getNavGroupTracks(paneGroup, data);
    return ids.map((id) => {
      const t = data.tracks[id];
      const cnt = t.supportsReleaseDedup
        ? new Set(t.models.map((m) => m.releaseSlug || m.name)).size
        : t.models.length;
      return { value: id, label: t.shortName, count: cnt };
    });
  }, [data, paneGroup]);

  const sortedVendors = useMemo(() => {
    if (!track) return [];
    const eligible = track.models.filter((m) => {
      if (license === "open" && !m.isOpen) return false;
      if (license === "closed" && m.isOpen) return false;
      return true;
    });
    const seenPerVendor = new Map();
    const bestRankPerVendor = new Map();
    for (const m of eligible) {
      const k = track.supportsReleaseDedup && dedupRelease ? m.releaseSlug || m.name : m.id;
      if (!seenPerVendor.has(m.vendor)) seenPerVendor.set(m.vendor, new Set());
      seenPerVendor.get(m.vendor).add(k);
      if (!bestRankPerVendor.has(m.vendor) || m.rank < bestRankPerVendor.get(m.vendor)) {
        bestRankPerVendor.set(m.vendor, m.rank);
      }
    }
    return [...seenPerVendor.entries()]
      .map(([vid, set]) => [vid, set.size])
      .sort((a, b) => (bestRankPerVendor.get(a[0]) ?? 9999) - (bestRankPerVendor.get(b[0]) ?? 9999));
  }, [track, license, dedupRelease]);

  const effectiveSortKey = useMemo(() => {
    if (!track) return sortKey;
    if (sortKey === "votes" && track.models.some((m) => m.votes != null)) return "votes";
    if (track.columns.some((c) => c.key === sortKey)) return sortKey;
    return track.columns[0].key;
  }, [track, sortKey]);

  const effectiveSortDir = useMemo(() => {
    if (!track) return sortDir;
    if (effectiveSortKey === sortKey) return sortDir;
    const primary = track.columns[0];
    return primary.lowerIsBetter ? "asc" : "desc";
  }, [track, effectiveSortKey, sortKey, sortDir]);

  const canPareto = useMemo(() => Boolean(track && supportsPareto(track)), [track]);
  const activeParetoModeKey = PARETO_MODES[paretoMode] ? paretoMode : "priceBlended";

  const baseModels = useMemo(() => {
    if (!track || !data) return [];
    return filterAndSortModels(track, data, {
      search,
      license,
      vendor,
      sortKey: effectiveSortKey,
      sortDir: effectiveSortDir,
      dedupRelease,
      flagshipOnly,
    });
  }, [track, data, search, license, vendor, effectiveSortKey, effectiveSortDir, dedupRelease, flagshipOnly]);

  const pareto = useMemo(() => {
    if (!canPareto) return null;
    return computeParetoFrontier(baseModels, activeParetoModeKey);
  }, [canPareto, baseModels, activeParetoModeKey]);

  const displayModels = useMemo(() => {
    if (paretoOnly && pareto) {
      return baseModels.filter((m) => pareto.frontierSet.has(m.id));
    }
    return baseModels;
  }, [baseModels, paretoOnly, pareto]);

  const globalStats = useMemo(() => {
    if (!track) return {};
    return computeColumnStats(track, getGlobalTierBaseline(track, dedupRelease));
  }, [track, dedupRelease]);

  const sourceMeta = useMemo(() => {
    if (!track || !data?.meta?.sources) return null;
    return data.meta.sources.find((s) => s.id === track.source) || null;
  }, [track, data]);

  const topModel = displayModels[0] || null;
  const activeSortCol = useMemo(() => {
    if (!track) return null;
    return track.columns.find((c) => c.key === effectiveSortKey) || track.columns[0];
  }, [track, effectiveSortKey]);

  const topScoreNum = topModel
    ? effectiveSortKey === "votes"
      ? topModel.votes
      : topModel.scores?.[activeSortCol?.key]
    : null;

  const activeFilterCount =
    (license !== "all" ? 1 : 0) +
    (vendor !== "all" ? 1 : 0) +
    (flagshipOnly ? 1 : 0) +
    (canPareto && paretoOnly ? 1 : 0) +
    (track?.supportsReleaseDedup && !dedupRelease ? 1 : 0);

  if (!track || !data) return null;

  const showSubnavRow = !isMobileViewport || subTrackItems.length > 1;

  const renderFilterControls = (isMobileAnimated) => (
    <div className={`filter-controls${isMobileAnimated ? " is-mobile-animated" : ""}`}>
      <SlidingSegmented
        id={isActive ? "license-seg" : undefined}
        layoutId={`license-pill-${paneGroup}`}
        items={LICENSE_ITEMS}
        value={license}
        onChange={onLicenseChange}
        ariaLabel="许可筛选"
      />

      <select
        id={isActive ? "vendor-select" : undefined}
        className="select-input vendor-select"
        aria-label="按厂商筛选"
        value={vendor}
        onChange={(e) => onVendorChange(e.target.value)}
      >
        <option value="all">全部厂商 ({sortedVendors.length})</option>
        {sortedVendors.map(([vid, cnt]) => {
          const v = getVendor(data, vid);
          return (
            <option key={vid} value={vid}>
              {v.name} ({cnt})
            </option>
          );
        })}
      </select>

      <div className="toggle-group">
        <SpringToggleChip
          id={isActive ? "pareto-only-wrap" : undefined}
          hidden={!canPareto}
          checked={paretoOnly}
          onChange={onToggleParetoOnly}
          label="仅前沿"
          title="仅显示当前帕累托前沿模型"
        />
        <SpringToggleChip
          id={isActive ? "dedup-release-wrap" : undefined}
          hidden={!track.supportsReleaseDedup}
          checked={dedupRelease}
          onChange={onToggleDedup}
          label="去重"
          title="同模型不同推理档位仅保留最优"
        />
        <SpringToggleChip
          id={isActive ? "flagship-toggle-wrap" : undefined}
          checked={flagshipOnly}
          onChange={onToggleFlagship}
          label="各厂最强"
          title="每个厂商仅保留排名最高一款"
        />
      </div>
    </div>
  );

  return (
    <div className="tab-stage">
      {/* Sub-Track Strip & Desktop Inline Telemetry */}
      {showSubnavRow && (
        <div id={isActive ? "subnav-row" : undefined} className="subnav-row">
          {subTrackItems.length > 1 && (
            <div className="subtrack-scroll">
              <SlidingSegmented
                id={isActive ? "subtrack-seg" : undefined}
                layoutId={`subtrack-pill-${paneGroup}`}
                className="subtrack-seg"
                role="tablist"
                ariaLabel="维度切换"
                items={subTrackItems}
                value={track.id}
                onChange={onSwitchTrack}
              />
            </div>
          )}

          <div className="subnav-meta">
            <NumberFlowGroup>
              <span id={isActive ? "subnav-leader" : undefined} className="subnav-leader">
                {topModel ? (
                  <>
                    <span className="leader-rank">#1</span>
                    <VendorIcon vendor={getVendor(data, topModel.vendor)} size="sm" />
                    <span className="leader-name" title={topModel.name}>
                      {topModel.name}
                    </span>
                    <span className="leader-score">
                      {topScoreNum != null ? (
                        effectiveSortKey === "votes" ? (
                          <NumberFlow value={Number(topScoreNum)} {...NUMBER_FLOW_TIMING} willChange />
                        ) : (
                          <NumberFlow
                            value={Number(topScoreNum)}
                            {...getNumberFlowProps(activeSortCol)}
                            {...NUMBER_FLOW_TIMING}
                            willChange
                          />
                        )
                      ) : (
                        "—"
                      )}
                    </span>
                    <span className="leader-sep">·</span>
                    <span className="leader-count">
                      <NumberFlow value={displayModels.length} suffix=" 款" {...NUMBER_FLOW_TIMING} willChange />
                    </span>
                  </>
                ) : (
                  <span className="leader-count">0 款</span>
                )}
              </span>
            </NumberFlowGroup>

            {sourceMeta && (
              <a
                id={isActive ? "subnav-source" : undefined}
                className="source-link"
                href={sourceMeta.url}
                target="_blank"
                rel="noopener noreferrer"
              >
                {sourceMeta.name} ↗
              </a>
            )}
          </div>
        </div>
      )}

      {/* Search & Filter Card */}
      <section
        id={isActive ? "toolbar" : undefined}
        className={`search-card control-card${mobileFiltersOpen ? " filters-open" : ""}`}
        aria-label="搜索与筛选"
      >
        <div className="search-row">
          <div className="search-field">
            <svg className="search-icon" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="11" cy="11" r="8" />
              <path d="m21 21-4.3-4.3" />
            </svg>
            <input
              ref={isActive ? searchInputRef : undefined}
              id={isActive ? "search-input" : undefined}
              className="search-input"
              type="search"
              placeholder="搜索模型或厂商"
              autoComplete="off"
              spellCheck={false}
              value={search}
              onChange={(e) => onSearchChange(e.target.value)}
            />
            <AnimatePresence>
              {search.length > 0 && (
                <motion.button
                  id={isActive ? "search-clear" : undefined}
                  className="field-icon-btn"
                  type="button"
                  title="清空"
                  aria-label="清空"
                  initial={{ opacity: 0, scale: 0.7 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.7 }}
                  transition={SPRINGS.pop}
                  whileTap={TAPS.icon}
                  onClick={onClearSearch}
                >
                  <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                    <path d="M18 6L6 18M6 6l12 12" />
                  </svg>
                </motion.button>
              )}
            </AnimatePresence>
          </div>

          <motion.button
            id={isActive ? "btn-mobile-filter" : undefined}
            className="btn btn-secondary btn-sm mobile-filter-btn"
            type="button"
            aria-expanded={mobileFiltersOpen}
            aria-controls={isActive ? "toolbar" : undefined}
            whileTap={TAPS.button}
            onClick={onToggleMobileFilters}
          >
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3" />
            </svg>
            <span>筛选</span>
            <AnimatePresence>
              {activeFilterCount > 0 && (
                <motion.span
                  id={isActive ? "mobile-filter-badge" : undefined}
                  className="filter-badge"
                  initial={{ scale: 0.4, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  exit={{ scale: 0.4, opacity: 0 }}
                  transition={SPRINGS.pop}
                >
                  {activeFilterCount}
                </motion.span>
              )}
            </AnimatePresence>
          </motion.button>
        </div>

        {isMobileViewport ? (
          <FluidCollapse
            open={mobileFiltersOpen}
            id={`mobile-filter-drawer-${paneGroup}`}
            className="filter-collapse-wrap"
            spaceBefore={8}
          >
            {renderFilterControls(true)}
          </FluidCollapse>
        ) : (
          renderFilterControls(false)
        )}
      </section>

      {/* Official-Logo Vendor Ribbon */}
      <VendorRibbon
        id={isActive ? "vendor-ribbon" : undefined}
        layoutId={`vendor-active-pill-${paneGroup}`}
        data={data}
        sortedVendors={sortedVendors}
        vendor={vendor}
        expanded={vendorRibbonExpanded}
        onSelectVendor={onVendorChange}
        onToggleExpanded={onToggleVendorRibbon}
      />

      {/* Static Pareto Frontier Chart inside the Keep-Alive Pareto scene (ZERO height-collapse stutter!) */}
      {track.isParetoTrack && pareto && (
        <ParetoChart
          data={data}
          pareto={pareto}
          paretoMode={activeParetoModeKey}
          paretoScale={paretoScale}
          paretoOnly={paretoOnly}
          onModeChange={onParetoModeChange}
          onScaleChange={onParetoScaleChange}
          onSelectModel={onOpenDrawer}
        />
      )}

      {/* Leaderboard Table */}
      <LeaderboardTable
        isActive={isActive}
        data={data}
        track={track}
        trackDirection={trackDirection}
        models={displayModels}
        visibleCount={visibleCount}
        globalStats={globalStats}
        paretoFrontierSet={pareto?.frontierSet || null}
        sortKey={effectiveSortKey}
        sortDir={effectiveSortDir}
        compareIds={compareIds}
        onSort={onSort}
        onToggleCompare={onToggleCompare}
        onOpenDrawer={onOpenDrawer}
        onLoadMore={onLoadMore}
        onLoadAll={() => onLoadAll(displayModels.length)}
      />
    </div>
  );
});
