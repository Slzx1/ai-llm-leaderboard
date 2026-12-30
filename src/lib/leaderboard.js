export const LOCAL_DATA_URL = "data/leaderboard.json";
export const REMOTE_CDN_URL = "https://raw.githubusercontent.com/Slzx1/ai-llm-leaderboard/main/data/leaderboard.json";
export const SWR_CACHE_KEY = "modelrank_swr_cache_v3";
export const SWR_EDGE_KEY = "modelrank_edge_api_url";
export const SWR_DEDUP_MS = 5 * 60 * 1000;
export const REPO_URL = "https://github.com/Slzx1/ai-llm-leaderboard";
export const COMPARE_COLORS = ["#1d4ed8", "#059669", "#d97706", "#dc2626"];
export const PAGE_STEP = 50;

export const PARETO_MODES = {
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

export function safeStorageGet(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function safeStorageSet(key, val) {
  try {
    localStorage.setItem(key, val);
  } catch {}
}

export function isValidPayload(json) {
  if (!json || typeof json !== "object" || !json.tracks || typeof json.tracks !== "object") return false;
  return Object.values(json.tracks).some(
    (t) => t && Array.isArray(t.columns) && t.columns.length > 0 && Array.isArray(t.models) && t.models.length > 0
  );
}

export function getNavGroupForTrack(trackId, dataObj) {
  const t = dataObj?.tracks?.[trackId];
  if (t?.isParetoTrack || trackId === "aa_pareto") return "pareto";
  if (t?.source === "lmarena" || String(trackId).startsWith("lmarena_")) return "arena";
  return "index";
}

export function getNavGroupTracks(group, dataObj) {
  if (!dataObj?.tracks) return [];
  const order =
    Array.isArray(dataObj.meta?.trackOrder) && dataObj.meta.trackOrder.length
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

export function getVendor(dataObj, vendorId) {
  const v = dataObj?.vendors?.[vendorId];
  if (v) return v;
  return {
    id: vendorId || "unknown",
    name: vendorId ? vendorId.toUpperCase() : "Unknown",
    nameZh: vendorId || "Unknown",
    icon: "",
    mono: false,
  };
}

export function formatNumber(n) {
  if (n == null || Number.isNaN(n)) return "—";
  return Number(n).toLocaleString("zh-CN");
}

export function formatColValue(val, col) {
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

export function getNumberFlowProps(col) {
  const fmt = col?.format || "index";
  switch (fmt) {
    case "pct":
      return { format: { minimumFractionDigits: 1, maximumFractionDigits: 1 }, suffix: "%" };
    case "elo":
    case "speed":
      return { format: { maximumFractionDigits: 0 } };
    case "sec":
      return { format: { minimumFractionDigits: 2, maximumFractionDigits: 2 }, suffix: "s" };
    case "usd":
    case "usdTask":
      return { format: { minimumFractionDigits: 0, maximumFractionDigits: 2 }, prefix: "$" };
    case "index":
    default:
      return { format: { minimumFractionDigits: 1, maximumFractionDigits: 1 } };
  }
}

export function formatContext(ctx) {
  if (!ctx) return "—";
  if (ctx >= 1_000_000) {
    return `${(ctx / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  }
  if (ctx >= 1_000) return `${Math.round(ctx / 1_000)}K`;
  return String(ctx);
}

export function formatDateTimeLocal(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const pad = (x) => String(x).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function formatShortRelativeTime(iso) {
  if (!iso) return "—";
  const diffMin = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60000));
  if (diffMin < 1) return "刚刚";
  if (diffMin < 60) return `${diffMin}m`;
  const hrs = Math.floor(diffMin / 60);
  if (hrs < 24) return `${hrs}h`;
  return `${Math.floor(hrs / 24)}d`;
}

export function shortCompareName(name) {
  let s = String(name || "").trim();
  s = s.replace(/\s*\((?:max|xhigh|high|medium|low|minimal|adaptive|non-reasoning|reasoning)\)\s*$/i, "").trim();
  s = s.replace(/^(?:Claude|Gemini|DeepSeek|Kimi|Qwen|Mistral|Llama|Grok)\s+(?=[A-Za-z0-9])/i, (match, _off, full) => {
    const rest = full.slice(match.length);
    return rest.length >= 4 ? "" : match;
  });
  return s.length > 14 ? `${s.slice(0, 13)}…` : s;
}

export function supportsPareto(track) {
  return Boolean(track && (track.id === "aa_intelligence" || track.isParetoTrack));
}

export function getModelParetoVal(model, key) {
  if (model.scores && model.scores[key] != null) return Number(model.scores[key]);
  if (model[key] != null) return Number(model[key]);
  return null;
}

export function computeParetoFrontier(models, modeKey) {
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

export function niceLogTicks(minVal, maxVal) {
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

export function niceLinearTicks(minVal, maxVal, count = 5) {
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

export function formatAxisTick(val, fmt) {
  if (fmt === "usd" || fmt === "usdTask") {
    if (val >= 10) return `$${Math.round(val)}`;
    if (val >= 1) return `$${Number(val.toFixed(1))}`;
    return `$${Number(val.toFixed(2))}`;
  }
  return `${Math.round(val)}`;
}

export function computeColumnStats(track, modelsSubset) {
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

export function computeAbsoluteBarPercent(val, col, globalStats) {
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

export function getGlobalTierBaseline(track, dedupRelease) {
  if (!track.supportsReleaseDedup || !dedupRelease) return track.models;
  const seen = new Set();
  return track.models.filter((m) => {
    const rk = m.releaseSlug || m.name;
    if (seen.has(rk)) return false;
    seen.add(rk);
    return true;
  });
}

export function computeTrackRankMap(track, dedupOn = false) {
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

export function formatCanonicalRank(model, rankMap) {
  const r = rankMap.get(model.id);
  return r != null ? `#${r}` : `#${model.rank}`;
}

export function filterAndSortModels(track, dataObj, opts) {
  const { search, license, vendor, sortKey, sortDir, dedupRelease, flagshipOnly } = opts;
  const q = (search || "").trim().toLowerCase();

  let list = track.models.filter((m) => {
    if (license === "open" && !m.isOpen) return false;
    if (license === "closed" && m.isOpen) return false;
    if (vendor !== "all" && m.vendor !== vendor) return false;
    if (q) {
      const v = getVendor(dataObj, m.vendor);
      const hay = `${m.name} ${m.releaseName || ""} ${m.vendor} ${v.name} ${v.nameZh} ${m.license}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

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

  if (track.supportsReleaseDedup && dedupRelease) {
    const seenRel = new Set();
    list = list.filter((m) => {
      const rk = m.releaseSlug || m.name;
      if (seenRel.has(rk)) return false;
      seenRel.add(rk);
      return true;
    });
  }

  if (flagshipOnly) {
    const seen = new Set();
    list = list.filter((m) => {
      if (seen.has(m.vendor)) return false;
      seen.add(m.vendor);
      return true;
    });
  }

  return list;
}

export function getConfiguredEdgeApi() {
  const param = new URLSearchParams(location.search).get("api");
  if (param && /^https?:\/\//i.test(param)) {
    safeStorageSet(SWR_EDGE_KEY, param);
    return param;
  }
  return safeStorageGet(SWR_EDGE_KEY) || "";
}

export function readSwrCache() {
  try {
    const raw = safeStorageGet(SWR_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (isValidPayload(parsed)) return parsed;
  } catch {}
  return null;
}

export function writeSwrCache(json) {
  try {
    safeStorageSet(SWR_CACHE_KEY, JSON.stringify(json));
  } catch {}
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

export async function fetchFromBestEndpoint(force = false) {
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

export function sanitizeFilenamePart(str) {
  return String(str || "export").replace(/[\\/:*?"<>|\s]+/g, "_");
}

export function formatFileStamp(iso) {
  const d = new Date(iso || Date.now());
  const pad = (x) => String(x).padStart(2, "0");
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
}
