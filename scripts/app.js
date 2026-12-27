(() => {
  "use strict";

  const LOCAL_DATA_URL = "data/leaderboard.json";
  const REMOTE_CDN_URL = "https://raw.githubusercontent.com/Slzx1/ai-llm-leaderboard/main/data/leaderboard.json";
  const SWR_CACHE_KEY = "modelrank_swr_cache_v3";
  const SWR_EDGE_KEY = "modelrank_edge_api_url";
  const SWR_DEDUP_MS = 5 * 60 * 1000;
  const REPO_URL = "https://github.com/Slzx1/ai-llm-leaderboard";
  const COMPARE_COLORS = ["#1d4ed8", "#059669", "#d97706", "#dc2626"];
  const PAGE_STEP = 50;

  function getNavGroupForTrack(trackId, dataObj = state.data) {
    const t = dataObj?.tracks?.[trackId];
    if (t?.isParetoTrack || trackId === "aa_pareto") return "pareto";
    if (t?.source === "lmarena" || String(trackId).startsWith("lmarena_")) return "arena";
    return "index";
  }

  function getNavGroupTracks(group, dataObj = state.data) {
    if (!dataObj?.tracks) return [];
    const order = Array.isArray(dataObj.meta?.trackOrder) && dataObj.meta.trackOrder.length
      ? dataObj.meta.trackOrder
      : Object.keys(dataObj.tracks);
    const seen = new Set();
    const allIds = [];
    for (const id of [...order, ...Object.keys(dataObj.tracks)]) {
      if (!seen.has(id) && dataObj.tracks[id]) {
        seen.add(id);
        allIds.push(id);
      }
    }
    return allIds.filter((id) => getNavGroupForTrack(id, dataObj) === group);
  }

  function isValidPayload(json) {
    if (!json || typeof json !== "object" || !json.tracks || typeof json.tracks !== "object") return false;
    return Object.values(json.tracks).some(
      (t) => t && Array.isArray(t.columns) && t.columns.length > 0 && Array.isArray(t.models) && t.models.length > 0
    );
  }

  function shortCompareName(name) {
    let s = String(name || "").trim();
    // Strip trailing effort tier like (max), (xhigh), (high), (medium), (low), (Adaptive)
    s = s.replace(/\s*\((?:max|xhigh|high|medium|low|minimal|adaptive|non-reasoning|reasoning)\)\s*$/i, "").trim();
    // Shorten repeated leading family word only when followed by a distinguishing model name
    s = s.replace(/^(?:Claude|Gemini|DeepSeek|Kimi|Qwen|Mistral|Llama|Grok)\s+(?=[A-Za-z0-9])/i, (match, _off, full) => {
      const rest = full.slice(match.length);
      return rest.length >= 4 ? "" : match;
    });
    return s.length > 14 ? `${s.slice(0, 13)}…` : s;
  }

  let bodyScrollLocked = false;
  let lockedScrollY = 0;
  const modalCloseTimers = new WeakMap();

  function isModalOpen(modalEl) {
    return Boolean(modalEl && !modalEl.hidden && !modalEl.classList.contains("is-closing"));
  }

  function openModal(modalEl) {
    if (!modalEl) return;
    const prevTimer = modalCloseTimers.get(modalEl);
    if (prevTimer) {
      clearTimeout(prevTimer);
      modalCloseTimers.delete(modalEl);
    }
    modalEl.classList.remove("is-closing");
    modalEl.hidden = false;
    syncBodyScrollLock();
  }

  function closeModal(modalEl, onAfterClose = null) {
    if (!modalEl || modalEl.hidden) return;
    const prevTimer = modalCloseTimers.get(modalEl);
    if (prevTimer) clearTimeout(prevTimer);
    modalEl.classList.add("is-closing");
    syncBodyScrollLock();
    const timer = setTimeout(() => {
      modalCloseTimers.delete(modalEl);
      modalEl.hidden = true;
      modalEl.classList.remove("is-closing");
      syncBodyScrollLock();
      if (typeof onAfterClose === "function") onAfterClose();
    }, 145);
    modalCloseTimers.set(modalEl, timer);
  }

  function syncBodyScrollLock() {
    const hasOverlay = Boolean(
      (el.detailDrawer && el.detailDrawer.classList.contains("open")) ||
      isModalOpen(el.compareModal) ||
      isModalOpen(el.exportModal) ||
      isModalOpen(el.sourcesModal)
    );
    if (hasOverlay && !bodyScrollLocked) {
      lockedScrollY = window.scrollY || document.documentElement.scrollTop || 0;
      const scrollbarGap = Math.max(0, window.innerWidth - document.documentElement.clientWidth);
      document.documentElement.classList.add("is-scroll-locked");
      document.body.classList.add("is-scroll-locked");
      document.body.style.top = `-${lockedScrollY}px`;
      if (scrollbarGap > 0) {
        document.body.style.paddingRight = `${scrollbarGap}px`;
      }
      bodyScrollLocked = true;
    } else if (!hasOverlay && bodyScrollLocked) {
      document.documentElement.classList.remove("is-scroll-locked");
      document.body.classList.remove("is-scroll-locked");
      document.body.style.top = "";
      document.body.style.paddingRight = "";
      bodyScrollLocked = false;
      window.scrollTo(0, lockedScrollY);
    }
  }

  const state = {
    data: null,
    navGroup: "index",
    lastTrackByGroup: {
      index: "aa_intelligence",
      pareto: "aa_pareto",
      arena: "lmarena_agent",
    },
    trackId: "aa_intelligence",
    sortKey: "intelligenceIndex",
    sortDir: "desc",
    search: "",
    license: "all", // all | open | closed
    vendor: "all",
    dedupRelease: true,
    flagshipOnly: false,
    paretoOnly: false,
    paretoMode: "priceBlended",
    paretoScale: "log",
    vendorRibbonExpanded: false,
    visibleCount: PAGE_STEP,
    compareIds: [],
    activeDrawerModel: null,
    displayRankMap: null,
    activeRadarArgs: null,
    revalidating: false,
    lastRevalidatedAt: 0,
    swrSource: "",
    statusTimer: null,
  };

  const el = {
    primaryNav: document.getElementById("primary-nav"),
    subnavRow: document.getElementById("subnav-row"),
    subtrackSeg: document.getElementById("subtrack-seg"),
    subnavLeader: document.getElementById("subnav-leader"),
    subnavSource: document.getElementById("subnav-source"),
    toolbar: document.getElementById("toolbar"),
    searchInput: document.getElementById("search-input"),
    searchClear: document.getElementById("search-clear"),
    btnMobileFilter: document.getElementById("btn-mobile-filter"),
    mobileFilterBadge: document.getElementById("mobile-filter-badge"),
    licenseSeg: document.getElementById("license-seg"),
    vendorSelect: document.getElementById("vendor-select"),
    vendorRibbon: document.getElementById("vendor-ribbon"),
    paretoOnly: document.getElementById("pareto-only"),
    paretoOnlyWrap: document.getElementById("pareto-only-wrap"),
    paretoSection: document.getElementById("pareto-section"),
    dedupRelease: document.getElementById("dedup-release"),
    dedupReleaseWrap: document.getElementById("dedup-release-wrap"),
    flagshipOnly: document.getElementById("flagship-only"),
    flagshipWrap: document.getElementById("flagship-toggle-wrap"),
    tableHead: document.getElementById("table-head"),
    tableBody: document.getElementById("table-body"),
    tableFooter: document.getElementById("table-footer"),
    syncDot: document.getElementById("sync-dot"),
    syncStatusLabel: document.getElementById("sync-status-label"),
    btnSources: document.getElementById("btn-sources"),
    btnExport: document.getElementById("btn-export"),
    btnRefresh: document.getElementById("btn-refresh"),
    themeToggleBtn: document.getElementById("theme-toggle-btn"),
    drawerBackdrop: document.getElementById("drawer-backdrop"),
    detailDrawer: document.getElementById("detail-drawer"),
    drawerTitleGroup: document.getElementById("drawer-title-group"),
    drawerBody: document.getElementById("drawer-body"),
    drawerFooter: document.getElementById("drawer-footer"),
    drawerClose: document.getElementById("drawer-close"),
    compareDock: document.getElementById("compare-dock"),
    compareDockChips: document.getElementById("compare-dock-chips"),
    btnClearCompare: document.getElementById("btn-clear-compare"),
    btnOpenCompare: document.getElementById("btn-open-compare"),
    compareModal: document.getElementById("compare-modal"),
    compareModalClose: document.getElementById("compare-modal-close"),
    compareModalBody: document.getElementById("compare-modal-body"),
    btnExportCompare: document.getElementById("btn-export-compare"),
    exportModal: document.getElementById("export-modal"),
    exportModalClose: document.getElementById("export-modal-close"),
    exportTypeGrid: document.getElementById("export-type-grid"),
    exportCompareHint: document.getElementById("export-compare-hint"),
    exportTrackField: document.getElementById("export-track-field"),
    exportTrackSelect: document.getElementById("export-track-select"),
    exportTableOpts: document.getElementById("export-table-opts"),
    exportLimitSelect: document.getElementById("export-limit-select"),
    exportScopeSelect: document.getElementById("export-scope-select"),
    exportParetoOpts: document.getElementById("export-pareto-opts"),
    exportParetoMode: document.getElementById("export-pareto-mode"),
    exportParetoScale: document.getElementById("export-pareto-scale"),
    exportThemeSeg: document.getElementById("export-theme-seg"),
    btnExportDownload: document.getElementById("btn-export-download"),
    btnExportCopy: document.getElementById("btn-export-copy"),
    exportPreviewMeta: document.getElementById("export-preview-meta"),
    exportPreviewLoading: document.getElementById("export-preview-loading"),
    exportPreviewImg: document.getElementById("export-preview-img"),
    sourcesModal: document.getElementById("sources-modal"),
    sourcesModalClose: document.getElementById("sources-modal-close"),
    sourcesModalBody: document.getElementById("sources-modal-body"),
    toastContainer: document.getElementById("toast-container"),
  };

  /* ========================================================================
     Sliding Tab Indicator (bilibili-downloader signature motion)
     ======================================================================== */

  function syncTabIndicator(container, instant = false) {
    if (!container) return;
    const indicator = container.querySelector(".tab-indicator");
    const activeBtn = container.querySelector(".is-active:not([hidden])");
    if (!indicator || !activeBtn) return;
    const width = activeBtn.offsetWidth;
    if (!width) return;
    if (instant) {
      indicator.style.transition = "none";
    }
    indicator.style.width = `${width}px`;
    indicator.style.transform = `translateX(${activeBtn.offsetLeft}px)`;
    indicator.classList.add("is-ready");
    if (instant) {
      void indicator.offsetWidth;
      indicator.style.transition = "";
    }
  }

  function syncAllVisibleIndicators(instant = false) {
    syncTabIndicator(el.primaryNav, instant);
    if (el.subtrackSeg && !el.subtrackSeg.hidden) {
      syncTabIndicator(el.subtrackSeg, instant);
    }
    syncTabIndicator(el.licenseSeg, instant);
    if (el.paretoSection && !el.paretoSection.hidden) {
      syncTabIndicator(document.getElementById("pareto-mode-seg"), instant);
      syncTabIndicator(document.getElementById("pareto-scale-seg"), instant);
    }
    if (el.exportModal && !el.exportModal.hidden) {
      syncTabIndicator(el.exportThemeSeg, instant);
    }
  }

  /* ========================================================================
     Dynamic Island Frosted Toast (Single-Capsule Morph)
     ======================================================================== */

  let toastHideTimer = null;
  let toastRemoveTimer = null;

  function showToast(message, type = "info") {
    const container = el.toastContainer;
    if (!container) return;

    const topbar = document.querySelector(".topbar");
    if (topbar) {
      const h = Math.ceil(topbar.getBoundingClientRect().height);
      if (h > 0) document.documentElement.style.setProperty("--topbar-h", `${h}px`);
    }

    if (toastHideTimer) {
      clearTimeout(toastHideTimer);
      toastHideTimer = null;
    }
    if (toastRemoveTimer) {
      clearTimeout(toastRemoveTimer);
      toastRemoveTimer = null;
    }

    const dismiss = (node) => {
      if (!node || !node.isConnected) return;
      node.classList.remove("show", "is-morphing");
      toastRemoveTimer = setTimeout(() => {
        if (node.isConnected) node.remove();
        toastRemoveTimer = null;
      }, 250);
    };

    let toast = container.querySelector(".toast");
    if (toast) {
      const wasShowing = toast.classList.contains("show");
      toast.className = `toast toast-${type} show`;
      const textEl = toast.querySelector(".toast-text");
      if (textEl) textEl.textContent = String(message ?? "");
      else toast.innerHTML = `<span class="toast-dot"></span><span class="toast-text">${esc(message)}</span>`;
      if (wasShowing) {
        void toast.offsetWidth;
        toast.classList.add("is-morphing");
      }
    } else {
      toast = document.createElement("div");
      toast.className = `toast toast-${type}`;
      toast.innerHTML = `<span class="toast-dot"></span><span class="toast-text">${esc(message)}</span>`;
      toast.addEventListener("click", () => {
        if (toastHideTimer) {
          clearTimeout(toastHideTimer);
          toastHideTimer = null;
        }
        dismiss(toast);
      });
      container.appendChild(toast);
      requestAnimationFrame(() => {
        requestAnimationFrame(() => toast.classList.add("show"));
      });
    }

    const duration = type === "error" ? 2800 : 1500;
    toastHideTimer = setTimeout(() => {
      toastHideTimer = null;
      dismiss(toast);
    }, duration);
  }

  /* ========================================================================
     Utilities & Formatters
     ======================================================================== */

  function esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function formatNumber(n) {
    if (n == null || Number.isNaN(n)) return "—";
    return Number(n).toLocaleString("zh-CN");
  }

  function formatColValue(val, col) {
    if (val == null || Number.isNaN(val)) return "—";
    const num = Number(val);
    const fmt = col?.format || "index";
    switch (fmt) {
      case "pct":
        return `${num.toFixed(1)}%`;
      case "elo":
        return Math.round(num).toString();
      case "speed":
        return `${Math.round(num)}`;
      case "sec":
        return `${num.toFixed(2)}s`;
      case "usd":
        if (num === 0) return "$0";
        return num < 1 ? `$${num.toFixed(2)}` : `$${num.toFixed(num % 1 === 0 ? 0 : 2)}`;
      case "usdTask":
        if (num === 0) return "$0";
        return num < 0.01 ? `$${num.toFixed(4)}` : `$${num.toFixed(2)}`;
      case "index":
      default:
        return num.toFixed(1);
    }
  }

  function formatContext(ctx) {
    if (!ctx) return "—";
    if (ctx >= 1_000_000) {
      return `${(ctx / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
    }
    if (ctx >= 1_000) return `${Math.round(ctx / 1_000)}K`;
    return String(ctx);
  }

  function formatDateTimeLocal(iso) {
    if (!iso) return "—";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    const pad = (x) => String(x).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  function formatShortRelativeTime(iso) {
    if (!iso) return "—";
    const diffMin = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60000));
    if (diffMin < 1) return "刚刚";
    if (diffMin < 60) return `${diffMin}m`;
    const hrs = Math.floor(diffMin / 60);
    if (hrs < 24) return `${hrs}h`;
    return `${Math.floor(hrs / 24)}d`;
  }

  function getVendor(vendorId) {
    const v = state.data?.vendors?.[vendorId];
    if (v) return v;
    return {
      id: vendorId || "unknown",
      name: vendorId ? vendorId.toUpperCase() : "Unknown",
      nameZh: vendorId || "Unknown",
      icon: "",
      mono: false,
    };
  }

  function renderVendorIconHtml(vendorId, sizeClass = "") {
    const v = getVendor(vendorId);
    const cls = sizeClass ? `vendor-icon-box ${sizeClass}` : "vendor-icon-box";
    if (v.icon) {
      return `
        <span class="${cls}" title="${esc(v.name)}">
          <img
            class="vendor-icon-img"
            src="${esc(v.icon)}"
            alt="${esc(v.name)}"
            data-mono="${v.mono ? "true" : "false"}"
            loading="lazy"
            onerror="this.style.display='none';this.nextElementSibling.style.display='inline';"
          />
          <span class="vendor-fallback-text" style="display:none">${esc(v.name.slice(0, 2))}</span>
        </span>
      `;
    }
    return `
      <span class="${cls}" title="${esc(v.name)}">
        <span class="vendor-fallback-text">${esc(v.name.slice(0, 2))}</span>
      </span>
    `;
  }

  /* ========================================================================
     3-State Theme Engine (auto / light / dark + Android Live Bridge)
     ======================================================================== */

  const THEME_STORAGE_KEY = "modelrank_theme_mode";
  const THEME_MODES = ["auto", "light", "dark"];
  const THEME_LABELS = {
    auto: "主题：跟随系统",
    light: "主题：浅色",
    dark: "主题：深色",
  };
  const themeMediaQuery = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;
  let currentThemeMode = "auto";

  function safeStorageGet(key) {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  }

  function safeStorageSet(key, val) {
    try {
      localStorage.setItem(key, val);
    } catch {}
  }

  function getSystemDark() {
    try {
      if (window.AndroidBridge && typeof window.AndroidBridge.isSystemDark === "function") {
        return !!window.AndroidBridge.isSystemDark();
      }
    } catch {}
    return !!(themeMediaQuery && themeMediaQuery.matches);
  }

  function applyThemeMode(mode, persist = true, overrideSystemDark = null) {
    const normalized = THEME_MODES.includes(mode) ? mode : "auto";
    currentThemeMode = normalized;
    const sysDark = overrideSystemDark !== null ? !!overrideSystemDark : getSystemDark();
    const isDark = normalized === "dark" || (normalized === "auto" && sysDark);
    const resolved = isDark ? "dark" : "light";

    document.documentElement.setAttribute("data-theme", resolved);
    document.documentElement.setAttribute("data-theme-mode", normalized);

    const meta = document.querySelector('meta[name="color-scheme"]');
    if (meta) meta.setAttribute("content", normalized === "auto" ? "light dark" : resolved);
    const themeColor = document.querySelector('meta[name="theme-color"]');
    if (themeColor) themeColor.setAttribute("content", isDark ? "#15181e" : "#ffffff");

    if (el.themeToggleBtn) {
      const label = THEME_LABELS[normalized];
      el.themeToggleBtn.title = label;
      el.themeToggleBtn.setAttribute("aria-label", label);
    }

    try {
      if (window.AndroidBridge) {
        if (typeof window.AndroidBridge.setTheme === "function") {
          window.AndroidBridge.setTheme(isDark);
        } else if (typeof window.AndroidBridge.onThemeChanged === "function") {
          window.AndroidBridge.onThemeChanged(isDark);
        }
      }
    } catch {}

    if (persist) {
      safeStorageSet(THEME_STORAGE_KEY, normalized);
      safeStorageSet("modelrank_theme", normalized);
    }

    if (el.compareModal && !el.compareModal.hidden && state.activeRadarArgs) {
      const canvas = document.getElementById("radar-canvas");
      if (canvas) drawRadarChart(canvas, ...state.activeRadarArgs);
    }
  }

  function initTheme() {
    const saved = safeStorageGet(THEME_STORAGE_KEY) || safeStorageGet("modelrank_theme");
    const mode = THEME_MODES.includes(saved) ? saved : "auto";
    applyThemeMode(mode, false);

    if (themeMediaQuery) {
      const onSystemChange = (e) => {
        if (currentThemeMode === "auto") {
          applyThemeMode("auto", false, e.matches);
        }
      };
      if (typeof themeMediaQuery.addEventListener === "function") {
        themeMediaQuery.addEventListener("change", onSystemChange);
      } else if (typeof themeMediaQuery.addListener === "function") {
        themeMediaQuery.addListener(onSystemChange);
      }
    }

    window.__onSystemThemeChange = (isDark) => {
      if (currentThemeMode === "auto") {
        applyThemeMode("auto", false, !!isDark);
      }
    };
  }

  /* ========================================================================
     SWR (Stale-While-Revalidate) Data Engine
     ======================================================================== */

  function getConfiguredEdgeApi() {
    const param = new URLSearchParams(location.search).get("api");
    if (param && /^https?:\/\//i.test(param)) {
      safeStorageSet(SWR_EDGE_KEY, param);
      return param;
    }
    return safeStorageGet(SWR_EDGE_KEY) || "";
  }

  function readSwrCache() {
    try {
      const raw = safeStorageGet(SWR_CACHE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (isValidPayload(parsed)) return parsed;
    } catch {}
    return null;
  }

  function writeSwrCache(json) {
    try {
      safeStorageSet(SWR_CACHE_KEY, JSON.stringify(json));
    } catch {}
  }

  function applyPayload(json) {
    if (!isValidPayload(json)) return;
    state.data = json;
    const hashTrack = location.hash.replace(/^#/, "");
    const order = (json.meta?.trackOrder || Object.keys(json.tracks)).filter((id) => json.tracks[id]);
    if (hashTrack && json.tracks[hashTrack]) {
      state.trackId = hashTrack;
    } else if (!json.tracks[state.trackId]) {
      state.trackId = order[0] || Object.keys(json.tracks)[0];
    }

    state.navGroup = getNavGroupForTrack(state.trackId, json);
    state.lastTrackByGroup[state.navGroup] = state.trackId;

    const activeTrack = getActiveTrack();
    if (activeTrack?.columns?.length && !activeTrack.columns.some((c) => c.key === state.sortKey)) {
      const primary = activeTrack.columns[0];
      state.sortKey = primary.key;
      state.sortDir = primary.lowerIsBetter ? "asc" : "desc";
    }

    renderAll(true);
    updateSyncStatus();
  }

  async function fetchJsonWithTimeout(url, force, timeoutMs = 6000) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const resp = await fetch(url, {
        cache: force ? "no-store" : "default",
        signal: ctrl.signal,
      });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const json = await resp.json();
      if (!isValidPayload(json)) throw new Error("Invalid payload");
      return json;
    } finally {
      clearTimeout(timer);
    }
  }

  async function fetchFromBestEndpoint(force = false) {
    const isLocalHost = location.hostname === "127.0.0.1" || location.hostname === "localhost";
    const edgeApi = getConfiguredEdgeApi();
    const candidates = [];

    if (edgeApi) {
      const sep = edgeApi.includes("?") ? "&" : "?";
      candidates.push({
        label: "Edge SWR",
        url: force ? `${edgeApi}${sep}force=1&t=${Date.now()}` : edgeApi,
      });
    }

    if (isLocalHost) {
      candidates.push({
        label: "Local",
        url: force ? `${LOCAL_DATA_URL}?t=${Date.now()}` : LOCAL_DATA_URL,
      });
    } else {
      candidates.push({
        label: "Pages",
        url: force ? `${LOCAL_DATA_URL}?t=${Date.now()}` : LOCAL_DATA_URL,
      });
      candidates.push({
        label: "GitHub CDN",
        url: force ? `${REMOTE_CDN_URL}?t=${Date.now()}` : REMOTE_CDN_URL,
      });
    }

    const pickBest = (list) => {
      list.sort((a, b) => {
        const ta = Date.parse(a.json.meta?.generatedAt || 0) || 0;
        const tb = Date.parse(b.json.meta?.generatedAt || 0) || 0;
        return tb - ta;
      });
      return list[0];
    };

    return await new Promise((resolve, reject) => {
      const successes = [];
      let firstErr = null;
      let settledCount = 0;
      let resolved = false;
      let graceTimer = null;

      const finish = () => {
        if (resolved) return;
        resolved = true;
        if (graceTimer) clearTimeout(graceTimer);
        if (successes.length > 0) resolve(pickBest(successes));
        else reject(firstErr || new Error("网络不可用"));
      };

      candidates.forEach((c) => {
        fetchJsonWithTimeout(c.url, force, 6000)
          .then((json) => {
            successes.push({ json, source: c.label });
            if (successes.length === 1 && candidates.length > 1 && !graceTimer) {
              graceTimer = setTimeout(finish, 1200);
            }
          })
          .catch((err) => {
            if (!firstErr) firstErr = err;
          })
          .finally(() => {
            settledCount += 1;
            if (settledCount === candidates.length) finish();
          });
      });
    });
  }

  async function revalidateSwr({ force = false, silent = true } = {}) {
    if (state.revalidating) return;
    if (!force && Date.now() - state.lastRevalidatedAt < SWR_DEDUP_MS && state.data) return;

    state.revalidating = true;
    el.syncDot?.classList.remove("is-online");
    el.syncDot?.classList.add("is-syncing");
    if (!silent) {
      el.btnRefresh?.classList.add("is-spinning");
      if (el.btnRefresh) el.btnRefresh.disabled = true;
    }
    updateSyncStatus();

    try {
      const prevHash = state.data?.meta?.contentHash || "";
      const prevTime = Date.parse(state.data?.meta?.generatedAt || 0) || 0;
      const { json, source } = await fetchFromBestEndpoint(force);
      state.lastRevalidatedAt = Date.now();
      state.swrSource = source;

      const nextHash = json.meta?.contentHash || json.meta?.generatedAt || "";
      const nextTime = Date.parse(json.meta?.generatedAt || 0) || 0;
      const isNotOlder = nextTime >= prevTime;
      const hasNewer = !state.data || (isNotOlder && (nextHash !== prevHash || nextTime > prevTime));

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
      if (!silent || !state.data) {
        showToast(`刷新失败：${err.message}`, "error");
      }
    } finally {
      state.revalidating = false;
      el.syncDot?.classList.remove("is-syncing");
      el.syncDot?.classList.add("is-online");
      el.btnRefresh?.classList.remove("is-spinning");
      if (el.btnRefresh) el.btnRefresh.disabled = false;
      updateSyncStatus();
    }
  }

  function updateSyncStatus() {
    if (!el.syncStatusLabel) return;
    if (state.revalidating) {
      el.syncStatusLabel.textContent = "同步中";
      return;
    }
    if (!state.data) return;
    el.syncStatusLabel.textContent = formatShortRelativeTime(state.data.meta.generatedAt);
  }

  /* ========================================================================
     Pareto Frontier Engine & Interactive Scatter Plot
     ======================================================================== */

  const PARETO_MODES = {
    priceBlended: {
      key: "priceBlended",
      shortLabel: "$/1M",
      title: "AA Index vs Blended Price ($/1M)",
      axisLabel: "Blended Price ($/1M Tokens) ←",
      lowerIsBetter: true,
      defaultScale: "log",
      format: "usd",
    },
    costPerTask: {
      key: "costPerTask",
      shortLabel: "$/Task",
      title: "AA Index vs Cost per Task ($)",
      axisLabel: "Cost per Task ($) ←",
      lowerIsBetter: true,
      defaultScale: "log",
      format: "usdTask",
    },
    outputSpeed: {
      key: "outputSpeed",
      shortLabel: "tok/s",
      title: "AA Index vs Output Speed (tok/s)",
      axisLabel: "Output Speed (tok/s) →",
      lowerIsBetter: false,
      defaultScale: "linear",
      format: "speed",
    },
  };

  function supportsPareto(track) {
    return Boolean(track && (track.id === "aa_intelligence" || track.isParetoTrack));
  }

  function getActiveParetoModeKey(track) {
    return track?.isParetoTrack ? state.paretoMode : "priceBlended";
  }

  function getModelParetoVal(model, key) {
    if (model.scores && model.scores[key] != null) return Number(model.scores[key]);
    if (model[key] != null) return Number(model[key]);
    return null;
  }

  function computeParetoFrontier(models, modeKey) {
    const cfg = PARETO_MODES[modeKey] || PARETO_MODES.priceBlended;
    const valid = [];
    for (const m of models) {
      const y = getModelParetoVal(m, "intelligenceIndex");
      const x = getModelParetoVal(m, cfg.key);
      if (y == null || x == null || Number.isNaN(y) || Number.isNaN(x) || x <= 0) continue;
      valid.push({ model: m, x, y });
    }

    const frontier = [];
    const frontierSet = new Set();

    if (cfg.lowerIsBetter) {
      valid.sort((a, b) => (a.x !== b.x ? a.x - b.x : b.y - a.y));
    } else {
      valid.sort((a, b) => (a.x !== b.x ? b.x - a.x : b.y - a.y));
    }

    let bestY = -Infinity;
    let lastX = null;
    for (const pt of valid) {
      if (
        pt.y > bestY + 1e-9 ||
        (lastX !== null && Math.abs(pt.x - lastX) < 1e-9 && Math.abs(pt.y - bestY) < 1e-9)
      ) {
        frontier.push(pt);
        frontierSet.add(pt.model.id);
        if (pt.y > bestY) {
          bestY = pt.y;
          lastX = pt.x;
        }
      }
    }
    if (!cfg.lowerIsBetter) frontier.sort((a, b) => a.x - b.x);

    const dominatorMap = new Map();
    for (const pt of valid) {
      if (frontierSet.has(pt.model.id)) continue;
      let bestDom = null;
      for (const f of frontier) {
        const xOk = cfg.lowerIsBetter ? f.x <= pt.x + 1e-9 : f.x >= pt.x - 1e-9;
        const yOk = f.y >= pt.y - 1e-9;
        const strict = (cfg.lowerIsBetter ? f.x < pt.x - 1e-9 : f.x > pt.x + 1e-9) || f.y > pt.y + 1e-9;
        if (xOk && yOk && strict && (!bestDom || f.y > bestDom.y)) bestDom = f;
      }
      if (bestDom) dominatorMap.set(pt.model.id, bestDom);
    }

    return { cfg, valid, frontier, frontierSet, dominatorMap };
  }

  function niceLogTicks(minVal, maxVal) {
    const candidates = [0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000];
    const picked = candidates.filter((v) => v >= minVal * 0.92 && v <= maxVal * 1.08);
    if (picked.length >= 3) return picked;
    const lo = Math.floor(Math.log10(minVal));
    const hi = Math.ceil(Math.log10(maxVal));
    const out = [];
    for (let p = lo; p <= hi; p++) {
      const v = Math.pow(10, p);
      if (v >= minVal * 0.85 && v <= maxVal * 1.15) out.push(v);
    }
    return out.length ? out : [minVal, maxVal];
  }

  function niceLinearTicks(minVal, maxVal, count = 5) {
    const span = Math.max(1e-6, maxVal - minVal);
    const rawStep = span / count;
    const mag = Math.pow(10, Math.floor(Math.log10(rawStep)));
    const norm = rawStep / mag;
    const step = (norm <= 1.5 ? 1 : norm <= 3 ? 2 : norm <= 7 ? 5 : 10) * mag;
    const start = Math.ceil(minVal / step) * step;
    const ticks = [];
    for (let v = start; v <= maxVal + step * 0.01; v += step) {
      ticks.push(Number(v.toFixed(4)));
    }
    return ticks;
  }

  function formatAxisTick(val, fmt) {
    if (fmt === "usd" || fmt === "usdTask") {
      if (val >= 10) return `$${Math.round(val)}`;
      if (val >= 1) return `$${Number(val.toFixed(1))}`;
      return `$${Number(val.toFixed(2))}`;
    }
    return `${Math.round(val)}`;
  }

  let paretoShellReady = false;

  function ensureParetoShell() {
    if (paretoShellReady && document.getElementById("pareto-mode-seg")) return;
    const modeButtons = Object.values(PARETO_MODES)
      .map(
        (m) => `
        <button class="seg-btn ${state.paretoMode === m.key ? "is-active" : ""}" data-pareto-mode="${esc(m.key)}" type="button">
          ${esc(m.shortLabel)}
        </button>
      `
      )
      .join("");

    el.paretoSection.innerHTML = `
      <div class="pareto-header">
        <div class="pareto-controls">
          <div id="pareto-mode-seg" class="segmented" role="group" aria-label="横轴维度">
            <span class="tab-indicator" aria-hidden="true"></span>
            ${modeButtons}
          </div>
          <div id="pareto-scale-seg" class="segmented" role="group" aria-label="刻度">
            <span class="tab-indicator" aria-hidden="true"></span>
            <button class="seg-btn ${state.paretoScale === "log" ? "is-active" : ""}" data-pareto-scale="log" type="button">Log</button>
            <button class="seg-btn ${state.paretoScale === "linear" ? "is-active" : ""}" data-pareto-scale="linear" type="button">Linear</button>
          </div>
        </div>
        <div class="pareto-meta" id="pareto-meta"></div>
      </div>
      <div class="pareto-stage" id="pareto-stage">
        <svg class="pareto-svg" id="pareto-svg"></svg>
        <div class="pareto-overlay" id="pareto-overlay"></div>
        <div class="pareto-tooltip" id="pareto-tooltip" role="tooltip"></div>
      </div>
    `;

    const modeSeg = document.getElementById("pareto-mode-seg");
    const scaleSeg = document.getElementById("pareto-scale-seg");

    modeSeg?.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-pareto-mode]");
      if (!btn) return;
      const nextMode = btn.getAttribute("data-pareto-mode");
      if (state.paretoMode === nextMode) return;
      state.paretoMode = nextMode;
      state.paretoScale = PARETO_MODES[nextMode].defaultScale;
      renderTable();
    });

    scaleSeg?.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-pareto-scale]");
      if (!btn) return;
      const nextScale = btn.getAttribute("data-pareto-scale");
      if (state.paretoScale === nextScale) return;
      state.paretoScale = nextScale;
      renderTable();
    });

    paretoShellReady = true;
  }

  function renderParetoPanel(pareto) {
    const track = getActiveTrack();
    if (!track.isParetoTrack) {
      el.paretoSection.hidden = true;
      return;
    }

    const wasHidden = el.paretoSection.hidden || !paretoShellReady;
    ensureParetoShell();
    el.paretoSection.hidden = false;

    const { cfg, valid, frontier, frontierSet, dominatorMap } = pareto;
    const modeSeg = document.getElementById("pareto-mode-seg");
    const scaleSeg = document.getElementById("pareto-scale-seg");
    const metaEl = document.getElementById("pareto-meta");

    modeSeg?.querySelectorAll("[data-pareto-mode]").forEach((btn) => {
      const active = btn.getAttribute("data-pareto-mode") === state.paretoMode;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-pressed", String(active));
    });

    scaleSeg?.querySelectorAll("[data-pareto-scale]").forEach((btn) => {
      const active = btn.getAttribute("data-pareto-scale") === state.paretoScale;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-pressed", String(active));
    });

    if (wasHidden) {
      requestAnimationFrame(() => {
        syncTabIndicator(modeSeg, true);
        syncTabIndicator(scaleSeg, true);
      });
    } else {
      syncTabIndicator(modeSeg, false);
      syncTabIndicator(scaleSeg, false);
    }

    if (metaEl) {
      metaEl.innerHTML = `
        <span class="pareto-legend-item"><span class="pareto-line-sample"></span><strong class="mono">${frontier.length}</strong> 前沿</span>
        <span class="pareto-legend-item"><span class="pareto-dot-sample"></span><span class="mono">${Math.max(0, valid.length - frontier.length)}</span> 候选</span>
      `;
    }

    const stage = document.getElementById("pareto-stage");
    const svg = document.getElementById("pareto-svg");
    const overlay = document.getElementById("pareto-overlay");
    const tooltip = document.getElementById("pareto-tooltip");
    if (svg) svg.setAttribute("aria-label", cfg.title);
    if (tooltip) tooltip.classList.remove("visible");

    if (stage && !wasHidden) {
      stage.classList.remove("is-updating");
      void stage.offsetWidth;
      stage.classList.add("is-updating");
    }

    if (valid.length === 0) {
      svg.innerHTML = "";
      overlay.innerHTML = `<div class="empty-state" style="padding-top:140px">无匹配数据</div>`;
      return;
    }

    const rect = stage.getBoundingClientRect();
    const width = Math.max(300, rect.width || 960);
    const height = Math.max(260, rect.height || 410);
    const pad = { top: 24, right: 28, bottom: 44, left: 50 };
    const plotW = Math.max(120, width - pad.left - pad.right);
    const plotH = Math.max(120, height - pad.top - pad.bottom);

    svg.setAttribute("viewBox", `0 0 ${width} ${height}`);

    const xs = valid.map((p) => p.x);
    const ys = valid.map((p) => p.y);
    const rawMinX = Math.min(...xs);
    const rawMaxX = Math.max(...xs);
    const rawMinY = Math.min(...ys);
    const rawMaxY = Math.max(...ys);

    const isLog = state.paretoScale === "log";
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

    const xTicks = isLog ? niceLogTicks(domMinX, domMaxX) : niceLinearTicks(domMinX, domMaxX, 5);
    const yTicks = niceLinearTicks(domMinY, domMaxY, 5);

    const svgParts = [];
    for (const yv of yTicks) {
      const py = mapY(yv);
      if (py < pad.top - 2 || py > pad.top + plotH + 2) continue;
      svgParts.push(`<line class="pareto-grid-line" x1="${pad.left}" y1="${py.toFixed(1)}" x2="${pad.left + plotW}" y2="${py.toFixed(1)}" />`);
      svgParts.push(`<text class="pareto-tick-label" x="${pad.left - 8}" y="${(py + 3.5).toFixed(1)}" text-anchor="end">${Math.round(yv)}</text>`);
    }
    for (const xv of xTicks) {
      const px = mapX(xv);
      if (px < pad.left - 2 || px > pad.left + plotW + 2) continue;
      svgParts.push(`<line class="pareto-grid-line" x1="${px.toFixed(1)}" y1="${pad.top}" x2="${px.toFixed(1)}" y2="${pad.top + plotH}" />`);
      svgParts.push(`<text class="pareto-tick-label" x="${px.toFixed(1)}" y="${(pad.top + plotH + 16).toFixed(1)}" text-anchor="middle">${esc(formatAxisTick(xv, cfg.format))}</text>`);
    }

    svgParts.push(`<line class="pareto-axis-line" x1="${pad.left}" y1="${pad.top + plotH}" x2="${pad.left + plotW}" y2="${pad.top + plotH}" />`);
    svgParts.push(`<line class="pareto-axis-line" x1="${pad.left}" y1="${pad.top}" x2="${pad.left}" y2="${pad.top + plotH}" />`);
    svgParts.push(`<text class="pareto-axis-title" x="${(pad.left + plotW / 2).toFixed(1)}" y="${height - 10}" text-anchor="middle">${esc(cfg.axisLabel)}</text>`);
    svgParts.push(`<text class="pareto-axis-title" transform="translate(15 ${(pad.top + plotH / 2).toFixed(1)}) rotate(-90)" text-anchor="middle">AA Index ↑</text>`);

    if (frontier.length >= 2) {
      const pts = frontier.map((p) => `${mapX(p.x).toFixed(1)},${mapY(p.y).toFixed(1)}`);
      const firstX = mapX(frontier[0].x).toFixed(1);
      const lastX = mapX(frontier[frontier.length - 1].x).toFixed(1);
      const baseY = (pad.top + plotH).toFixed(1);
      svgParts.push(`<polygon class="pareto-envelope" points="${firstX},${baseY} ${pts.join(" ")} ${lastX},${baseY}" />`);
      svgParts.push(`<polyline class="pareto-frontier-line" points="${pts.join(" ")}" />`);
    }

    const dotOpacityAttr = state.paretoOnly ? ' style="opacity:0.18"' : "";
    for (const pt of valid) {
      if (frontierSet.has(pt.model.id)) continue;
      const cx = mapX(pt.x).toFixed(1);
      const cy = mapY(pt.y).toFixed(1);
      svgParts.push(
        `<circle class="pareto-dot${pt.model.isOpen ? " is-open" : ""}" cx="${cx}" cy="${cy}" r="5" data-dot-id="${esc(pt.model.id)}"${dotOpacityAttr} />`
      );
    }
    svg.innerHTML = svgParts.join("");

    // Collision-avoided official logo nodes & labels
    const placedBoxes = [];
    const collides = (box) =>
      placedBoxes.some((b) => !(box.x2 < b.x1 || box.x1 > b.x2 || box.y2 < b.y1 || box.y1 > b.y2));

    const frontierCoords = frontier.map((pt) => {
      const px = mapX(pt.x);
      const py = mapY(pt.y);
      placedBoxes.push({ x1: px - 15, y1: py - 15, x2: px + 15, y2: py + 15 });
      return { ...pt, px, py };
    });

    const labelOrder = [...frontierCoords].sort((a, b) => b.y - a.y);
    const labelPlacements = new Map();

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
          labelPlacements.set(pt.model.id, { x: cand.x, y: cand.y, shortLbl, scoreTxt });
          break;
        }
      }
    }

    const overlayParts = [];
    for (const pt of frontierCoords) {
      const v = getVendor(pt.model.vendor);
      const img = v.icon
        ? `<img src="${esc(v.icon)}" alt="${esc(v.name)}" data-mono="${v.mono ? "true" : "false"}" />`
        : `<span class="vendor-fallback-text">${esc(v.name.slice(0, 2))}</span>`;

      overlayParts.push(`
        <button class="pareto-node" type="button" style="left:${pt.px.toFixed(1)}px;top:${pt.py.toFixed(1)}px" data-node-id="${esc(pt.model.id)}" aria-label="${esc(pt.model.name)}">${img}</button>
      `);

      const lp = labelPlacements.get(pt.model.id);
      if (lp) {
        overlayParts.push(`
          <div class="pareto-node-label" style="left:${lp.x.toFixed(1)}px;top:${lp.y.toFixed(1)}px">
            ${esc(lp.shortLbl)}<span class="mono">${esc(lp.scoreTxt)}</span>
          </div>
        `);
      }
    }
    overlay.innerHTML = overlayParts.join("");

    const ptById = new Map(valid.map((p) => [p.model.id, p]));

    function showPointTooltip(modelId, px, py) {
      const pt = ptById.get(modelId);
      if (!pt) return;
      const m = pt.model;
      const v = getVendor(m.vendor);
      const isFrontier = frontierSet.has(m.id);
      const dom = dominatorMap.get(m.id);

      const priceVal = getModelParetoVal(m, "priceBlended");
      const taskVal = getModelParetoVal(m, "costPerTask");
      const speedVal = getModelParetoVal(m, "outputSpeed");

      const statusHtml = isFrontier
        ? `<strong>Pareto Frontier</strong>`
        : dom
          ? `参考：<strong>${esc(dom.model.name)}</strong> (${formatColValue(dom.y, { format: "index" })} / ${formatColValue(dom.x, { format: cfg.format })})`
          : "";

      tooltip.innerHTML = `
        <div class="pareto-tt-head">
          ${renderVendorIconHtml(m.vendor, "sm")}
          <div>
            <div class="pareto-tt-name">${esc(m.name)}</div>
            <div class="pareto-tt-vendor">${esc(v.name)} · ${esc(m.license)}</div>
          </div>
        </div>
        <div class="pareto-tt-metrics">
          <div class="pareto-tt-kv"><span class="pareto-tt-k">AA Index</span><span class="pareto-tt-v">${formatColValue(pt.y, { format: "index" })}</span></div>
          <div class="pareto-tt-kv"><span class="pareto-tt-k">$/1M</span><span class="pareto-tt-v">${priceVal != null ? formatColValue(priceVal, { format: "usd" }) : "—"}</span></div>
          <div class="pareto-tt-kv"><span class="pareto-tt-k">$/Task</span><span class="pareto-tt-v">${taskVal != null ? formatColValue(taskVal, { format: "usdTask" }) : "—"}</span></div>
          <div class="pareto-tt-kv"><span class="pareto-tt-k">tok/s</span><span class="pareto-tt-v">${speedVal != null ? Math.round(speedVal) : "—"}</span></div>
        </div>
        ${statusHtml ? `<div class="pareto-tt-status">${statusHtml}</div>` : ""}
      `;

      const ttW = 254;
      const ttH = 142;
      const left = px + 18 + ttW > width ? Math.max(8, px - ttW - 18) : px + 18;
      const top = Math.max(8, Math.min(height - ttH - 8, py - ttH / 2));
      tooltip.style.left = `${left.toFixed(1)}px`;
      tooltip.style.top = `${top.toFixed(1)}px`;
      tooltip.classList.add("visible");
    }

    function hideTooltip() {
      tooltip.classList.remove("visible");
    }

    svg.querySelectorAll("[data-dot-id]").forEach((dot) => {
      const id = dot.getAttribute("data-dot-id");
      const cx = Number(dot.getAttribute("cx"));
      const cy = Number(dot.getAttribute("cy"));
      dot.addEventListener("mouseenter", () => showPointTooltip(id, cx, cy));
      dot.addEventListener("mouseleave", hideTooltip);
      dot.addEventListener("click", () => openModelDrawer(id));
    });

    overlay.querySelectorAll("[data-node-id]").forEach((node) => {
      const id = node.getAttribute("data-node-id");
      const px = parseFloat(node.style.left);
      const py = parseFloat(node.style.top);
      node.addEventListener("mouseenter", () => showPointTooltip(id, px, py));
      node.addEventListener("mouseleave", hideTooltip);
      node.addEventListener("focus", () => showPointTooltip(id, px, py));
      node.addEventListener("blur", hideTooltip);
      node.addEventListener("click", () => openModelDrawer(id));
    });
  }

  /* ========================================================================
     Track, Sorting & Filtering Logic
     ======================================================================== */

  function getActiveTrack() {
    const tracks = state.data?.tracks || {};
    return tracks[state.trackId] || Object.values(tracks)[0];
  }

  function getFilteredAndSortedModels(ignoreParetoFilter = false) {
    const track = getActiveTrack();
    const q = state.search.trim().toLowerCase();

    let list = track.models.filter((m) => {
      if (state.license === "open" && !m.isOpen) return false;
      if (state.license === "closed" && m.isOpen) return false;
      if (state.vendor !== "all" && m.vendor !== state.vendor) return false;
      if (q) {
        const v = getVendor(m.vendor);
        const hay = `${m.name} ${m.releaseName || ""} ${m.vendor} ${v.name} ${v.nameZh} ${m.license}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const key = state.sortKey;
    const dir = state.sortDir === "asc" ? 1 : -1;
    list.sort((a, b) => {
      const va = key === "votes" ? a.votes : a.scores?.[key];
      const vb = key === "votes" ? b.votes : b.scores?.[key];
      const aMissing = va == null || Number.isNaN(va);
      const bMissing = vb == null || Number.isNaN(vb);
      if (aMissing && bMissing) return a.rank - b.rank;
      if (aMissing) return 1;
      if (bMissing) return -1;
      if (va === vb) return a.rank - b.rank;
      return (va - vb) * dir;
    });

    if (track.supportsReleaseDedup && state.dedupRelease) {
      const seenRel = new Set();
      list = list.filter((m) => {
        const rk = m.releaseSlug || m.name;
        if (seenRel.has(rk)) return false;
        seenRel.add(rk);
        return true;
      });
    }

    if (state.flagshipOnly) {
      const seen = new Set();
      list = list.filter((m) => {
        if (seen.has(m.vendor)) return false;
        seen.add(m.vendor);
        return true;
      });
    }

    if (!ignoreParetoFilter && supportsPareto(track) && state.paretoOnly) {
      const pareto = computeParetoFrontier(list, getActiveParetoModeKey(track));
      list = list.filter((m) => pareto.frontierSet.has(m.id));
    }

    return list;
  }

  function computeColumnStats(track, modelsSubset) {
    const src = modelsSubset && modelsSubset.length ? modelsSubset : track.models;
    const stats = {};
    for (const col of track.columns) {
      const vals = src
        .map((m) => m.scores?.[col.key])
        .filter((v) => v != null && !Number.isNaN(v))
        .sort((a, b) => (col.lowerIsBetter ? a - b : b - a));
      const best = vals[0] ?? 100;
      const worst = vals[vals.length - 1] ?? 0;
      stats[col.key] = {
        max: col.lowerIsBetter ? worst : best,
        min: col.lowerIsBetter ? best : worst,
        best,
        worst,
        top5: vals[Math.min(4, Math.max(0, vals.length - 1))] ?? best,
        top15: vals[Math.min(14, Math.max(0, vals.length - 1))] ?? best,
        lowerIsBetter: Boolean(col.lowerIsBetter),
      };
    }
    return stats;
  }

  function computeAbsoluteBarPercent(val, col, globalStats) {
    if (val == null || Number.isNaN(val)) return 0;
    const num = Number(val);
    const fmt = col?.format || "index";

    if (fmt === "pct" || fmt === "index") {
      return Math.max(0, Math.min(100, num));
    }
    if (fmt === "elo") {
      const ceil = Math.max(2000, Math.ceil((globalStats?.max || 1800) / 200) * 200);
      return Math.max(0, Math.min(100, (num / ceil) * 100));
    }
    if (fmt === "speed") {
      const ceil = Math.max(100, Math.ceil((globalStats?.max || 500) / 100) * 100);
      return Math.max(0, Math.min(100, (num / ceil) * 100));
    }
    if (col?.lowerIsBetter) {
      const hi = Math.max(0.01, globalStats?.max || num || 1);
      return Math.max(4, Math.min(100, (1 - num / hi) * 100));
    }
    const hi = Math.max(1, globalStats?.max || 100);
    return Math.max(0, Math.min(100, (num / hi) * 100));
  }

  /* ========================================================================
     Rendering
     ======================================================================== */

  function renderPrimaryNav(instant = false) {
    el.primaryNav.querySelectorAll(".nav-tab").forEach((btn) => {
      const active = btn.dataset.nav === state.navGroup;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-selected", String(active));
    });
    syncTabIndicator(el.primaryNav, instant);
  }

  function renderSubTracks(instant = false) {
    const groupIds = getNavGroupTracks(state.navGroup);
    if (groupIds.length <= 1) {
      el.subtrackSeg.hidden = true;
      return;
    }

    const wasHidden = el.subtrackSeg.hidden;
    el.subtrackSeg.hidden = false;

    const sig = groupIds
      .map((id) => {
        const t = state.data.tracks[id];
        const cnt = t.supportsReleaseDedup
          ? new Set(t.models.map((m) => m.releaseSlug || m.name)).size
          : t.models.length;
        return `${id}:${cnt}`;
      })
      .join("|");

    if (el.subtrackSeg.dataset.sig === sig) {
      // In-place toggle: preserves tactile :active press, focus ring, and smooth sliding indicator
      el.subtrackSeg.querySelectorAll(".seg-btn[data-track]").forEach((btn) => {
        const active = btn.getAttribute("data-track") === state.trackId;
        btn.classList.toggle("is-active", active);
        btn.setAttribute("aria-selected", String(active));
      });
      if (wasHidden || instant) {
        requestAnimationFrame(() => syncTabIndicator(el.subtrackSeg, true));
      } else {
        syncTabIndicator(el.subtrackSeg, false);
      }
      return;
    }

    el.subtrackSeg.dataset.sig = sig;
    const buttonsHtml = groupIds
      .map((id) => {
        const t = state.data.tracks[id];
        const active = id === state.trackId;
        const cnt = t.supportsReleaseDedup
          ? new Set(t.models.map((m) => m.releaseSlug || m.name)).size
          : t.models.length;
        return `
          <button
            class="seg-btn ${active ? "is-active" : ""}"
            role="tab"
            aria-selected="${active}"
            data-track="${esc(id)}"
            type="button"
          >
            <span>${esc(t.shortName)}</span>
            <span class="seg-count">${cnt}</span>
          </button>
        `;
      })
      .join("");

    el.subtrackSeg.innerHTML = `<span class="tab-indicator" aria-hidden="true"></span>${buttonsHtml}`;
    requestAnimationFrame(() => syncTabIndicator(el.subtrackSeg, true));
  }

  function renderInlineTelemetry(viewList) {
    const track = getActiveTrack();
    const activeCol = track.columns.find((c) => c.key === state.sortKey) || track.columns[0];
    const top = viewList[0];
    if (top) {
      const topScore = state.sortKey === "votes" ? formatNumber(top.votes) : formatColValue(top.scores?.[activeCol.key], activeCol);
      el.subnavLeader.innerHTML = `
        <span class="leader-rank">#1</span>
        ${renderVendorIconHtml(top.vendor, "sm")}
        <span class="leader-name" title="${esc(top.name)}">${esc(top.name)}</span>
        <span class="leader-score">${esc(topScore)}</span>
        <span class="leader-sep">·</span>
        <span class="leader-count">${viewList.length} 款</span>
      `;
    } else {
      el.subnavLeader.innerHTML = `<span class="leader-count">0 款</span>`;
    }

    const src = state.data.meta.sources.find((s) => s.id === track.source);
    if (src && el.subnavSource) {
      el.subnavSource.href = src.url;
      el.subnavSource.textContent = `${src.name} ↗`;
    }
  }

  function renderAll(instant = false) {
    const track = getActiveTrack();
    const canPareto = supportsPareto(track);
    el.dedupReleaseWrap.hidden = !track.supportsReleaseDedup;
    el.paretoOnlyWrap.hidden = !canPareto;
    renderPrimaryNav(instant);
    renderSubTracks(instant);
    renderVendorControls();
    renderTable();
    renderCompareDock();
    requestAnimationFrame(() => syncTabIndicator(el.licenseSeg, instant));
  }

  function renderVendorControls() {
    const track = getActiveTrack();
    const eligibleModels = track.models.filter((m) => {
      if (state.license === "open" && !m.isOpen) return false;
      if (state.license === "closed" && m.isOpen) return false;
      return true;
    });

    const counts = new Map();
    const seenPerVendor = new Map();
    const bestRankPerVendor = new Map();
    for (const m of eligibleModels) {
      const k = track.supportsReleaseDedup && state.dedupRelease ? (m.releaseSlug || m.name) : m.id;
      if (!seenPerVendor.has(m.vendor)) seenPerVendor.set(m.vendor, new Set());
      seenPerVendor.get(m.vendor).add(k);
      if (!bestRankPerVendor.has(m.vendor) || m.rank < bestRankPerVendor.get(m.vendor)) {
        bestRankPerVendor.set(m.vendor, m.rank);
      }
    }
    for (const [vid, set] of seenPerVendor.entries()) counts.set(vid, set.size);

    const sortedVendors = [...counts.entries()].sort((a, b) => {
      return (bestRankPerVendor.get(a[0]) ?? 9999) - (bestRankPerVendor.get(b[0]) ?? 9999);
    });

    if (state.vendor !== "all" && !counts.has(state.vendor)) {
      state.vendor = "all";
    }

    const sig = `${state.vendorRibbonExpanded ? "1" : "0"}|${sortedVendors.map(([vid, cnt]) => `${vid}:${cnt}`).join(",")}`;
    el.vendorRibbon.classList.toggle("is-expanded", state.vendorRibbonExpanded);

    if (el.vendorRibbon.dataset.sig === sig) {
      // In-place active toggle: keeps CSS hover/active/color transitions uninterrupted
      el.vendorSelect.value = state.vendor;
      el.vendorRibbon.querySelectorAll(".vendor-chip[data-vendor]").forEach((btn) => {
        btn.classList.toggle("is-active", btn.getAttribute("data-vendor") === state.vendor);
      });
      return;
    }

    el.vendorRibbon.dataset.sig = sig;

    el.vendorSelect.innerHTML =
      `<option value="all">全部厂商 (${sortedVendors.length})</option>` +
      sortedVendors
        .map(([vid, cnt]) => {
          const v = getVendor(vid);
          return `<option value="${esc(vid)}" ${state.vendor === vid ? "selected" : ""}>${esc(v.name)} (${cnt})</option>`;
        })
        .join("");

    const toggleBtn =
      sortedVendors.length > 10
        ? `<button class="vendor-chip vendor-chip-toggle" data-toggle-vendors="1" type="button">
             ${state.vendorRibbonExpanded ? "收起" : `+${sortedVendors.length}`}
           </button>`
        : "";

    el.vendorRibbon.innerHTML =
      `<button class="vendor-chip ${state.vendor === "all" ? "is-active" : ""}" data-vendor="all" type="button">全部 <span class="vendor-chip-cnt">${sortedVendors.length}</span></button>` +
      toggleBtn +
      sortedVendors
        .map(([vid, cnt]) => {
          const v = getVendor(vid);
          const img = v.icon
            ? `<img src="${esc(v.icon)}" alt="${esc(v.name)}" data-mono="${v.mono ? "true" : "false"}" loading="lazy" />`
            : "";
          return `
            <button class="vendor-chip ${state.vendor === vid ? "is-active" : ""}" data-vendor="${esc(vid)}" type="button">
              ${img}
              <span>${esc(v.name)}</span>
              <span class="vendor-chip-cnt">${cnt}</span>
            </button>
          `;
        })
        .join("");
  }

  function getGlobalTierBaseline(track) {
    if (!track.supportsReleaseDedup || !state.dedupRelease) return track.models;
    const seen = new Set();
    return track.models.filter((m) => {
      const rk = m.releaseSlug || m.name;
      if (seen.has(rk)) return false;
      seen.add(rk);
      return true;
    });
  }

  function updateMobileFilterBadge() {
    if (!el.mobileFilterBadge) return;
    const track = getActiveTrack();
    let activeCount = 0;
    if (state.license !== "all") activeCount++;
    if (state.vendor !== "all") activeCount++;
    if (state.paretoOnly && supportsPareto(track)) activeCount++;
    if (state.flagshipOnly) activeCount++;
    if (track.supportsReleaseDedup && !state.dedupRelease) activeCount++;
    el.mobileFilterBadge.textContent = String(activeCount);
    el.mobileFilterBadge.hidden = activeCount === 0;
  }

  function renderTable() {
    const track = getActiveTrack();
    updateMobileFilterBadge();
    const baseList = getFilteredAndSortedModels(true);
    const pareto = supportsPareto(track)
      ? computeParetoFrontier(baseList, getActiveParetoModeKey(track))
      : null;

    if (track.isParetoTrack && pareto) {
      renderParetoPanel(pareto);
    } else {
      el.paretoSection.hidden = true;
    }

    const list =
      state.paretoOnly && pareto
        ? baseList.filter((m) => pareto.frontierSet.has(m.id))
        : baseList;

    state.displayRankMap = new Map(list.map((m, idx) => [m.id, idx + 1]));
    renderInlineTelemetry(list);

    const globalStats = computeColumnStats(track, getGlobalTierBaseline(track));
    const hasVotes = track.models.some((m) => m.votes != null);
    const cols = track.columns;

    const arrow = (key) => {
      if (state.sortKey !== key) return `<span class="sort-arrow">⇅</span>`;
      return `<span class="sort-arrow">${state.sortDir === "desc" ? "↓" : "↑"}</span>`;
    };

    const headCells = [
      `<th class="col-check" title="勾选最多 4 款对比"></th>`,
      `<th class="col-rank">#</th>`,
      `<th class="col-model">Model</th>`,
    ];

    cols.forEach((col, idx) => {
      const sortedCls = state.sortKey === col.key ? "sorted" : "";
      const tip = col.tooltip || col.label;
      if (idx === 0) {
        headCells.push(`
          <th class="col-primary-score sortable ${sortedCls}" data-sort="${esc(col.key)}" title="${esc(tip)}">
            <span class="th-inner">${esc(col.label)} ${arrow(col.key)}</span>
          </th>
        `);
      } else {
        headCells.push(`
          <th class="th-right sortable ${sortedCls}" data-sort="${esc(col.key)}" title="${esc(tip)}">
            <span class="th-inner">${esc(col.label)} ${arrow(col.key)}</span>
          </th>
        `);
      }
    });

    if (hasVotes) {
      const sortedCls = state.sortKey === "votes" ? "sorted" : "";
      headCells.push(`
        <th class="th-right sortable ${sortedCls}" data-sort="votes">
          <span class="th-inner">Votes ${arrow("votes")}</span>
        </th>
      `);
    }

    el.tableHead.innerHTML = `<tr>${headCells.join("")}</tr>`;

    if (list.length === 0) {
      el.tableBody.innerHTML = `
        <tr>
          <td colspan="${cols.length + (hasVotes ? 4 : 3)}" class="empty-state">无匹配模型</td>
        </tr>
      `;
      el.tableFooter.innerHTML = `<span>0 / 0</span>`;
      return;
    }

    const slice = list.slice(0, state.visibleCount);
    const primaryCol = cols[0];
    const pGlobal = globalStats[primaryCol.key];

    el.tableBody.innerHTML = slice
      .map((m, i) => {
        const displayRank = i + 1;
        const rankCls =
          displayRank === 1 ? "rank-1" : displayRank === 2 ? "rank-2" : displayRank === 3 ? "rank-3" : "";
        const v = getVendor(m.vendor);
        const isCompared = state.compareIds.includes(m.id);
        const isParetoOpt = Boolean(pareto && pareto.frontierSet.has(m.id));
        const pVal = m.scores?.[primaryCol.key];
        const pct = computeAbsoluteBarPercent(pVal, primaryCol, pGlobal);

        const subCells = cols
          .slice(1)
          .map((col) => {
            const val = m.scores?.[col.key];
            const isSortedCol = state.sortKey === col.key;
            if (val == null) {
              return `<td class="td-score ${isSortedCol ? "sorted-col" : ""}"><span class="dim-pill tier-empty">—</span></td>`;
            }
            const cStat = globalStats[col.key];
            let tier = "";
            if (col.lowerIsBetter) {
              if (val <= cStat.top5) tier = "tier-top";
              else if (val <= cStat.top15) tier = "tier-high";
            } else {
              if (val >= cStat.top5) tier = "tier-top";
              else if (val >= cStat.top15) tier = "tier-high";
            }
            return `
              <td class="td-score ${isSortedCol ? "sorted-col" : ""}">
                <span class="dim-pill ${tier}">${formatColValue(val, col)}</span>
              </td>
            `;
          })
          .join("");

        const votesCell = hasVotes ? `<td class="td-votes">${formatNumber(m.votes)}</td>` : "";

        return `
          <tr data-model-id="${esc(m.id)}" class="${isCompared ? "is-compared" : ""}">
            <td class="col-check">
              <input
                type="checkbox"
                class="compare-checkbox"
                data-compare-id="${esc(m.id)}"
                ${isCompared ? "checked" : ""}
                aria-label="对比 ${esc(m.name)}"
              />
            </td>
            <td class="col-rank">
              <span class="rank-badge ${rankCls}">${displayRank}</span>
            </td>
            <td class="col-model">
              <div class="model-cell">
                ${renderVendorIconHtml(m.vendor)}
                <div class="model-meta">
                  <span class="model-name" title="${esc(m.name)}">${esc(m.name)}</span>
                  <span class="model-sub">
                    <span>${esc(v.name)}</span>
                    <span class="lic-tag ${m.isOpen ? "open" : "prop"}">${m.isOpen ? "Open" : "Prop"}</span>
                    ${isParetoOpt ? `<span class="pareto-badge">Pareto</span>` : ""}
                    ${m.contextLength ? `<span class="mono">${formatContext(m.contextLength)}</span>` : ""}
                  </span>
                </div>
              </div>
            </td>
            <td class="col-primary-score">
              <div class="primary-score-wrap">
                <div class="primary-score-top">
                  <span class="score-main">${formatColValue(pVal, primaryCol)}</span>
                  ${m.ci != null ? `<span class="score-ci">±${m.ci}</span>` : ""}
                </div>
                <div class="score-bar-track">
                  <div class="score-bar-fill" style="width:${pct.toFixed(1)}%"></div>
                </div>
              </div>
            </td>
            ${subCells}
            ${votesCell}
          </tr>
        `;
      })
      .join("");

    const remaining = list.length - slice.length;
    el.tableFooter.innerHTML = `
      <span class="mono">${slice.length} / ${list.length}</span>
      ${
        remaining > 0
          ? `<div class="table-footer-actions">
               <button id="btn-load-more" class="btn btn-ghost btn-xs" type="button">+${Math.min(PAGE_STEP, remaining)}</button>
               <button id="btn-load-all" class="btn btn-ghost btn-xs" type="button">全部</button>
             </div>`
          : ""
      }
    `;

    document.getElementById("btn-load-more")?.addEventListener("click", () => {
      state.visibleCount += PAGE_STEP;
      renderTable();
    });
    document.getElementById("btn-load-all")?.addEventListener("click", () => {
      state.visibleCount = list.length;
      renderTable();
    });
  }

  /* ========================================================================
     Model Detail Drawer
     ======================================================================== */

  function computeTrackRankMap(track, dedupOn = false) {
    const map = new Map();
    const primary = track.columns[0];
    const dir = primary.lowerIsBetter ? 1 : -1;
    let list = [...track.models].sort((a, b) => {
      const va = a.scores?.[primary.key];
      const vb = b.scores?.[primary.key];
      const aMissing = va == null || Number.isNaN(va);
      const bMissing = vb == null || Number.isNaN(vb);
      if (aMissing && bMissing) return a.rank - b.rank;
      if (aMissing) return 1;
      if (bMissing) return -1;
      if (va === vb) return a.rank - b.rank;
      return (va - vb) * dir;
    });

    if (track.supportsReleaseDedup && dedupOn) {
      const seen = new Set();
      list = list.filter((m) => {
        const rk = m.releaseSlug || m.name;
        if (seen.has(rk)) return false;
        seen.add(rk);
        return true;
      });
    }
    list.forEach((m, i) => map.set(m.id, i + 1));
    return map;
  }

  function formatCanonicalRank(model, rankMap) {
    const r = rankMap.get(model.id);
    return r != null ? `#${r}` : `#${model.rank}`;
  }

  function openModelDrawer(modelId) {
    const track = getActiveTrack();
    const model = track.models.find((m) => m.id === modelId);
    if (!model) return;
    state.activeDrawerModel = model;

    const v = getVendor(model.vendor);
    const stats = computeColumnStats(track);
    const primaryCol = track.columns[0];
    const dedupOn = Boolean(track.supportsReleaseDedup && state.dedupRelease);
    const trackRankMap = computeTrackRankMap(track, dedupOn);
    const canonicalRank = trackRankMap.get(model.id);
    const shownRank = canonicalRank != null ? canonicalRank : model.rank;

    el.drawerTitleGroup.innerHTML = `
      ${renderVendorIconHtml(model.vendor, "lg")}
      <div style="min-width:0">
        <h2 class="drawer-title">${esc(model.name)}</h2>
        <div class="drawer-subtitle">
          <span>${esc(v.name)}</span>
          <span class="lic-tag ${model.isOpen ? "open" : "prop"}">${esc(model.license)}</span>
          ${model.isReasoning ? `<span class="pareto-badge">Reasoning</span>` : ""}
        </div>
      </div>
    `;

    const priceStr =
      model.pricing && (model.pricing.input != null || model.pricing.output != null)
        ? `$${model.pricing.input} / $${model.pricing.output}`
        : "—";

    const kpiHtml = `
      <div class="drawer-kpi-grid">
        <div class="drawer-kpi">
          <div class="drawer-kpi-label">${esc(track.shortName)}</div>
          <div class="drawer-kpi-val">#${shownRank}</div>
        </div>
        <div class="drawer-kpi">
          <div class="drawer-kpi-label">${esc(primaryCol.label)}</div>
          <div class="drawer-kpi-val">${formatColValue(model.score, primaryCol)}${model.ci != null ? `<span style="font-size:11px;color:var(--ink-muted);font-weight:500"> ±${model.ci}</span>` : ""}</div>
        </div>
        <div class="drawer-kpi">
          <div class="drawer-kpi-label">${model.outputSpeed != null ? "tok/s" : model.votes != null ? "Votes" : "Context"}</div>
          <div class="drawer-kpi-val">${model.outputSpeed != null ? Math.round(model.outputSpeed) : model.votes != null ? formatNumber(model.votes) : formatContext(model.contextLength)}</div>
        </div>
      </div>
      ${
        model.contextLength || model.pricing || model.costPerTask != null
          ? `<div class="drawer-kpi-grid" style="margin-top:-10px;">
               <div class="drawer-kpi">
                 <div class="drawer-kpi-label">Context</div>
                 <div class="drawer-kpi-val">${formatContext(model.contextLength)}</div>
               </div>
               <div class="drawer-kpi">
                 <div class="drawer-kpi-label">In / Out $/1M</div>
                 <div class="drawer-kpi-val" style="font-size:12.5px">${esc(priceStr)}</div>
               </div>
               <div class="drawer-kpi">
                 <div class="drawer-kpi-label">${model.costPerTask != null ? "$/Task" : "TTFT"}</div>
                 <div class="drawer-kpi-val" style="font-size:13px">${model.costPerTask != null ? `$${Number(model.costPerTask).toFixed(2)}` : model.ttft != null ? `${Number(model.ttft).toFixed(2)}s` : "—"}</div>
               </div>
             </div>`
          : ""
      }
    `;

    const barsHtml = track.columns
      .map((col) => {
        const val = model.scores?.[col.key];
        const pct = computeAbsoluteBarPercent(val, col, stats[col.key]);
        return `
          <div class="dim-bar-row">
            <div class="dim-bar-head">
              <span>${esc(col.label)}</span>
              <span class="mono">${val != null ? formatColValue(val, col) : "—"}</span>
            </div>
            <div class="dim-bar-track">
              <div class="dim-bar-fill" style="width:${pct.toFixed(1)}%"></div>
            </div>
          </div>
        `;
      })
      .join("");

    let siblingsHtml = "";
    if (track.supportsReleaseDedup && model.releaseSlug) {
      const siblings = track.models.filter((x) => x.releaseSlug === model.releaseSlug);
      if (siblings.length > 1) {
        siblingsHtml = `
          <div>
            <h3 class="drawer-section-title">档位 (${siblings.length})</h3>
            <div class="cross-track-list">
              ${siblings
                .map(
                  (sb) => `
                  <div class="cross-track-item ${sb.id === model.id ? "is-current" : ""}" data-open-sibling="${esc(sb.id)}">
                    <span>${esc(sb.name)}</span>
                    <span class="mono">
                      <strong>${formatColValue(sb.score, primaryCol)}</strong>
                      ${sb.outputSpeed != null ? ` · ${Math.round(sb.outputSpeed)} t/s` : ""}
                      ${sb.costPerTask != null ? ` · $${Number(sb.costPerTask).toFixed(2)}` : ""}
                    </span>
                  </div>
                `
                )
                .join("")}
            </div>
          </div>
        `;
      }
    }

    const normTarget = (model.releaseName || model.name).toLowerCase().replace(/[^a-z0-9]+/g, "");
    const exactTarget = model.name.toLowerCase().replace(/[^a-z0-9]+/g, "");
    const crossMatches = [];
    for (const [tid, t] of Object.entries(state.data.tracks)) {
      if (tid === track.id || tid === "aa_pareto") continue;
      const found =
        t.models.find((x) => x.id === model.id) ||
        t.models.find((x) => x.name.toLowerCase().replace(/[^a-z0-9]+/g, "") === exactTarget) ||
        t.models.find((x) => (x.releaseName || x.name).toLowerCase().replace(/[^a-z0-9]+/g, "") === normTarget);
      if (found) crossMatches.push({ track: t, model: found });
    }

    const crossHtml =
      crossMatches.length > 0
        ? `
          <div>
            <h3 class="drawer-section-title">跨榜表现</h3>
            <div class="cross-track-list">
              ${crossMatches
                .map(
                  ({ track: ct, model: cm }) => `
                  <div class="cross-track-item" data-jump-track="${esc(ct.id)}">
                    <span>${esc(ct.name)}</span>
                    <span class="mono"><strong>#${cm.rank}</strong> · ${formatColValue(cm.score, ct.columns[0])}</span>
                  </div>
                `
                )
                .join("")}
            </div>
          </div>
        `
        : "";

    el.drawerBody.innerHTML = `
      ${kpiHtml}
      <div>
        <h3 class="drawer-section-title">指标</h3>
        <div class="dim-bar-list">${barsHtml}</div>
      </div>
      ${siblingsHtml}
      ${crossHtml}
    `;

    el.drawerBody.querySelectorAll("[data-open-sibling]").forEach((node) => {
      node.addEventListener("click", () => openModelDrawer(node.getAttribute("data-open-sibling")));
    });
    el.drawerBody.querySelectorAll("[data-jump-track]").forEach((node) => {
      node.addEventListener("click", () => {
        const targetTrack = node.getAttribute("data-jump-track");
        closeDrawer();
        switchTrack(targetTrack);
      });
    });

    const isCompared = state.compareIds.includes(model.id);
    el.drawerFooter.innerHTML = `
      <button id="drawer-toggle-compare" class="btn ${isCompared ? "btn-secondary" : "btn-primary"}" type="button">
        ${isCompared ? "移出对比" : "加入对比"}
      </button>
    `;

    document.getElementById("drawer-toggle-compare").addEventListener("click", () => {
      toggleCompare(model.id);
      openModelDrawer(model.id);
    });

    el.drawerBackdrop.classList.add("open");
    el.detailDrawer.classList.add("open");
    el.detailDrawer.setAttribute("aria-hidden", "false");
    syncBodyScrollLock();
  }

  function closeDrawer() {
    el.drawerBackdrop.classList.remove("open");
    el.detailDrawer.classList.remove("open");
    el.detailDrawer.setAttribute("aria-hidden", "true");
    state.activeDrawerModel = null;
    syncBodyScrollLock();
  }

  /* ========================================================================
     Multi-Model Compare Dock & Radar Modal
     ======================================================================== */

  function toggleCompare(modelId) {
    const idx = state.compareIds.indexOf(modelId);
    if (idx >= 0) {
      state.compareIds.splice(idx, 1);
    } else {
      if (state.compareIds.length >= 4) {
        showToast("最多对比 4 款", "error");
        return;
      }
      state.compareIds.push(modelId);
    }
    renderTable();
    renderCompareDock();
  }

  function renderCompareDock() {
    const track = getActiveTrack();
    const models = state.compareIds
      .map((id) => track.models.find((m) => m.id === id))
      .filter(Boolean);

    if (models.length === 0) {
      el.compareDock.classList.remove("visible");
      return;
    }

    el.compareDockChips.innerHTML = models
      .map((m) => {
        const v = getVendor(m.vendor);
        const img = v.icon
          ? `<img src="${esc(v.icon)}" alt="${esc(v.name)}" data-mono="${v.mono ? "true" : "false"}" />`
          : "";
        return `
          <span class="dock-chip" title="${esc(m.name)}">
            ${img}
            <span class="dock-chip-full">${esc(m.name)}</span>
            <span class="dock-chip-short">${esc(shortCompareName(m.name))}</span>
            <button type="button" data-remove-compare="${esc(m.id)}" aria-label="移除 ${esc(m.name)}">×</button>
          </span>
        `;
      })
      .join("");

    el.btnOpenCompare.disabled = models.length < 2;
    el.btnOpenCompare.textContent = models.length < 2 ? "再选 1 款" : `对比 (${models.length})`;
    el.compareDock.classList.add("visible");
  }

  function openCompareModal() {
    const track = getActiveTrack();
    const models = state.compareIds
      .map((id) => track.models.find((m) => m.id === id))
      .filter(Boolean);
    if (models.length < 2) {
      showToast("请至少选 2 款模型", "info");
      return;
    }

    const stats = computeColumnStats(track);
    const dedupOn = Boolean(track.supportsReleaseDedup && state.dedupRelease);
    const trackRankMap = computeTrackRankMap(track, dedupOn);
    const cols = track.columns;
    const radarCols = cols.filter((c) => !c.lowerIsBetter && c.format !== "speed");
    const effectiveRadarCols = radarCols.length >= 3 ? radarCols.slice(0, 7) : cols.slice(0, 7);
    const canRadar = effectiveRadarCols.length >= 3;

    const tableRows = cols
      .map((col) => {
        const vals = models.map((m) => m.scores?.[col.key]);
        const numericVals = vals.filter((v) => v != null && !Number.isNaN(v));
        const bestVal = numericVals.length
          ? col.lowerIsBetter
            ? Math.min(...numericVals)
            : Math.max(...numericVals)
          : null;
        return `
          <tr>
            <td>${esc(col.label)}</td>
            ${vals
              .map((v) => {
                const isBest = v != null && bestVal != null && v === bestVal;
                return `<td class="mono ${isBest ? "compare-best" : ""}">${v != null ? formatColValue(v, col) : "—"}</td>`;
              })
              .join("")}
          </tr>
        `;
      })
      .join("");

    const legendHtml = models
      .map(
        (m, i) => `
        <span class="legend-item">
          <span class="legend-swatch" style="background:${COMPARE_COLORS[i % COMPARE_COLORS.length]}"></span>
          <span>${esc(m.name)}</span>
        </span>
      `
      )
      .join("");

    el.compareModalBody.innerHTML = `
      <div class="compare-grid" style="${canRadar ? "" : "grid-template-columns:1fr"}">
        ${
          canRadar
            ? `<div class="radar-wrap" id="radar-wrap">
                 <canvas id="radar-canvas"></canvas>
                 <div class="radar-legend">${legendHtml}</div>
               </div>`
            : ""
        }
        <div style="overflow-x:auto">
          <table class="compare-table">
            <thead>
              <tr>
                <th>Metric</th>
                ${models
                  .map(
                    (m, i) => `
                    <th>
                      <span style="display:inline-flex;align-items:center;gap:5px;justify-content:flex-end">
                        <span class="legend-swatch" style="background:${COMPARE_COLORS[i % COMPARE_COLORS.length]}"></span>
                        <span>${esc(m.name)}</span>
                      </span>
                    </th>
                  `
                  )
                  .join("")}
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Rank</td>
                ${models.map((m) => `<td class="mono">${esc(formatCanonicalRank(m, trackRankMap))}</td>`).join("")}
              </tr>
              <tr>
                <td>License</td>
                ${models.map((m) => `<td>${esc(m.license)}</td>`).join("")}
              </tr>
              ${tableRows}
            </tbody>
          </table>
        </div>
      </div>
    `;

    openModal(el.compareModal);

    if (canRadar) {
      state.activeRadarArgs = [effectiveRadarCols, models, stats];
      requestAnimationFrame(() => {
        const canvas = document.getElementById("radar-canvas");
        if (canvas) drawRadarChart(canvas, effectiveRadarCols, models, stats);
      });
    } else {
      state.activeRadarArgs = null;
    }
  }

  function closeCompareModal() {
    closeModal(el.compareModal, () => {
      state.activeRadarArgs = null;
    });
  }

  function drawRadarChart(canvas, cols, models, stats) {
    const dpr = window.devicePixelRatio || 1;
    const wrap = canvas.parentElement;
    const availW = wrap ? wrap.getBoundingClientRect().width - 20 : 326;
    const size = Math.round(Math.max(250, Math.min(326, availW || 326)));
    canvas.style.width = `${size}px`;
    canvas.style.height = `${size}px`;
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    const ctx = canvas.getContext("2d");
    ctx.scale(dpr, dpr);

    const isDark = document.documentElement.getAttribute("data-theme") === "dark";
    const gridColor = isDark ? "rgba(248,250,252,0.12)" : "rgba(15,23,42,0.1)";
    const labelColor = isDark ? "#94a3b8" : "#475569";
    const ringTextColor = isDark ? "rgba(148,163,184,0.55)" : "rgba(71,85,105,0.55)";

    const cx = size / 2;
    const cy = size / 2;
    const r = Math.round(size * 0.275);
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

      ctx.font = "500 9px ui-monospace, SFMono-Regular, Menlo, monospace";
      ctx.fillStyle = ringTextColor;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(String(ring * 25), cx + 4, cy - rr + 1);
    }

    ctx.font = '500 10.5px -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", sans-serif';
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

      const label = cols[i].label;
      const halfW = ctx.measureText(label).width / 2;
      let lx = cx + cos * (r + 22);
      const ly = cy + sin * (r + 17);
      ctx.textAlign = "center";
      lx = Math.max(halfW + 6, Math.min(size - halfW - 6, lx));
      ctx.fillText(label, lx, ly);
    }

    models.forEach((m, mi) => {
      const color = COMPARE_COLORS[mi % COMPARE_COLORS.length];
      ctx.beginPath();
      for (let i = 0; i < n; i++) {
        const col = cols[i];
        const val = m.scores?.[col.key];
        const norm = val != null ? Math.max(0.05, computeAbsoluteBarPercent(val, col, stats[col.key]) / 100) : 0.04;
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

  /* ========================================================================
     Sources Modal (Concise Telemetry)
     ======================================================================== */

  function openSourcesModal() {
    if (!state.data) return;
    const meta = state.data.meta;
    const hash = meta.contentHash ? meta.contentHash.slice(0, 8) : "—";
    const edgeApi = getConfiguredEdgeApi();

    el.sourcesModalBody.innerHTML = `
      <div class="source-list">
        <div class="source-card">
          <div class="source-card-head">
            <span class="source-card-title">SWR 同步</span>
            <span class="source-card-meta">${esc(state.swrSource || "Cache")} · ${esc(hash)}</span>
          </div>
          <p class="source-card-desc">更新于 ${esc(formatDateTimeLocal(meta.generatedAt))}${edgeApi ? ` · ${esc(edgeApi)}` : ""}</p>
          <div class="source-card-links">
            <a href="${REPO_URL}/actions" target="_blank" rel="noopener">Actions 日志 ↗</a>
          </div>
        </div>

        ${meta.sources
          .map(
            (s) => `
            <div class="source-card">
              <div class="source-card-head">
                <span class="source-card-title">${esc(s.name)}</span>
                <span class="source-card-meta">${esc(s.publishDate || Object.values(s.publishDates || {})[0] || "")}</span>
              </div>
              <p class="source-card-desc">${esc(s.description)}</p>
              <div class="source-card-links">
                <a href="${esc(s.url)}" target="_blank" rel="noopener">官网 ↗</a>
                <a href="${esc(s.datasetUrl)}" target="_blank" rel="noopener">数据集 ↗</a>
              </div>
            </div>
          `
          )
          .join("")}
      </div>
    `;
    openModal(el.sourcesModal);
  }

  function closeSourcesModal() {
    closeModal(el.sourcesModal);
  }

  /* ========================================================================
     High-DPI Desktop Image Export Controller
     ======================================================================== */

  const exportState = {
    type: "table",
    trackId: "aa_intelligence",
    limit: 20,
    scope: "current",
    paretoMode: "priceBlended",
    paretoScale: "log",
    theme: "current",
    lastCanvas: null,
    lastFilename: "ModelRank.png",
    previewUrl: null,
    renderToken: 0,
  };

  function getExporterHelpers() {
    return {
      getVendor,
      formatColValue,
      formatContext,
      formatNumber,
      computeAbsoluteBarPercent,
      niceLogTicks,
      niceLinearTicks,
      formatAxisTick,
    };
  }

  function resolveExportIsDark(themeChoice = "current") {
    if (themeChoice === "dark") return true;
    if (themeChoice === "light") return false;
    return document.documentElement.getAttribute("data-theme") === "dark";
  }

  function formatFileStamp() {
    const d = new Date(state.data?.meta?.generatedAt || Date.now());
    const pad = (x) => String(x).padStart(2, "0");
    return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
  }

  function sanitizeFilenamePart(str) {
    return String(str || "export").replace(/[\\/:*?"<>|\s]+/g, "_");
  }

  function buildTrackModelsForExport(track, useCurrentFilters) {
    const isSameTrack = track.id === state.trackId;
    const applyLive = useCurrentFilters && isSameTrack;

    let list = [...track.models];
    if (applyLive) {
      const q = state.search.trim().toLowerCase();
      list = list.filter((m) => {
        if (state.license === "open" && !m.isOpen) return false;
        if (state.license === "closed" && m.isOpen) return false;
        if (state.vendor !== "all" && m.vendor !== state.vendor) return false;
        if (q) {
          const v = getVendor(m.vendor);
          const hay = `${m.name} ${m.releaseName || ""} ${m.vendor} ${v.name} ${v.nameZh} ${m.license}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
    } else if (useCurrentFilters) {
      list = list.filter((m) => {
        if (state.license === "open" && !m.isOpen) return false;
        if (state.license === "closed" && m.isOpen) return false;
        if (state.vendor !== "all" && m.vendor !== state.vendor) return false;
        return true;
      });
    }

    const primary = track.columns[0];
    const sortKey = applyLive ? state.sortKey : primary.key;
    const sortDir = applyLive ? state.sortDir : primary.lowerIsBetter ? "asc" : "desc";
    const dir = sortDir === "asc" ? 1 : -1;

    list.sort((a, b) => {
      const va = sortKey === "votes" ? a.votes : a.scores?.[sortKey];
      const vb = sortKey === "votes" ? b.votes : b.scores?.[sortKey];
      const aMissing = va == null || Number.isNaN(va);
      const bMissing = vb == null || Number.isNaN(vb);
      if (aMissing && bMissing) return a.rank - b.rank;
      if (aMissing) return 1;
      if (bMissing) return -1;
      if (va === vb) return a.rank - b.rank;
      return (va - vb) * dir;
    });

    const dedupOn = track.supportsReleaseDedup && (useCurrentFilters ? state.dedupRelease : true);
    if (dedupOn) {
      const seenRel = new Set();
      list = list.filter((m) => {
        const rk = m.releaseSlug || m.name;
        if (seenRel.has(rk)) return false;
        seenRel.add(rk);
        return true;
      });
    }

    if (useCurrentFilters && state.flagshipOnly) {
      const seen = new Set();
      list = list.filter((m) => {
        if (seen.has(m.vendor)) return false;
        seen.add(m.vendor);
        return true;
      });
    }

    return { list, sortKey, sortDir, dedupOn };
  }

  function buildExportTags(track, opts) {
    const { sortKey, sortDir, dedupOn, useCurrentFilters, limit, totalMatched, isParetoOnly } = opts;
    const tags = [];
    const activeCol = track.columns.find((c) => c.key === sortKey) || track.columns[0];
    tags.push({
      text: `${sortKey === "votes" ? "Votes" : activeCol.label} ${sortDir === "desc" ? "↓" : "↑"}`,
      accent: true,
    });
    if (limit != null) {
      tags.push({ text: `Top ${Math.min(limit, totalMatched)} / ${totalMatched}` });
    }
    if (dedupOn) tags.push({ text: "去重" });
    if (useCurrentFilters) {
      if (state.license === "open") tags.push({ text: "Open" });
      else if (state.license === "closed") tags.push({ text: "Proprietary" });
      if (state.vendor !== "all") tags.push({ text: getVendor(state.vendor).name });
      if (state.flagshipOnly) tags.push({ text: "各厂最强" });
      if (isParetoOnly) tags.push({ text: "Pareto" });
      if (state.search.trim() && track.id === state.trackId) {
        tags.push({ text: state.search.trim() });
      }
    }
    return tags;
  }

  function resolveParetoTrackForExport(selectedTrackId) {
    const chosen = state.data?.tracks?.[selectedTrackId];
    if (chosen && supportsPareto(chosen)) return chosen;
    return state.data?.tracks?.aa_pareto || state.data?.tracks?.aa_intelligence || getActiveTrack();
  }

  async function buildCompareExportCanvas(themeChoice = "current") {
    const exporter = window.ModelRankExporter;
    if (!exporter) throw new Error("导出模块未就绪");
    const track = getActiveTrack();
    const models = state.compareIds
      .map((id) => track.models.find((m) => m.id === id))
      .filter(Boolean);
    if (models.length < 2) throw new Error("请至少选 2 款模型");

    const stats = computeColumnStats(track);
    const dedupOn = Boolean(track.supportsReleaseDedup && state.dedupRelease);
    const trackRankMap = computeTrackRankMap(track, dedupOn);
    const cols = track.columns;
    const radarCols = cols.filter((c) => !c.lowerIsBetter && c.format !== "speed");
    const effectiveRadarCols = radarCols.length >= 3 ? radarCols.slice(0, 7) : cols.slice(0, 7);
    const srcMeta = state.data.meta.sources.find((s) => s.id === track.source);

    const canvas = await exporter.renderCompareCanvas({
      track,
      models,
      radarCols: effectiveRadarCols,
      stats,
      displayRankMap: trackRankMap,
      isDark: resolveExportIsDark(themeChoice),
      headerInfo: {
        title: `AI模型多维对比 · ${track.shortName}`,
        sourceName: srcMeta?.name || track.source,
        syncedAt: formatDateTimeLocal(state.data.meta.generatedAt),
        tags: [{ text: `${models.length} Models`, accent: true }],
      },
      helpers: getExporterHelpers(),
    });

    const filename = `ModelRank_Compare_${sanitizeFilenamePart(track.shortName)}_${formatFileStamp()}.png`;
    return { canvas, filename };
  }

  async function buildCurrentExportCanvas() {
    const exporter = window.ModelRankExporter;
    if (!exporter) throw new Error("导出模块未就绪");

    if (exportState.type === "compare") {
      return await buildCompareExportCanvas(exportState.theme);
    }

    const isDark = resolveExportIsDark(exportState.theme);
    const useCurrent = exportState.scope === "current";
    const track =
      exportState.type === "pareto" || exportState.type === "combined"
        ? resolveParetoTrackForExport(exportState.trackId)
        : state.data.tracks[exportState.trackId] || getActiveTrack();

    const { list: baseList, sortKey, sortDir, dedupOn } = buildTrackModelsForExport(track, useCurrent);
    const paretoMode = exportState.paretoMode || getActiveParetoModeKey(track);
    const pareto = supportsPareto(track) ? computeParetoFrontier(baseList, paretoMode) : null;
    const applyParetoOnly = useCurrent && state.paretoOnly && pareto && track.id === state.trackId;
    const fullList = applyParetoOnly ? baseList.filter((m) => pareto.frontierSet.has(m.id)) : baseList;
    const sliced = fullList.slice(0, exportState.limit);
    const globalStats = computeColumnStats(track, getGlobalTierBaseline(track));
    const hasVotes = track.models.some((m) => m.votes != null);
    const srcMeta = state.data.meta.sources.find((s) => s.id === track.source);

    const titleMap = {
      table: `AI模型排行榜 · ${track.name}`,
      pareto: `AI模型排行榜 · Pareto Frontier`,
      combined: `AI模型排行榜 · Pareto Frontier`,
    };

    const tags = buildExportTags(track, {
      sortKey,
      sortDir,
      dedupOn,
      useCurrentFilters: useCurrent,
      limit: exportState.type === "pareto" ? null : exportState.limit,
      totalMatched: fullList.length,
      isParetoOnly: applyParetoOnly,
    });
    if (exportState.type === "pareto" || exportState.type === "combined") {
      const cfg = PARETO_MODES[paretoMode] || PARETO_MODES.priceBlended;
      tags.splice(1, 0, {
        text: `${cfg.shortLabel} (${exportState.paretoScale === "log" ? "Log" : "Linear"})`,
        accent: false,
      });
    }

    const canvas = await exporter.renderReportCanvas({
      mode: exportState.type,
      track,
      models: sliced,
      globalStats,
      pareto,
      paretoScale: exportState.paretoScale,
      paretoOnly: applyParetoOnly,
      sortKey,
      sortDir,
      hasVotes,
      isDark,
      headerInfo: {
        title: titleMap[exportState.type] || `AI模型排行榜 · ${track.name}`,
        sourceName: srcMeta?.name || track.source,
        syncedAt: formatDateTimeLocal(state.data.meta.generatedAt),
        tags,
      },
      helpers: getExporterHelpers(),
    });

    const suffix =
      exportState.type === "pareto"
        ? `Pareto_${sanitizeFilenamePart((PARETO_MODES[paretoMode] || PARETO_MODES.priceBlended).shortLabel)}`
        : exportState.type === "combined"
          ? `Pareto_Top${sliced.length}`
          : `${sanitizeFilenamePart(track.shortName)}_Top${sliced.length}`;

    return { canvas, filename: `ModelRank_${suffix}_${formatFileStamp()}.png` };
  }

  function syncExportFormVisibility() {
    const t = exportState.type;
    const canCompare = state.compareIds.length >= 2;
    const cmpBtn = el.exportTypeGrid?.querySelector('[data-export-type="compare"]');
    if (cmpBtn) {
      cmpBtn.disabled = !canCompare;
      if (el.exportCompareHint) {
        el.exportCompareHint.textContent = canCompare ? `已选 ${state.compareIds.length} 款` : "≥2 款";
      }
    }

    el.exportTypeGrid?.querySelectorAll(".export-type-card").forEach((btn) => {
      btn.classList.toggle("is-selected", btn.getAttribute("data-export-type") === t);
    });

    el.exportThemeSeg?.querySelectorAll(".seg-btn").forEach((btn) => {
      btn.classList.toggle("is-active", btn.getAttribute("data-export-theme") === exportState.theme);
    });
    syncTabIndicator(el.exportThemeSeg);

    const isCompare = t === "compare";
    const showTrack = t === "table";
    const showTableOpts = t === "table" || t === "combined";
    const showParetoOpts = t === "pareto" || t === "combined";

    if (el.exportTrackField) el.exportTrackField.style.display = showTrack ? "flex" : "none";
    if (el.exportTableOpts) el.exportTableOpts.style.display = showTableOpts ? "grid" : "none";
    if (el.exportParetoOpts) el.exportParetoOpts.style.display = showParetoOpts ? "grid" : "none";
    if (el.exportLimitSelect) el.exportLimitSelect.value = String(exportState.limit);
    if (el.exportScopeSelect) el.exportScopeSelect.value = exportState.scope;
    if (el.exportParetoMode) el.exportParetoMode.value = exportState.paretoMode;
    if (el.exportParetoScale) el.exportParetoScale.value = exportState.paretoScale;

    if (isCompare && !canCompare) {
      exportState.type = "table";
      syncExportFormVisibility();
    }
  }

  async function refreshExportPreview() {
    if (!state.data || el.exportModal.hidden) return;
    const token = ++exportState.renderToken;
    el.exportPreviewLoading.style.display = "block";
    el.exportPreviewLoading.textContent = "生成中…";
    el.exportPreviewImg.style.display = "none";
    el.exportPreviewMeta.textContent = "…";
    el.btnExportDownload.disabled = true;
    el.btnExportCopy.disabled = true;

    try {
      const { canvas, filename } = await buildCurrentExportCanvas();
      if (token !== exportState.renderToken) return;

      const blob = await window.ModelRankExporter.canvasToBlob(canvas);
      if (token !== exportState.renderToken) return;

      if (exportState.previewUrl) URL.revokeObjectURL(exportState.previewUrl);
      exportState.previewUrl = URL.createObjectURL(blob);
      exportState.lastCanvas = canvas;
      exportState.lastFilename = filename;

      el.exportPreviewImg.src = exportState.previewUrl;
      el.exportPreviewImg.style.display = "block";
      el.exportPreviewLoading.style.display = "none";
      const kb = Math.round(blob.size / 1024);
      el.exportPreviewMeta.textContent = `${canvas.width}×${canvas.height} · ${kb} KB`;
      el.btnExportDownload.disabled = false;
      el.btnExportCopy.disabled = false;
    } catch (err) {
      if (token !== exportState.renderToken) return;
      el.exportPreviewLoading.textContent = `生成失败：${err.message}`;
      el.exportPreviewMeta.textContent = "Error";
    }
  }

  function openExportModal(presetType = null) {
    if (!state.data) return;
    const order = state.data.meta.trackOrder || Object.keys(state.data.tracks);
    el.exportTrackSelect.innerHTML = order
      .filter((id) => state.data.tracks[id])
      .map((id) => {
        const t = state.data.tracks[id];
        return `<option value="${esc(id)}">${esc(t.name)}</option>`;
      })
      .join("");

    const active = getActiveTrack();
    exportState.trackId = active.id;
    exportState.paretoMode = state.paretoMode;
    exportState.paretoScale = state.paretoScale;
    exportState.scope = "current";
    exportState.type = presetType || (active.isParetoTrack ? "combined" : "table");
    el.exportTrackSelect.value = exportState.trackId;

    openModal(el.exportModal);
    syncExportFormVisibility();
    requestAnimationFrame(() => syncTabIndicator(el.exportThemeSeg, true));
    refreshExportPreview();
  }

  function closeExportModal() {
    exportState.renderToken++;
    closeModal(el.exportModal, () => {
      if (exportState.previewUrl) {
        URL.revokeObjectURL(exportState.previewUrl);
        exportState.previewUrl = null;
      }
    });
  }

  async function handleDirectCompareExport() {
    if (!state.data || state.compareIds.length < 2) {
      showToast("请至少选 2 款模型", "info");
      return;
    }
    const btn = el.btnExportCompare;
    const sp = btn?.querySelector("span");
    if (btn) btn.disabled = true;
    if (sp) sp.textContent = "…";
    try {
      const { canvas, filename } = await buildCompareExportCanvas("current");
      await window.ModelRankExporter.downloadCanvas(canvas, filename);
      showToast("已导出对比图", "success");
    } catch (err) {
      showToast(`导出失败：${err.message}`, "error");
    } finally {
      if (btn) btn.disabled = false;
      if (sp) sp.textContent = "导出";
    }
  }

  /* ========================================================================
     Navigation & Event Wiring
     ======================================================================== */

  function switchTrack(trackId) {
    if (!state.data?.tracks?.[trackId]) return;
    state.trackId = trackId;
    state.navGroup = getNavGroupForTrack(trackId);
    state.lastTrackByGroup[state.navGroup] = trackId;
    const primary = state.data.tracks[trackId].columns[0];
    state.sortKey = primary.key;
    state.sortDir = primary.lowerIsBetter ? "asc" : "desc";
    state.visibleCount = PAGE_STEP;
    state.compareIds = [];
    history.replaceState(null, "", `#${trackId}`);
    renderAll(false);
    updateSyncStatus();
  }

  function switchNavGroup(group) {
    if (!state.data) return;
    const ids = getNavGroupTracks(group);
    if (!ids.length) return;
    const preferred = state.lastTrackByGroup[group];
    const target = ids.includes(preferred) ? preferred : ids[0];
    if (target) switchTrack(target);
  }

  function bindEvents() {
    // 3-state single icon theme toggle
    el.themeToggleBtn?.addEventListener("click", () => {
      const next = THEME_MODES[(THEME_MODES.indexOf(currentThemeMode) + 1) % THEME_MODES.length];
      applyThemeMode(next, true);
      showToast(THEME_LABELS[next], "info");
      if (!el.exportModal.hidden && exportState.theme === "current") {
        refreshExportPreview();
      }
    });

    el.btnExport?.addEventListener("click", () => openExportModal());
    el.btnRefresh?.addEventListener("click", () => revalidateSwr({ force: true, silent: false }));
    el.btnSources?.addEventListener("click", openSourcesModal);

    // Primary 3-pill nav
    el.primaryNav?.addEventListener("click", (e) => {
      const btn = e.target.closest(".nav-tab[data-nav]");
      if (!btn) return;
      switchNavGroup(btn.dataset.nav);
    });

    // Sub-track sliding pill strip
    el.subtrackSeg?.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-track]");
      if (!btn) return;
      switchTrack(btn.getAttribute("data-track"));
    });

    // Search
    el.searchInput?.addEventListener("input", () => {
      state.search = el.searchInput.value;
      el.searchClear.hidden = state.search.length === 0;
      state.visibleCount = PAGE_STEP;
      renderTable();
    });

    el.searchClear?.addEventListener("click", () => {
      state.search = "";
      el.searchInput.value = "";
      el.searchClear.hidden = true;
      renderTable();
      el.searchInput.focus();
    });

    // Mobile filter drawer toggle
    el.btnMobileFilter?.addEventListener("click", () => {
      const open = el.toolbar.classList.toggle("filters-open");
      el.btnMobileFilter.setAttribute("aria-expanded", String(open));
      if (open) {
        requestAnimationFrame(() => syncTabIndicator(el.licenseSeg, true));
      }
    });

    // License segmented control
    el.licenseSeg?.addEventListener("click", (e) => {
      const btn = e.target.closest(".seg-btn[data-license]");
      if (!btn) return;
      el.licenseSeg.querySelectorAll(".seg-btn").forEach((b) => b.classList.remove("is-active"));
      btn.classList.add("is-active");
      syncTabIndicator(el.licenseSeg);
      state.license = btn.getAttribute("data-license");
      state.visibleCount = PAGE_STEP;
      renderVendorControls();
      renderTable();
    });

    el.vendorSelect?.addEventListener("change", () => {
      state.vendor = el.vendorSelect.value;
      state.visibleCount = PAGE_STEP;
      renderVendorControls();
      renderTable();
    });

    el.vendorRibbon?.addEventListener("click", (e) => {
      const toggle = e.target.closest("[data-toggle-vendors]");
      if (toggle) {
        state.vendorRibbonExpanded = !state.vendorRibbonExpanded;
        renderVendorControls();
        return;
      }
      const chip = e.target.closest("[data-vendor]");
      if (!chip) return;
      state.vendor = chip.getAttribute("data-vendor");
      state.visibleCount = PAGE_STEP;
      renderVendorControls();
      renderTable();
    });

    el.paretoOnly?.addEventListener("change", () => {
      state.paretoOnly = el.paretoOnly.checked;
      el.paretoOnlyWrap.classList.toggle("is-active", state.paretoOnly);
      state.visibleCount = PAGE_STEP;
      renderTable();
    });

    el.dedupRelease?.addEventListener("change", () => {
      state.dedupRelease = el.dedupRelease.checked;
      el.dedupReleaseWrap.classList.toggle("is-active", state.dedupRelease);
      state.visibleCount = PAGE_STEP;
      renderVendorControls();
      renderTable();
    });

    el.flagshipOnly?.addEventListener("change", () => {
      state.flagshipOnly = el.flagshipOnly.checked;
      el.flagshipWrap.classList.toggle("is-active", state.flagshipOnly);
      state.visibleCount = PAGE_STEP;
      renderTable();
    });

    // Table sorting & row clicks
    el.tableHead?.addEventListener("click", (e) => {
      const th = e.target.closest("th.sortable");
      if (!th) return;
      const key = th.getAttribute("data-sort");
      const col = getActiveTrack().columns.find((c) => c.key === key);
      if (state.sortKey === key) {
        state.sortDir = state.sortDir === "desc" ? "asc" : "desc";
      } else {
        state.sortKey = key;
        state.sortDir = col?.lowerIsBetter ? "asc" : "desc";
      }
      renderTable();
    });

    el.tableBody?.addEventListener("click", (e) => {
      const cb = e.target.closest(".compare-checkbox");
      if (cb) {
        e.stopPropagation();
        toggleCompare(cb.getAttribute("data-compare-id"));
        return;
      }
      const tr = e.target.closest("tr[data-model-id]");
      if (!tr) return;
      const modelId = tr.getAttribute("data-model-id");
      if (e.target.closest(".vendor-icon-box") && window.matchMedia && window.matchMedia("(max-width: 640px)").matches) {
        e.stopPropagation();
        toggleCompare(modelId);
        return;
      }
      openModelDrawer(modelId);
    });

    el.drawerClose?.addEventListener("click", closeDrawer);
    el.drawerBackdrop?.addEventListener("click", closeDrawer);

    // Compare dock & modal
    el.compareDockChips?.addEventListener("click", (e) => {
      const rm = e.target.closest("[data-remove-compare]");
      if (!rm) return;
      toggleCompare(rm.getAttribute("data-remove-compare"));
    });
    el.btnClearCompare?.addEventListener("click", () => {
      state.compareIds = [];
      renderTable();
      renderCompareDock();
    });
    el.btnOpenCompare?.addEventListener("click", openCompareModal);
    el.btnExportCompare?.addEventListener("click", handleDirectCompareExport);
    el.compareModalClose?.addEventListener("click", closeCompareModal);
    el.compareModal?.addEventListener("click", (e) => {
      if (e.target === el.compareModal) closeCompareModal();
    });

    // Export modal
    el.exportModalClose?.addEventListener("click", closeExportModal);
    el.exportModal?.addEventListener("click", (e) => {
      if (e.target === el.exportModal) closeExportModal();
    });

    el.exportTypeGrid?.addEventListener("click", (e) => {
      const btn = e.target.closest(".export-type-card[data-export-type]");
      if (!btn || btn.disabled) return;
      exportState.type = btn.getAttribute("data-export-type");
      syncExportFormVisibility();
      refreshExportPreview();
    });

    el.exportTrackSelect?.addEventListener("change", () => {
      exportState.trackId = el.exportTrackSelect.value;
      refreshExportPreview();
    });
    el.exportLimitSelect?.addEventListener("change", () => {
      exportState.limit = Number(el.exportLimitSelect.value) || 20;
      refreshExportPreview();
    });
    el.exportScopeSelect?.addEventListener("change", () => {
      exportState.scope = el.exportScopeSelect.value;
      refreshExportPreview();
    });
    el.exportParetoMode?.addEventListener("change", () => {
      exportState.paretoMode = el.exportParetoMode.value;
      exportState.paretoScale = PARETO_MODES[exportState.paretoMode]?.defaultScale || "log";
      if (el.exportParetoScale) el.exportParetoScale.value = exportState.paretoScale;
      refreshExportPreview();
    });
    el.exportParetoScale?.addEventListener("change", () => {
      exportState.paretoScale = el.exportParetoScale.value;
      refreshExportPreview();
    });
    el.exportThemeSeg?.addEventListener("click", (e) => {
      const btn = e.target.closest(".seg-btn[data-export-theme]");
      if (!btn) return;
      exportState.theme = btn.getAttribute("data-export-theme");
      syncExportFormVisibility();
      refreshExportPreview();
    });

    el.btnExportDownload?.addEventListener("click", async () => {
      try {
        const canvas = exportState.lastCanvas || (await buildCurrentExportCanvas()).canvas;
        await window.ModelRankExporter.downloadCanvas(canvas, exportState.lastFilename);
        showToast("已保存 PNG", "success");
      } catch (err) {
        showToast(`导出失败：${err.message}`, "error");
      }
    });

    el.btnExportCopy?.addEventListener("click", async () => {
      try {
        const canvas = exportState.lastCanvas || (await buildCurrentExportCanvas()).canvas;
        const res = await window.ModelRankExporter.copyCanvasToClipboard(canvas);
        showToast(res.ok ? "已复制图片" : res.reason || "复制失败", res.ok ? "success" : "error");
      } catch (err) {
        showToast(`复制失败：${err.message}`, "error");
      }
    });

    // Sources modal
    el.sourcesModalClose?.addEventListener("click", closeSourcesModal);
    el.sourcesModal?.addEventListener("click", (e) => {
      if (e.target === el.sourcesModal) closeSourcesModal();
    });

    // Resize sync for sliding indicators + Pareto + Radar
    let resizeTimer = null;
    window.addEventListener("resize", () => {
      syncAllVisibleIndicators(true);
      if (!state.data) return;
      const needPareto = getActiveTrack().isParetoTrack;
      const needRadar = !el.compareModal.hidden && state.activeRadarArgs;
      if (!needPareto && !needRadar) return;
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        if (needPareto) renderTable();
        if (needRadar) {
          const canvas = document.getElementById("radar-canvas");
          if (canvas) drawRadarChart(canvas, ...state.activeRadarArgs);
        }
      }, 120);
    });

    // Android hardware Back button hook
    window.ModelRankHandleBack = () => {
      if (!el.exportModal.hidden) {
        closeExportModal();
        return true;
      }
      if (!el.compareModal.hidden) {
        closeCompareModal();
        return true;
      }
      if (!el.sourcesModal.hidden) {
        closeSourcesModal();
        return true;
      }
      if (el.detailDrawer.classList.contains("open")) {
        closeDrawer();
        return true;
      }
      if (el.toolbar.classList.contains("filters-open")) {
        el.toolbar.classList.remove("filters-open");
        el.btnMobileFilter?.setAttribute("aria-expanded", "false");
        return true;
      }
      return false;
    };

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        closeDrawer();
        closeCompareModal();
        closeExportModal();
        closeSourcesModal();
      }
    });

    window.addEventListener("hashchange", () => {
      const hashTrack = location.hash.replace(/^#/, "");
      if (hashTrack && state.data?.tracks?.[hashTrack] && hashTrack !== state.trackId) {
        switchTrack(hashTrack);
      }
    });

    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") {
        revalidateSwr({ force: false, silent: true });
      }
    });

    window.addEventListener("online", () => {
      revalidateSwr({ force: false, silent: true });
    });
  }

  async function boot() {
    initTheme();
    bindEvents();
    requestAnimationFrame(() => syncAllVisibleIndicators(true));

    if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) {
      navigator.serviceWorker.register("./sw.js").catch(() => {});
    }

    const cached = readSwrCache();
    if (cached) {
      applyPayload(cached);
    }

    await revalidateSwr({ force: false, silent: Boolean(cached) });

    if (!state.data) {
      el.tableBody.innerHTML = `<tr><td colspan="12" class="empty-state">加载失败，请点击右上角刷新</td></tr>`;
    }

    state.statusTimer = setInterval(updateSyncStatus, 60_000);
  }

  boot();
})();
