import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { SPRINGS, TAPS } from "./lib/motion";
import {
  PAGE_STEP,
  PARETO_MODES,
  SWR_DEDUP_MS,
  computeAbsoluteBarPercent,
  computeColumnStats,
  computeParetoFrontier,
  computeTrackRankMap,
  fetchFromBestEndpoint,
  filterAndSortModels,
  formatAxisTick,
  formatColValue,
  formatContext,
  formatDateTimeLocal,
  formatFileStamp,
  formatNumber,
  formatShortRelativeTime,
  getGlobalTierBaseline,
  getNavGroupForTrack,
  getNavGroupTracks,
  getVendor,
  niceLinearTicks,
  niceLogTicks,
  readSwrCache,
  safeStorageGet,
  safeStorageSet,
  sanitizeFilenamePart,
  supportsPareto,
  writeSwrCache,
} from "./lib/leaderboard";
import { LiquidGlassSurface } from "./components/LiquidGlassSurface";
import { SlidingSegmented } from "./components/SlidingSegmented";
import { DynamicIslandToast } from "./components/DynamicIslandToast";
import { ModelDetailDrawer } from "./components/ModelDetailDrawer";
import { CompareDock } from "./components/CompareDock";
import { CompareModal } from "./components/CompareModal";
import { ExportModal } from "./components/ExportModal";
import { SourcesModal } from "./components/SourcesModal";
import { TabScenePane } from "./components/TabScenePane";

const THEME_STORAGE_KEY = "modelrank_theme_mode";
const THEME_MODES = ["auto", "light", "dark"];
const THEME_LABELS = {
  auto: "主题：跟随系统",
  light: "主题：浅色",
  dark: "主题：深色",
};

const PRIMARY_NAV_ITEMS = [
  { value: "index", label: "榜单" },
  { value: "pareto", label: "帕累托" },
  { value: "arena", label: "盲测" },
];

function getInitialThemeMode() {
  const saved = safeStorageGet(THEME_STORAGE_KEY) || safeStorageGet("modelrank_theme");
  return THEME_MODES.includes(saved) ? saved : "auto";
}

function getSystemDark() {
  try {
    if (window.AndroidBridge && typeof window.AndroidBridge.isSystemDark === "function") {
      return !!window.AndroidBridge.isSystemDark();
    }
  } catch {}
  return Boolean(window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches);
}

export default function App() {
  // Theme state
  const [themeMode, setThemeMode] = useState(getInitialThemeMode);
  const [systemDark, setSystemDark] = useState(getSystemDark);
  const resolvedTheme = themeMode === "dark" || (themeMode === "auto" && systemDark) ? "dark" : "light";

  // Data & SWR state
  const [data, setData] = useState(() => readSwrCache());
  const [revalidating, setRevalidating] = useState(false);
  const [swrSource, setSwrSource] = useState("");
  const [loadFailed, setLoadFailed] = useState(false);
  const [tickClock, setTickClock] = useState(0);
  const lastRevalidatedAtRef = useRef(0);
  const revalidatingRef = useRef(false);
  const dataRef = useRef(data);
  dataRef.current = data;

  // Navigation & filter state
  const [trackId, setTrackId] = useState(() => {
    const hash = location.hash.replace(/^#/, "");
    return hash || "aa_intelligence";
  });
  const [lastTrackByGroup, setLastTrackByGroup] = useState({
    index: "aa_intelligence",
    pareto: "aa_pareto",
    arena: "lmarena_agent",
  });
  const [sortKey, setSortKey] = useState("intelligenceIndex");
  const [sortDir, setSortDir] = useState("desc");
  const [search, setSearch] = useState("");
  const [license, setLicense] = useState("all");
  const [vendor, setVendor] = useState("all");
  const [dedupRelease, setDedupRelease] = useState(true);
  const [flagshipOnly, setFlagshipOnly] = useState(false);
  const [paretoOnly, setParetoOnly] = useState(false);
  const [paretoMode, setParetoMode] = useState("priceBlended");
  const [paretoScale, setParetoScale] = useState("log");
  const [vendorRibbonExpanded, setVendorRibbonExpanded] = useState(false);
  const [visibleCount, setVisibleCount] = useState(PAGE_STEP);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  // Overlays & compare state
  const [compareIds, setCompareIds] = useState([]);
  const [drawerModelId, setDrawerModelId] = useState(null);
  const [compareOpen, setCompareOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [sourcesOpen, setSourcesOpen] = useState(false);

  // Dynamic Island Toast state
  const [toast, setToast] = useState(null);
  const toastTimerRef = useRef(null);
  const toastSeqRef = useRef(0);
  const topbarRef = useRef(null);
  const searchInputRef = useRef(null);

  const showToast = useCallback((message, type = "info") => {
    const topbar = topbarRef.current;
    if (topbar) {
      const h = Math.ceil(topbar.getBoundingClientRect().height);
      if (h > 0) document.documentElement.style.setProperty("--topbar-h", `${h}px`);
    }
    toastSeqRef.current += 1;
    setToast({ message: String(message ?? ""), type, seq: toastSeqRef.current });
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    const dur = type === "error" ? 2800 : 1650;
    toastTimerRef.current = setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, dur);
  }, []);

  const dismissToast = useCallback(() => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setToast(null);
  }, []);

  // Apply theme to DOM + Android bridge
  useEffect(() => {
    const isDark = resolvedTheme === "dark";
    document.documentElement.setAttribute("data-theme", resolvedTheme);
    document.documentElement.setAttribute("data-theme-mode", themeMode);
    const meta = document.querySelector('meta[name="color-scheme"]');
    if (meta) meta.setAttribute("content", themeMode === "auto" ? "light dark" : resolvedTheme);
    const tc = document.querySelector('meta[name="theme-color"]');
    if (tc) tc.setAttribute("content", isDark ? "#15181e" : "#ffffff");
    try {
      if (window.AndroidBridge) {
        if (typeof window.AndroidBridge.setTheme === "function") {
          window.AndroidBridge.setTheme(isDark);
        } else if (typeof window.AndroidBridge.onThemeChanged === "function") {
          window.AndroidBridge.onThemeChanged(isDark);
        }
      }
    } catch {}
  }, [themeMode, resolvedTheme]);

  // Listen to browser + Android live OS theme changes
  useEffect(() => {
    const mq = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;
    const onChange = (e) => setSystemDark(Boolean(e.matches));
    if (mq) {
      if (typeof mq.addEventListener === "function") mq.addEventListener("change", onChange);
      else if (typeof mq.addListener === "function") mq.addListener(onChange);
    }
    window.__onSystemThemeChange = (isDark) => setSystemDark(Boolean(isDark));
    return () => {
      if (mq) {
        if (typeof mq.removeEventListener === "function") mq.removeEventListener("change", onChange);
        else if (typeof mq.removeListener === "function") mq.removeListener(onChange);
      }
    };
  }, []);

  const cycleTheme = () => {
    const next = THEME_MODES[(THEME_MODES.indexOf(themeMode) + 1) % THEME_MODES.length];
    setThemeMode(next);
    safeStorageSet(THEME_STORAGE_KEY, next);
    safeStorageSet("modelrank_theme", next);
    showToast(THEME_LABELS[next], "info");
  };

  // Sync valid track & sortKey whenever payload updates
  const applyPayload = useCallback((json) => {
    setData(json);
    setLoadFailed(false);
    const hashTrack = location.hash.replace(/^#/, "");
    const order = (json.meta?.trackOrder || Object.keys(json.tracks)).filter((id) => json.tracks[id]);

    setTrackId((prev) => {
      let next = prev;
      if (hashTrack && json.tracks[hashTrack]) next = hashTrack;
      else if (!json.tracks[prev]) next = order[0] || Object.keys(json.tracks)[0];
      const nextTrack = json.tracks[next];
      if (nextTrack?.columns?.length) {
        setSortKey((prevKey) => {
          if (nextTrack.columns.some((c) => c.key === prevKey)) return prevKey;
          const p = nextTrack.columns[0];
          setSortDir(p.lowerIsBetter ? "asc" : "desc");
          return p.key;
        });
      }
      return next;
    });
  }, []);

  // SWR Revalidate Engine
  const revalidateSwr = useCallback(
    async ({ force = false, silent = true } = {}) => {
      if (revalidatingRef.current) return;
      if (!force && Date.now() - lastRevalidatedAtRef.current < SWR_DEDUP_MS && dataRef.current) return;

      revalidatingRef.current = true;
      setRevalidating(true);

      try {
        const prevHash = dataRef.current?.meta?.contentHash || "";
        const prevTime = Date.parse(dataRef.current?.meta?.generatedAt || 0) || 0;
        const { json, source } = await fetchFromBestEndpoint(force);
        lastRevalidatedAtRef.current = Date.now();
        setSwrSource(source);

        const nextHash = json.meta?.contentHash || json.meta?.generatedAt || "";
        const nextTime = Date.parse(json.meta?.generatedAt || 0) || 0;
        const isNotOlder = nextTime >= prevTime;
        const hasNewer = !dataRef.current || (isNotOlder && (nextHash !== prevHash || nextTime > prevTime));

        if (hasNewer) {
          writeSwrCache(json);
          applyPayload(json);
          if (prevHash && nextHash !== prevHash) {
            showToast("已同步最新榜单", "success");
          } else if (force) {
            showToast("已刷新", "success");
          }
        } else if (force) {
          showToast("已是最新", "success");
        }
      } catch (err) {
        if (!dataRef.current) setLoadFailed(true);
        if (!silent || !dataRef.current) {
          showToast(`刷新失败：${err.message}`, "error");
        }
      } finally {
        revalidatingRef.current = false;
        setRevalidating(false);
      }
    },
    [applyPayload, showToast]
  );

  // Initial boot + focus/online SWR + relative time clock + Service Worker
  useEffect(() => {
    if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) {
      navigator.serviceWorker.register("./sw.js").catch(() => {});
    }
    if (dataRef.current) {
      applyPayload(dataRef.current);
    }
    revalidateSwr({ force: false, silent: Boolean(dataRef.current) });

    const onVis = () => {
      if (document.visibilityState === "visible") revalidateSwr({ force: false, silent: true });
    };
    const onOnline = () => revalidateSwr({ force: false, silent: true });
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("online", onOnline);
    const clock = setInterval(() => setTickClock((c) => c + 1), 60_000);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("online", onOnline);
      clearInterval(clock);
    };
  }, [applyPayload, revalidateSwr]);

  // Derived active track & nav group
  const activeTrack = useMemo(() => {
    if (!data?.tracks) return null;
    return data.tracks[trackId] || Object.values(data.tracks)[0] || null;
  }, [data, trackId]);

  const navGroup = useMemo(
    () => (activeTrack ? getNavGroupForTrack(activeTrack.id, data) : "index"),
    [activeTrack, data]
  );

  const [trackDirection, setTrackDirection] = useState(1);
  const [mountedGroups, setMountedGroups] = useState({ index: true, pareto: false, arena: false });
  const [sceneTransition, setSceneTransition] = useState({
    dir: 1,
    exiting: null,
    exitOffset: 0,
  });
  const scrollPositionsRef = useRef({ index: 0, pareto: 0, arena: 0 });
  const sceneTimerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (sceneTimerRef.current !== null) window.clearTimeout(sceneTimerRef.current);
    };
  }, []);

  // Ensure whichever primary group is active on initial load (e.g. URL #aa_pareto) is mounted
  useEffect(() => {
    setMountedGroups((prev) => (prev[navGroup] ? prev : { ...prev, [navGroup]: true }));
  }, [navGroup]);

  const [isMobileViewport, setIsMobileViewport] = useState(() =>
    typeof window !== "undefined" && window.matchMedia
      ? window.matchMedia("(max-width: 640px)").matches
      : false
  );

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return undefined;
    const mq = window.matchMedia("(max-width: 640px)");
    const onChange = (e) => setIsMobileViewport(e.matches);
    setIsMobileViewport(mq.matches);
    if (mq.addEventListener) mq.addEventListener("change", onChange);
    else mq.addListener(onChange);
    return () => {
      if (mq.removeEventListener) mq.removeEventListener("change", onChange);
      else mq.removeListener(onChange);
    };
  }, []);

  const switchTrack = useCallback(
    (nextId) => {
      if (!data?.tracks?.[nextId]) return;
      const t = data.tracks[nextId];
      const prevGrp = activeTrack ? getNavGroupForTrack(activeTrack.id, data) : navGroup;
      const nextGrp = getNavGroupForTrack(nextId, data);

      if (prevGrp !== nextGrp) {
        const order = ["index", "pareto", "arena"];
        const dir = order.indexOf(nextGrp) >= order.indexOf(prevGrp) ? 1 : -1;
        setMountedGroups((prev) => (prev[nextGrp] ? prev : { ...prev, [nextGrp]: true }));
        const prevScroll = typeof window !== "undefined" ? window.scrollY : 0;
        scrollPositionsRef.current[prevGrp] = prevScroll;
        const nextScroll = scrollPositionsRef.current[nextGrp] ?? 0;

        setSceneTransition({
          dir,
          exiting: prevGrp,
          exitOffset: prevScroll - nextScroll,
        });
        // Primary tab scene handles the GPU cross-slide; keep inner table still so motion never doubles
        setTrackDirection(0);

        if (typeof window !== "undefined") {
          window.scrollTo(0, nextScroll);
          if (sceneTimerRef.current !== null) window.clearTimeout(sceneTimerRef.current);
          sceneTimerRef.current = window.setTimeout(() => {
            setSceneTransition((prev) => ({ ...prev, exiting: null, exitOffset: 0 }));
            sceneTimerRef.current = null;
          }, 440);
        }
      } else {
        const ids = getNavGroupTracks(nextGrp, data);
        const prevIdx = activeTrack ? ids.indexOf(activeTrack.id) : -1;
        const nextIdx = ids.indexOf(nextId);
        if (prevIdx >= 0 && nextIdx >= 0 && prevIdx !== nextIdx) {
          setTrackDirection(nextIdx > prevIdx ? 1 : -1);
        }
      }

      setTrackId(nextId);
      setLastTrackByGroup((prev) => ({ ...prev, [nextGrp]: nextId }));
      const primary = t.columns[0];
      setSortKey(primary.key);
      setSortDir(primary.lowerIsBetter ? "asc" : "desc");
      setVisibleCount(PAGE_STEP);
      setCompareIds([]);
      setDrawerModelId(null);
      history.replaceState(null, "", `#${nextId}`);
    },
    [data, activeTrack, navGroup]
  );

  const getTabPaneClass = (grp) => {
    if (grp === navGroup) {
      if (sceneTransition.exiting !== null) {
        return `tab-pane is-active is-entering ${sceneTransition.dir > 0 ? "is-entering-from-right" : "is-entering-from-left"}`;
      }
      return "tab-pane is-active";
    }
    if (grp === sceneTransition.exiting) {
      return `tab-pane is-exiting ${sceneTransition.dir > 0 ? "is-exiting-to-left" : "is-exiting-to-right"}`;
    }
    return "tab-pane is-hidden";
  };

  const switchNavGroup = useCallback(
    (group) => {
      if (!data) return;
      const ids = getNavGroupTracks(group, data);
      if (!ids.length) return;
      const preferred = lastTrackByGroup[group];
      const target = ids.includes(preferred) ? preferred : ids[0];
      if (target) switchTrack(target);
    },
    [data, lastTrackByGroup, switchTrack]
  );

  // Hash navigation listener
  useEffect(() => {
    const onHash = () => {
      const h = location.hash.replace(/^#/, "");
      if (h && dataRef.current?.tracks?.[h] && h !== trackId) {
        switchTrack(h);
      }
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, [trackId, switchTrack]);

  // Vendors list for current track + license + dedup
  const sortedVendors = useMemo(() => {
    if (!activeTrack) return [];
    const eligible = activeTrack.models.filter((m) => {
      if (license === "open" && !m.isOpen) return false;
      if (license === "closed" && m.isOpen) return false;
      return true;
    });
    const seenPerVendor = new Map();
    const bestRankPerVendor = new Map();
    for (const m of eligible) {
      const k = activeTrack.supportsReleaseDedup && dedupRelease ? m.releaseSlug || m.name : m.id;
      if (!seenPerVendor.has(m.vendor)) seenPerVendor.set(m.vendor, new Set());
      seenPerVendor.get(m.vendor).add(k);
      if (!bestRankPerVendor.has(m.vendor) || m.rank < bestRankPerVendor.get(m.vendor)) {
        bestRankPerVendor.set(m.vendor, m.rank);
      }
    }
    return [...seenPerVendor.entries()]
      .map(([vid, set]) => [vid, set.size])
      .sort((a, b) => (bestRankPerVendor.get(a[0]) ?? 9999) - (bestRankPerVendor.get(b[0]) ?? 9999));
  }, [activeTrack, license, dedupRelease]);

  // Reset vendor if filtered out
  useEffect(() => {
    if (vendor !== "all" && !sortedVendors.some(([vid]) => vid === vendor)) {
      setVendor("all");
    }
  }, [vendor, sortedVendors]);

  const activeParetoModeKey = activeTrack?.isParetoTrack ? paretoMode : "priceBlended";

  const compareModels = useMemo(() => {
    if (!activeTrack) return [];
    return compareIds.map((id) => activeTrack.models.find((m) => m.id === id)).filter(Boolean);
  }, [activeTrack, compareIds]);

  const drawerModel = useMemo(() => {
    if (!activeTrack || !drawerModelId) return null;
    return activeTrack.models.find((m) => m.id === drawerModelId) || null;
  }, [activeTrack, drawerModelId]);

  const toggleCompare = useCallback(
    (modelId) => {
      setCompareIds((prev) => {
        if (prev.includes(modelId)) {
          return prev.filter((id) => id !== modelId);
        }
        if (prev.length >= 4) {
          showToast("最多对比 4 款", "error");
          return prev;
        }
        return [...prev, modelId];
      });
    },
    [showToast]
  );

  const handleSort = useCallback(
    (key) => {
      if (!activeTrack) return;
      const col = activeTrack.columns.find((c) => c.key === key);
      if (sortKey === key) {
        setSortDir((d) => (d === "desc" ? "asc" : "desc"));
      } else {
        setSortKey(key);
        setSortDir(col?.lowerIsBetter ? "asc" : "desc");
      }
    },
    [activeTrack, sortKey]
  );

  // Zero-displacement Background Scroll Lock whenever any modal or drawer is open:
  // Never sets `body { position: fixed; top: -scrollY }` so sticky topbar & its Motion
  // layoutId nav pill stay pinned at viewport y=0 and NEVER fly down when closing overlays!
  const hasOverlay = Boolean(drawerModel || compareOpen || exportOpen || sourcesOpen);

  useEffect(() => {
    if (!hasOverlay) return undefined;

    const scrollbarGap = Math.max(0, window.innerWidth - document.documentElement.clientWidth);
    document.documentElement.classList.add("is-scroll-locked");
    document.body.classList.add("is-scroll-locked");
    if (scrollbarGap > 0) document.body.style.paddingRight = `${scrollbarGap}px`;

    const ALLOW_SCROLL_SELECTOR =
      ".drawer-body, .modal-body, .export-preview-stage, .compare-table-scroll";

    const findScrollableHost = (target) => {
      if (!(target instanceof Element)) return null;
      let node = target.closest(ALLOW_SCROLL_SELECTOR);
      while (node) {
        if (node.scrollHeight > node.clientHeight + 1 || node.scrollWidth > node.clientWidth + 1) {
          return node;
        }
        node = node.parentElement ? node.parentElement.closest(ALLOW_SCROLL_SELECTOR) : null;
      }
      return null;
    };

    let lastTouchY = 0;
    const onTouchStart = (e) => {
      if (e.touches && e.touches.length) lastTouchY = e.touches[0].clientY;
    };
    const onTouchMove = (e) => {
      if (!e.touches || !e.touches.length) return;
      const scroller = findScrollableHost(e.target);
      if (!scroller) {
        e.preventDefault();
        return;
      }
      const curY = e.touches[0].clientY;
      const dy = curY - lastTouchY;
      lastTouchY = curY;
      const atTop = scroller.scrollTop <= 0;
      const atBottom = scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 1;
      // Block vertical rubber-band bleed to background while still allowing horizontal table scroll
      if (scroller.scrollHeight > scroller.clientHeight + 1) {
        if ((atTop && dy > 0) || (atBottom && dy < 0)) {
          e.preventDefault();
        }
      }
    };
    const onWheel = (e) => {
      if (!findScrollableHost(e.target)) {
        e.preventDefault();
      }
    };

    document.addEventListener("touchstart", onTouchStart, { passive: true });
    document.addEventListener("touchmove", onTouchMove, { passive: false });
    document.addEventListener("wheel", onWheel, { passive: false });

    return () => {
      document.removeEventListener("touchstart", onTouchStart);
      document.removeEventListener("touchmove", onTouchMove);
      document.removeEventListener("wheel", onWheel);
      document.documentElement.classList.remove("is-scroll-locked");
      document.body.classList.remove("is-scroll-locked");
      document.body.style.paddingRight = "";
    };
  }, [hasOverlay]);

  // Escape key + Android hardware Back hook
  useEffect(() => {
    window.ModelRankHandleBack = () => {
      if (exportOpen) {
        setExportOpen(false);
        return true;
      }
      if (compareOpen) {
        setCompareOpen(false);
        return true;
      }
      if (sourcesOpen) {
        setSourcesOpen(false);
        return true;
      }
      if (drawerModelId) {
        setDrawerModelId(null);
        return true;
      }
      if (mobileFiltersOpen) {
        setMobileFiltersOpen(false);
        return true;
      }
      return false;
    };

    const onKeyDown = (e) => {
      if (e.key === "Escape") {
        setExportOpen(false);
        setCompareOpen(false);
        setSourcesOpen(false);
        setDrawerModelId(null);
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [exportOpen, compareOpen, sourcesOpen, drawerModelId, mobileFiltersOpen]);

  // High-DPI Desktop Canvas Exporter Bridge
  const getExporterHelpers = useCallback(
    () => ({
      getVendor: (vid) => getVendor(dataRef.current, vid),
      formatColValue,
      formatContext,
      formatNumber,
      computeAbsoluteBarPercent,
      niceLogTicks,
      niceLinearTicks,
      formatAxisTick,
    }),
    []
  );

  const buildCompareCanvas = useCallback(
    async (themeChoice = "current") => {
      const exporter = window.ModelRankExporter;
      if (!exporter) throw new Error("导出模块未就绪");
      if (!activeTrack || compareModels.length < 2) throw new Error("请至少选 2 款模型");

      const stats = computeColumnStats(activeTrack);
      const dedupOn = Boolean(activeTrack.supportsReleaseDedup && dedupRelease);
      const trackRankMap = computeTrackRankMap(activeTrack, dedupOn);
      const cols = activeTrack.columns;
      const radarCols = cols.filter((c) => !c.lowerIsBetter && c.format !== "speed");
      const effectiveRadarCols = radarCols.length >= 3 ? radarCols.slice(0, 7) : cols.slice(0, 7);
      const srcMeta = data.meta.sources.find((s) => s.id === activeTrack.source);
      const isDark = themeChoice === "dark" ? true : themeChoice === "light" ? false : resolvedTheme === "dark";

      const canvas = await exporter.renderCompareCanvas({
        track: activeTrack,
        models: compareModels,
        radarCols: effectiveRadarCols,
        stats,
        displayRankMap: trackRankMap,
        isDark,
        headerInfo: {
          title: `AI模型多维对比 · ${activeTrack.shortName}`,
          sourceName: srcMeta?.name || activeTrack.source,
          syncedAt: formatDateTimeLocal(data.meta.generatedAt),
          tags: [{ text: `${compareModels.length} Models`, accent: true }],
        },
        helpers: getExporterHelpers(),
      });

      return {
        canvas,
        filename: `ModelRank_Compare_${sanitizeFilenamePart(activeTrack.shortName)}_${formatFileStamp(data.meta.generatedAt)}.png`,
      };
    },
    [activeTrack, compareModels, dedupRelease, data, resolvedTheme, getExporterHelpers]
  );

  const buildExportCanvas = useCallback(
    async (opts) => {
      const exporter = window.ModelRankExporter;
      if (!exporter) throw new Error("导出模块未就绪");
      if (opts.type === "compare") return buildCompareCanvas(opts.theme);

      const isDark = opts.theme === "dark" ? true : opts.theme === "light" ? false : resolvedTheme === "dark";
      const useCurrent = opts.scope === "current";
      const chosenTrack = data.tracks[opts.trackId];
      const track =
        opts.type === "pareto" || opts.type === "combined"
          ? chosenTrack && supportsPareto(chosenTrack)
            ? chosenTrack
            : data.tracks.aa_pareto || data.tracks.aa_intelligence || activeTrack
          : chosenTrack || activeTrack;

      const isSameTrack = track.id === activeTrack?.id;
      const applyLive = useCurrent && isSameTrack;
      const primary = track.columns[0];
      const effSortKey = applyLive ? sortKey : primary.key;
      const effSortDir = applyLive ? sortDir : primary.lowerIsBetter ? "asc" : "desc";
      const effDedup = track.supportsReleaseDedup && (useCurrent ? dedupRelease : true);

      const baseList = filterAndSortModels(track, data, {
        search: applyLive ? search : "",
        license: useCurrent ? license : "all",
        vendor: useCurrent ? vendor : "all",
        sortKey: effSortKey,
        sortDir: effSortDir,
        dedupRelease: effDedup,
        flagshipOnly: useCurrent ? flagshipOnly : false,
      });

      const effParetoMode = opts.paretoMode || activeParetoModeKey;
      const pObj = supportsPareto(track) ? computeParetoFrontier(baseList, effParetoMode) : null;
      const applyParetoOnly = useCurrent && paretoOnly && pObj && isSameTrack;
      const fullList = applyParetoOnly ? baseList.filter((m) => pObj.frontierSet.has(m.id)) : baseList;
      const sliced = fullList.slice(0, opts.limit);
      const gStats = computeColumnStats(track, getGlobalTierBaseline(track, effDedup));
      const hasVotes = track.models.some((m) => m.votes != null);
      const srcMeta = data.meta.sources.find((s) => s.id === track.source);

      const activeCol = track.columns.find((c) => c.key === effSortKey) || primary;
      const tags = [
        { text: `${effSortKey === "votes" ? "Votes" : activeCol.label} ${effSortDir === "desc" ? "↓" : "↑"}`, accent: true },
      ];
      if (opts.type === "pareto" || opts.type === "combined") {
        const cfg = PARETO_MODES[effParetoMode] || PARETO_MODES.priceBlended;
        tags.push({ text: `${cfg.shortLabel} (${opts.paretoScale === "log" ? "Log" : "Linear"})` });
      }
      if (opts.type !== "pareto") {
        tags.push({ text: `Top ${Math.min(opts.limit, fullList.length)} / ${fullList.length}` });
      }
      if (effDedup) tags.push({ text: "去重" });
      if (useCurrent) {
        if (license === "open") tags.push({ text: "Open" });
        else if (license === "closed") tags.push({ text: "Proprietary" });
        if (vendor !== "all") tags.push({ text: getVendor(data, vendor).name });
        if (flagshipOnly) tags.push({ text: "各厂最强" });
        if (applyParetoOnly) tags.push({ text: "Pareto" });
        if (search.trim() && isSameTrack) tags.push({ text: search.trim() });
      }

      const titleMap = {
        table: `AI模型排行榜 · ${track.name}`,
        pareto: "AI模型排行榜 · Pareto Frontier",
        combined: "AI模型排行榜 · Pareto Frontier",
      };

      const canvas = await exporter.renderReportCanvas({
        mode: opts.type,
        track,
        models: sliced,
        globalStats: gStats,
        pareto: pObj,
        paretoScale: opts.paretoScale,
        paretoOnly: applyParetoOnly,
        sortKey: effSortKey,
        sortDir: effSortDir,
        hasVotes,
        isDark,
        headerInfo: {
          title: titleMap[opts.type] || `AI模型排行榜 · ${track.name}`,
          sourceName: srcMeta?.name || track.source,
          syncedAt: formatDateTimeLocal(data.meta.generatedAt),
          tags,
        },
        helpers: getExporterHelpers(),
      });

      const suffix =
        opts.type === "pareto"
          ? `Pareto_${sanitizeFilenamePart((PARETO_MODES[effParetoMode] || PARETO_MODES.priceBlended).shortLabel)}`
          : opts.type === "combined"
            ? `Pareto_Top${sliced.length}`
            : `${sanitizeFilenamePart(track.shortName)}_Top${sliced.length}`;

      return {
        canvas,
        filename: `ModelRank_${suffix}_${formatFileStamp(data.meta.generatedAt)}.png`,
      };
    },
    [
      buildCompareCanvas,
      resolvedTheme,
      data,
      activeTrack,
      sortKey,
      sortDir,
      dedupRelease,
      search,
      license,
      vendor,
      flagshipOnly,
      activeParetoModeKey,
      paretoOnly,
      getExporterHelpers,
    ]
  );

  const handleDirectCompareExport = async () => {
    try {
      const { canvas, filename } = await buildCompareCanvas("current");
      await window.ModelRankExporter.downloadCanvas(canvas, filename);
      showToast("已导出对比图", "success");
    } catch (err) {
      showToast(`导出失败：${err.message}`, "error");
    }
  };

  const syncLabel = revalidating
    ? "同步中"
    : data?.meta?.generatedAt
      ? formatShortRelativeTime(data.meta.generatedAt)
      : "同步中";
  void tickClock;

  return (
    <>
      <DynamicIslandToast toast={toast} onDismiss={dismissToast} />

      <div className="app-shell">
        {/* Sticky Apple Liquid Glass Topbar */}
        <div className="topbar-sticky" ref={topbarRef}>
          <LiquidGlassSurface as="header" variant="topbar" className="topbar">
            <div className="topbar-inner">
              <div className="brand">
                <img className="brand-logo" src="assets/site-icon.png" alt="" width="24" height="24" />
                <h1 className="brand-name">AI模型排行榜</h1>
              </div>

              <SlidingSegmented
                id="primary-nav"
                layoutId="primary-nav-pill"
                variant="nav"
                role="tablist"
                ariaLabel="主导航"
                items={PRIMARY_NAV_ITEMS}
                value={navGroup}
                onChange={switchNavGroup}
              />

              <div className="topbar-actions">
                <motion.button
                  id="btn-sources"
                  className="status-pill"
                  type="button"
                  title="数据源与同步状态"
                  aria-label="数据源与同步状态"
                  whileTap={TAPS.chip}
                  onClick={() => data && setSourcesOpen(true)}
                >
                  <span
                    id="sync-dot"
                    className={`status-dot ${revalidating ? "is-syncing" : "is-online"}`}
                    aria-hidden="true"
                  />
                  <span id="sync-status-label" className="status-label">
                    {syncLabel}
                  </span>
                </motion.button>

                <motion.button
                  id="btn-export"
                  className="icon-btn"
                  type="button"
                  title="导出图片"
                  aria-label="导出图片"
                  whileTap={TAPS.icon}
                  onClick={() => data && setExportOpen(true)}
                >
                  <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                    <polyline points="7 10 12 15 17 10" />
                    <line x1="12" y1="15" x2="12" y2="3" />
                  </svg>
                </motion.button>

                <motion.button
                  id="btn-refresh"
                  className={`icon-btn${revalidating ? " is-spinning" : ""}`}
                  type="button"
                  title="刷新"
                  aria-label="刷新"
                  disabled={revalidating}
                  whileTap={TAPS.icon}
                  onClick={() => revalidateSwr({ force: true, silent: false })}
                >
                  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
                    <path d="M3 3v5h5" />
                    <path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16" />
                    <path d="M16 16h5v5" />
                  </svg>
                </motion.button>

                <motion.button
                  id="theme-toggle-btn"
                  className="icon-btn"
                  type="button"
                  title={THEME_LABELS[themeMode]}
                  aria-label={THEME_LABELS[themeMode]}
                  whileTap={TAPS.icon}
                  onClick={cycleTheme}
                >
                  <AnimatePresence mode="wait" initial={false}>
                    {themeMode === "light" ? (
                      <motion.svg
                        key="sun"
                        viewBox="0 0 24 24"
                        width="17"
                        height="17"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.9"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        initial={{ opacity: 0, scale: 0.65, rotate: -40 }}
                        animate={{ opacity: 1, scale: 1, rotate: 0 }}
                        exit={{ opacity: 0, scale: 0.65, rotate: 40 }}
                        transition={SPRINGS.pop}
                      >
                        <circle cx="12" cy="12" r="4" />
                        <path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32l1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41m11.32-11.32l1.41-1.41" />
                      </motion.svg>
                    ) : themeMode === "dark" ? (
                      <motion.svg
                        key="moon"
                        viewBox="0 0 24 24"
                        width="17"
                        height="17"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.9"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        initial={{ opacity: 0, scale: 0.65, rotate: -40 }}
                        animate={{ opacity: 1, scale: 1, rotate: 0 }}
                        exit={{ opacity: 0, scale: 0.65, rotate: 40 }}
                        transition={SPRINGS.pop}
                      >
                        <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
                      </motion.svg>
                    ) : (
                      <motion.svg
                        key="auto"
                        viewBox="0 0 24 24"
                        width="17"
                        height="17"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.9"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        initial={{ opacity: 0, scale: 0.65, rotate: -40 }}
                        animate={{ opacity: 1, scale: 1, rotate: 0 }}
                        exit={{ opacity: 0, scale: 0.65, rotate: 40 }}
                        transition={SPRINGS.pop}
                      >
                        <circle cx="12" cy="12" r="9" />
                        <path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor" stroke="none" />
                      </motion.svg>
                    )}
                  </AnimatePresence>
                </motion.button>
              </div>
            </div>
          </LiquidGlassSurface>
        </div>

        {/* Main Workspace — HHU-Pocket Keep-Alive GPU Cross-Slide Tab Scenes */}
        <main className="main-content">
          {!data || !activeTrack ? (
            <section className="surface-card table-card">
              <div className="empty-state">
                {loadFailed ? "加载失败，请点击右上角刷新" : "加载中…"}
              </div>
            </section>
          ) : (
            PRIMARY_NAV_ITEMS.map(({ value: grp }) => {
              if (!mountedGroups[grp]) return null;
              const isPaneActive = navGroup === grp;
              const groupTrackIds = getNavGroupTracks(grp, data);
              const paneTrackId = isPaneActive
                ? activeTrack.id
                : groupTrackIds.includes(lastTrackByGroup[grp])
                  ? lastTrackByGroup[grp]
                  : groupTrackIds[0];
              if (!paneTrackId) return null;

              const exitStyle =
                grp === sceneTransition.exiting && sceneTransition.exitOffset !== 0
                  ? { "--exit-scroll-offset": `${sceneTransition.exitOffset}px` }
                  : undefined;

              return (
                <div
                  key={grp}
                  className={getTabPaneClass(grp)}
                  style={exitStyle}
                  aria-hidden={!isPaneActive}
                >
                  <TabScenePane
                    paneGroup={grp}
                    isActive={isPaneActive}
                    data={data}
                    trackId={paneTrackId}
                    trackDirection={isPaneActive ? trackDirection : 0}
                    isMobileViewport={isMobileViewport}
                    search={search}
                    license={license}
                    vendor={vendor}
                    sortKey={sortKey}
                    sortDir={sortDir}
                    dedupRelease={dedupRelease}
                    flagshipOnly={flagshipOnly}
                    paretoOnly={paretoOnly}
                    paretoMode={paretoMode}
                    paretoScale={paretoScale}
                    visibleCount={visibleCount}
                    mobileFiltersOpen={mobileFiltersOpen}
                    vendorRibbonExpanded={vendorRibbonExpanded}
                    compareIds={compareIds}
                    searchInputRef={searchInputRef}
                    onSwitchTrack={switchTrack}
                    onSearchChange={(val) => {
                      setSearch(val);
                      setVisibleCount(PAGE_STEP);
                    }}
                    onClearSearch={() => {
                      setSearch("");
                      searchInputRef.current?.focus();
                    }}
                    onToggleMobileFilters={() => setMobileFiltersOpen((v) => !v)}
                    onLicenseChange={(val) => {
                      setLicense(val);
                      setVisibleCount(PAGE_STEP);
                    }}
                    onVendorChange={(val) => {
                      setVendor(val);
                      setVisibleCount(PAGE_STEP);
                    }}
                    onToggleParetoOnly={(v) => {
                      setParetoOnly(v);
                      setVisibleCount(PAGE_STEP);
                    }}
                    onToggleDedup={(v) => {
                      setDedupRelease(v);
                      setVisibleCount(PAGE_STEP);
                    }}
                    onToggleFlagship={(v) => {
                      setFlagshipOnly(v);
                      setVisibleCount(PAGE_STEP);
                    }}
                    onToggleVendorRibbon={() => setVendorRibbonExpanded((e) => !e)}
                    onParetoModeChange={(nextMode) => {
                      setParetoMode(nextMode);
                      setParetoScale(PARETO_MODES[nextMode].defaultScale);
                    }}
                    onParetoScaleChange={setParetoScale}
                    onSort={handleSort}
                    onToggleCompare={toggleCompare}
                    onOpenDrawer={setDrawerModelId}
                    onLoadMore={() => setVisibleCount((c) => c + PAGE_STEP)}
                    onLoadAll={(total) => setVisibleCount(total)}
                  />
                </div>
              );
            })
          )}
        </main>

        {/* Minimal 1-Line Footer */}
        <footer className="site-footer">
          <a href="https://artificialanalysis.ai/leaderboards/models" target="_blank" rel="noopener noreferrer">
            Artificial Analysis
          </a>
          <span className="footer-sep">·</span>
          <a href="https://huggingface.co/datasets/lmarena-ai/leaderboard-dataset" target="_blank" rel="noopener noreferrer">
            LMArena
          </a>
          <span className="footer-sep">·</span>
          <a href="https://github.com/Slzx1/ai-llm-leaderboard" target="_blank" rel="noopener noreferrer">
            GitHub
          </a>
        </footer>
      </div>

      {/* Overlays */}
      <ModelDetailDrawer
        data={data}
        track={activeTrack}
        model={drawerModel}
        dedupRelease={dedupRelease}
        compareIds={compareIds}
        onClose={() => setDrawerModelId(null)}
        onSelectSibling={setDrawerModelId}
        onJumpTrack={switchTrack}
        onToggleCompare={toggleCompare}
      />

      <CompareDock
        data={data}
        models={compareModels}
        onRemove={toggleCompare}
        onClear={() => setCompareIds([])}
        onOpenCompare={() => setCompareOpen(true)}
      />

      <CompareModal
        open={compareOpen}
        track={activeTrack}
        models={compareModels}
        dedupRelease={dedupRelease}
        resolvedTheme={resolvedTheme}
        onClose={() => setCompareOpen(false)}
        onExportCompare={handleDirectCompareExport}
      />

      <ExportModal
        open={exportOpen}
        data={data}
        activeTrack={activeTrack}
        compareCount={compareModels.length}
        defaultParetoMode={paretoMode}
        defaultParetoScale={paretoScale}
        resolvedTheme={resolvedTheme}
        buildCanvas={buildExportCanvas}
        onClose={() => setExportOpen(false)}
        onToast={showToast}
      />

      <SourcesModal
        open={sourcesOpen}
        data={data}
        swrSource={swrSource}
        onClose={() => setSourcesOpen(false)}
      />
    </>
  );
}
