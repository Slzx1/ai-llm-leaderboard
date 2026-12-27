#!/usr/bin/env python3
"""
Automated multi-dimensional AI LLM Leaderboard fetcher (Resilient & Self-Adapting).

Primary Source:
1. Artificial Analysis (https://artificialanalysis.ai/leaderboards/models)
   - Multi-strategy SSR/JSON extractor resilient to Next.js chunk & key-name changes
   - Auto-resolves latest versioned benchmark keys (e.g. FrontierCode 2.0, Terminal-Bench 4.1, CritPt v2)
   - Auto-prunes retired zero-coverage columns and backfills newly introduced high-coverage benchmarks
   - Auto-downloads official vendor logos for newly added labs

Complementary Source:
2. LMArena Official HuggingFace Dataset (lmarena-ai/leaderboard-dataset)
   - Multi-alias Parquet column reader + empty-category auto-pruning
   - Preserves last-known-good tracks if any individual upstream endpoint has a transient outage
"""

import hashlib
import io
import json
import math
import os
import re
import sys
import time
import urllib.request
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path

import pyarrow as pa
import pyarrow.parquet as pq

pa.set_cpu_count(1)
pa.set_io_thread_count(1)

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"
DATA_DIR.mkdir(parents=True, exist_ok=True)
ICONS_DIR = ROOT / "assets" / "icons"
ICONS_DIR.mkdir(parents=True, exist_ok=True)
ICONS_MANIFEST_PATH = ICONS_DIR / "manifest.json"
OUT_PATH = DATA_DIR / "leaderboard.json"

HEADERS = {
    "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
}

VENDOR_METADATA = {
    "google": {"name": "Google", "nameZh": "谷歌", "country": "US"},
    "openai": {"name": "OpenAI", "nameZh": "OpenAI", "country": "US"},
    "anthropic": {"name": "Anthropic", "nameZh": "Anthropic", "country": "US"},
    "meta": {"name": "Meta", "nameZh": "Meta", "country": "US"},
    "deepseek": {"name": "DeepSeek", "nameZh": "深度求索", "country": "CN"},
    "xai": {"name": "xAI", "nameZh": "xAI (SpaceXAI)", "country": "US"},
    "alibaba": {"name": "Alibaba", "nameZh": "阿里巴巴 / 通义千问", "country": "CN"},
    "bytedance": {"name": "ByteDance", "nameZh": "字节跳动 / 豆包", "country": "CN"},
    "tencent": {"name": "Tencent", "nameZh": "腾讯 / 混元", "country": "CN"},
    "baidu": {"name": "Baidu", "nameZh": "百度 / 文心", "country": "CN"},
    "zai": {"name": "Z.ai (Zhipu)", "nameZh": "智谱 AI", "country": "CN"},
    "moonshot": {"name": "Moonshot AI (Kimi)", "nameZh": "月之暗面 / Kimi", "country": "CN"},
    "minimax": {"name": "MiniMax", "nameZh": "MiniMax", "country": "CN"},
    "stepfun": {"name": "StepFun", "nameZh": "阶跃星辰", "country": "CN"},
    "mistral": {"name": "Mistral AI", "nameZh": "Mistral AI", "country": "FR"},
    "cohere": {"name": "Cohere", "nameZh": "Cohere", "country": "CA"},
    "nvidia": {"name": "NVIDIA", "nameZh": "英伟达", "country": "US"},
    "microsoft": {"name": "Microsoft", "nameZh": "微软", "country": "US"},
    "amazon": {"name": "Amazon AWS", "nameZh": "亚马逊 AWS", "country": "US"},
    "ibm": {"name": "IBM", "nameZh": "IBM", "country": "US"},
    "xiaomi": {"name": "Xiaomi", "nameZh": "小米", "country": "CN"},
    "meituan": {"name": "Meituan (LongCat)", "nameZh": "美团 LongCat", "country": "CN"},
    "ant-group": {"name": "Ant Group", "nameZh": "蚂蚁集团 / InclusionAI", "country": "CN"},
    "allenai": {"name": "AllenAI (Ai2)", "nameZh": "艾伦人工智能研究所", "country": "US"},
    "upstage": {"name": "Upstage", "nameZh": "Upstage", "country": "KR"},
    "perplexity": {"name": "Perplexity", "nameZh": "Perplexity", "country": "US"},
    "reflection": {"name": "Reflection", "nameZh": "Reflection", "country": "US"},
    "inception-ai": {"name": "Inception", "nameZh": "Inception Labs", "country": "US"},
    "arcee-ai": {"name": "Arcee AI", "nameZh": "Arcee AI", "country": "US"},
    "poolside": {"name": "Poolside", "nameZh": "Poolside", "country": "US"},
    "kwaikat": {"name": "KwaiKAT", "nameZh": "快手 KwaiKAT", "country": "CN"},
    "thinky": {"name": "Thinking Machines", "nameZh": "Thinking Machines", "country": "US"},
    "synlan": {"name": "iFlytek Spark", "nameZh": "讯飞星火", "country": "CN"},
    "unisound": {"name": "Unisound", "nameZh": "云知声", "country": "CN"},
    "ai21": {"name": "AI21 Labs", "nameZh": "AI21 Labs", "country": "IL"},
    "lg": {"name": "LG AI Research", "nameZh": "LG AI 研究院", "country": "KR"},
    "liquidai": {"name": "Liquid AI", "nameZh": "Liquid AI", "country": "US"},
    "naver": {"name": "Naver", "nameZh": "Naver", "country": "KR"},
    "openbmb": {"name": "OpenBMB", "nameZh": "面壁智能 / OpenBMB", "country": "CN"},
    "nous": {"name": "Nous Research", "nameZh": "Nous Research", "country": "US"},
    "deepcogito": {"name": "Deep Cogito", "nameZh": "Deep Cogito", "country": "US"},
    "reka": {"name": "Reka AI", "nameZh": "Reka AI", "country": "US"},
    "tii": {"name": "TII UAE", "nameZh": "阿联酋 TII (Falcon)", "country": "AE"},
    "servicenow": {"name": "ServiceNow", "nameZh": "ServiceNow", "country": "US"},
    "sktelecom": {"name": "SK Telecom", "nameZh": "SK Telecom", "country": "KR"},
    "koreatelecom": {"name": "Korea Telecom", "nameZh": "韩国电信 KT", "country": "KR"},
    "chinamobile": {"name": "China Mobile", "nameZh": "中国移动九天", "country": "CN"},
    "sarvam": {"name": "Sarvam AI", "nameZh": "Sarvam AI", "country": "IN"},
    "primeintellect": {"name": "Prime Intellect", "nameZh": "Prime Intellect", "country": "US"},
    "swissai": {"name": "Swiss AI Initiative", "nameZh": "瑞士 AI 倡议", "country": "CH"},
    "nanbeige": {"name": "Nanbeige", "nameZh": "南北阁 Nanbeige", "country": "CN"},
    "shanghai-innovation-institute": {"name": "Shanghai Innovation Institute", "nameZh": "上海创智学院", "country": "CN"},
    "moss-ai": {"name": "MOSS AI", "nameZh": "MOSS AI", "country": "CN"},
    "subquadratic": {"name": "Subquadratic", "nameZh": "Subquadratic", "country": "US"},
}

ORG_ALIASES = {
    "google": "google",
    "openai": "openai",
    "anthropic": "anthropic",
    "meta": "meta",
    "deepseek": "deepseek",
    "xai": "xai",
    "spacexai": "xai",
    "alibaba": "alibaba",
    "bytedance": "bytedance",
    "bytedance seed": "bytedance",
    "tencent": "tencent",
    "baidu": "baidu",
    "zai": "zai",
    "z ai": "zai",
    "z.ai": "zai",
    "zhipu": "zai",
    "zhipu ai": "zai",
    "moonshot": "moonshot",
    "moonshot ai": "moonshot",
    "kimi": "moonshot",
    "minimax": "minimax",
    "stepfun": "stepfun",
    "mistral": "mistral",
    "mistral ai": "mistral",
    "cohere": "cohere",
    "nvidia": "nvidia",
    "microsoft": "microsoft",
    "microsoft-ai": "microsoft",
    "microsoft ai": "microsoft",
    "amazon": "amazon",
    "ibm": "ibm",
    "xiaomi": "xiaomi",
    "meituan": "meituan",
    "longcat": "meituan",
    "ant-group": "ant-group",
    "inclusionai": "ant-group",
    "allenai": "allenai",
    "allen institute for ai": "allenai",
    "upstage": "upstage",
    "perplexity": "perplexity",
    "reflection": "reflection",
    "inception": "inception-ai",
    "inception-ai": "inception-ai",
    "arcee ai": "arcee-ai",
    "arcee-ai": "arcee-ai",
    "poolside": "poolside",
    "kwaikat": "kwaikat",
    "thinky": "thinky",
    "thinking machines": "thinky",
    "ai21 labs": "ai21",
    "lg ai research": "lg",
    "liquid ai": "liquidai",
    "naver": "naver",
    "openbmb": "openbmb",
    "nous research": "nous",
    "deep cogito": "deepcogito",
    "reka ai": "reka",
    "tii uae": "tii",
    "servicenow": "servicenow",
    "sk telecom": "sktelecom",
    "korea telecom": "koreatelecom",
    "china mobile": "chinamobile",
    "sarvam": "sarvam",
    "prime intellect": "primeintellect",
    "swiss ai initiative": "swissai",
    "nanbeige": "nanbeige",
}

MONO_SLUGS = {
    "openai", "anthropic", "xai", "zai", "moonshot", "ibm", "inception-ai",
    "kwaikat", "thinky", "ai21", "liquidai", "primeintellect", "reka",
    "tii", "servicenow", "trillion-labs", "apodex", "celeris", "motif-technologies",
}


def fetch_bytes(url: str, timeout: int = 35, retries: int = 3) -> bytes:
    """Fetch URL with retry & exponential backoff for transient network/upstream errors."""
    last_err = None
    for attempt in range(retries):
        try:
            req = urllib.request.Request(url, headers=HEADERS)
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                return resp.read()
        except Exception as e:
            last_err = e
            if attempt < retries - 1:
                time.sleep(1.2 * (2 ** attempt))
    raise last_err


def safe_round(val, digits=1):
    if val is None:
        return None
    try:
        f = float(val)
        if math.isnan(f) or math.isinf(f):
            return None
        return round(f, digits)
    except (TypeError, ValueError):
        return None


def pick_field(obj: dict, *paths, default=None):
    """Safely read the first non-None value across dot-separated alias paths."""
    if not isinstance(obj, dict):
        return default
    for path in paths:
        cur = obj
        found = True
        for part in path.split("."):
            if isinstance(cur, dict) and part in cur:
                cur = cur[part]
            else:
                found = False
                break
        if found and cur is not None:
            return cur
    return default


def normalize_org(org: str) -> str:
    if not org:
        return "unknown"
    key = str(org).strip().lower()
    if key in ORG_ALIASES:
        return ORG_ALIASES[key]
    return re.sub(r"[^a-z0-9]+", "-", key).strip("-") or "unknown"


def is_open_license(lic: str) -> bool:
    if not lic:
        return False
    low = str(lic).lower().strip()
    return low not in ("proprietary", "unknown", "api", "closed", "commercial")


def humanize_benchmark_key(key: str) -> str:
    """Convert an unknown upstream benchmark slug into a readable official-style label."""
    parts = re.split(r"[-_]+", key.strip())
    out = []
    for p in parts:
        if not p:
            continue
        low = p.lower()
        if low in ("aa", "hle", "ocr", "gdp", "pdf", "tb", "if", "ai", "swe"):
            out.append(low.upper())
        elif re.match(r"^v\d+$", low) or re.match(r"^\d+$", low):
            out.append(p)
        else:
            out.append(p.capitalize())
    return " ".join(out)


def ensure_official_logo(vendor_id: str, aa_logo_path: str, icon_manifest: dict):
    """Ensure every vendor has a locally bundled official logo (never hand-drawn)."""
    existing = icon_manifest.get(vendor_id)
    if existing and (ROOT / existing["icon"]).exists():
        return existing

    if not aa_logo_path or not isinstance(aa_logo_path, str):
        return None

    url = aa_logo_path if aa_logo_path.startswith("http") else f"https://artificialanalysis.ai{aa_logo_path}"
    ext = Path(aa_logo_path.split("?")[0]).suffix.lower() or ".svg"
    if ext not in (".svg", ".png", ".jpg", ".jpeg", ".webp"):
        ext = ".svg"
    filename = f"{vendor_id}{ext}"
    dest = ICONS_DIR / filename

    if not dest.exists() or dest.stat().st_size < 60:
        try:
            data = fetch_bytes(url, timeout=12, retries=2)
            if len(data) < 60:
                return None
            dest.write_bytes(data)
            print(f"[Icon] Downloaded official logo {filename} <- {url} ({len(data)} B)")
        except Exception as e:
            print(f"[Icon] Warn: failed {url}: {e}")
            return None

    is_mono = vendor_id in MONO_SLUGS
    if ext == ".svg" and not is_mono:
        try:
            svg_txt = dest.read_text(encoding="utf-8", errors="ignore").lower()
            has_color = bool(re.search(r"#[0-9a-f]{3,6}", re.sub(r"#(000|000000|111|111111|1f1f1f|222|222222|fff|ffffff)\b", "", svg_txt)))
            is_mono = not has_color and ("currentcolor" in svg_txt or "#000" in svg_txt or "fill=" not in svg_txt)
        except Exception:
            pass

    entry = {"icon": f"assets/icons/{filename}", "mono": is_mono, "source": url}
    icon_manifest[vendor_id] = entry
    return entry


def _looks_like_aa_models_array(arr) -> bool:
    if not isinstance(arr, list) or len(arr) < 15:
        return False
    hits = 0
    for item in arr[:25]:
        if not isinstance(item, dict):
            continue
        has_name = bool(pick_field(item, "shortName", "name", "modelName", "displayName"))
        has_score = (
            pick_field(item, "intelligenceIndex", "aaIntelligenceIndex", "overallScore") is not None
            or isinstance(item.get("scores"), dict)
            or isinstance(item.get("evaluations"), dict)
        )
        if has_name and has_score:
            hits += 1
    return hits >= min(10, len(arr) // 2)


def _walk_find_models_array(obj, best=None):
    """Recursively locate the largest model-like list inside an arbitrary parsed JSON tree."""
    if isinstance(obj, list):
        if _looks_like_aa_models_array(obj):
            if best is None or len(obj) > len(best):
                best = obj
        for item in obj[:5]:
            if isinstance(item, (dict, list)):
                best = _walk_find_models_array(item, best)
    elif isinstance(obj, dict):
        for v in obj.values():
            if isinstance(v, (dict, list)):
                best = _walk_find_models_array(v, best)
    return best


def extract_aa_models_from_html(html: str):
    """
    Multi-strategy extractor resilient to Next.js RSC / __NEXT_DATA__ / key-name changes:
    1. Decode Next.js App Router RSC chunks (`self.__next_f.push([...])`) safely per chunk.
    2. Parse Pages Router `<script id="__NEXT_DATA__">` JSON if present.
    3. Search candidate field names (`initialModels`, `models`, `leaderboardModels`, `allModels`)
       regardless of object key order inside elements.
    4. Structural fallback: scan decoded payloads for any large JSON array containing model score objects.
    """
    decoder = json.JSONDecoder()
    corpus_parts = []

    # Strategy A: Next.js App Router RSC chunks
    for raw_chunk in re.findall(r'self\.__next_f\.push\(\[\s*\d+\s*,\s*"(.*?)"\s*\]\)', html, flags=re.S):
        try:
            corpus_parts.append(json.loads(f'"{raw_chunk}"'))
        except Exception:
            continue

    # Strategy B: Classic __NEXT_DATA__ JSON script
    nd = re.search(r'<script[^>]+id="__NEXT_DATA__"[^>]*>(.*?)</script>', html, flags=re.S)
    if nd:
        try:
            parsed_nd = json.loads(nd.group(1))
            found = _walk_find_models_array(parsed_nd)
            if found:
                return found, nd.group(1)
        except Exception:
            pass

    joined = "".join(corpus_parts) if corpus_parts else html

    # Strategy C: Named array keys (independent of first key inside objects)
    key_pattern = re.compile(r'"(?:initialModels|leaderboardModels|allModels|models)"\s*:\s*(\[)')
    best_arr = None
    for m in key_pattern.finditer(joined):
        try:
            arr, _ = decoder.raw_decode(joined, m.start(1))
            if _looks_like_aa_models_array(arr):
                if best_arr is None or len(arr) > len(best_arr):
                    best_arr = arr
        except Exception:
            continue

    if best_arr:
        return best_arr, joined

    # Strategy D: Structural anchor scan (even if the array key is completely renamed)
    for m in re.finditer(r'"intelligenceIndex"\s*:', joined):
        # Walk backwards to nearest opening array `[` within a reasonable window
        search_start = max(0, m.start() - 4000)
        idx = joined.rfind("[{", search_start, m.start())
        while idx != -1:
            try:
                arr, _ = decoder.raw_decode(joined, idx)
                if _looks_like_aa_models_array(arr):
                    return arr, joined
            except Exception:
                pass
            idx = joined.rfind("[{", search_start, idx)

    raise RuntimeError("Could not locate Artificial Analysis models array in HTML payload")


def fetch_artificial_analysis_models():
    """Fetch public Artificial Analysis models dataset & active Intelligence Index version."""
    url = "https://artificialanalysis.ai/leaderboards/models"
    html = fetch_bytes(url, timeout=35, retries=3).decode("utf-8", errors="replace")
    arr, joined = extract_aa_models_from_html(html)

    ver_matches = re.findall(r"Intelligence Index (v\d+(?:\.\d+)*)", joined)
    index_version = "v5.1"
    if ver_matches:
        def ver_tuple(v):
            return tuple(int(p) for p in v.lstrip("v").split("."))
        index_version = max(set(ver_matches), key=ver_tuple)

    print(f"[ArtificialAnalysis] Fetched {len(arr)} models from {url} (Index {index_version})")
    return arr, index_version


def resolve_latest_version_key(active_raw: list, pattern: str, fallback_key: str, fallback_ver: str):
    """Auto-detect the active highest-coverage versioned benchmark key among top-25 Intelligence Index models."""
    ranked = sorted(
        (x for x in active_raw if pick_field(x, "intelligenceIndex", "aaIntelligenceIndex") is not None),
        key=lambda x: -float(pick_field(x, "intelligenceIndex", "aaIntelligenceIndex")),
    )
    top_slice = ranked[:25] if ranked else active_raw[:25]
    counts = defaultdict(int)
    versions = {}
    rx = re.compile(pattern, re.IGNORECASE)

    for x in top_slice:
        raw_scores = pick_field(x, "scores", "evaluations", default={}) or {}
        if not isinstance(raw_scores, dict):
            continue
        for k, v in raw_scores.items():
            if v is None:
                continue
            m = rx.match(k)
            if m:
                counts[k] += 1
                nums = tuple(int(g) for g in m.groups() if g is not None)
                versions[k] = nums

    if not counts:
        return fallback_key, fallback_ver

    best_key = max(counts.keys(), key=lambda k: (counts[k], versions[k]))
    nums = versions[best_key]
    if not nums:
        ver_label = fallback_ver
    elif len(nums) >= 2:
        ver_label = ".".join(str(n) for n in nums)
    else:
        ver_label = f"v{nums[0]}"
    return best_key, ver_label


def resolve_alias_key(active_raw: list, patterns: list, fallback_key: str):
    """Resolve the highest-coverage key matching any regex in `patterns` among top-25 models."""
    ranked = sorted(
        (x for x in active_raw if pick_field(x, "intelligenceIndex", "aaIntelligenceIndex") is not None),
        key=lambda x: -float(pick_field(x, "intelligenceIndex", "aaIntelligenceIndex")),
    )
    top_slice = ranked[:25] if ranked else active_raw[:25]
    counts = defaultdict(int)
    compiled = [re.compile(p, re.IGNORECASE) for p in patterns]

    for x in top_slice:
        raw_scores = pick_field(x, "scores", "evaluations", default={}) or {}
        if not isinstance(raw_scores, dict):
            continue
        for k, v in raw_scores.items():
            if v is None:
                continue
            if any(rx.match(k) for rx in compiled):
                counts[k] += 1

    if not counts:
        return fallback_key
    return max(counts.keys(), key=lambda k: (counts[k], k))


def normalize_aa_score_value(raw_val, expected_fmt: str = "pct"):
    if raw_val is None:
        return None
    try:
        f = float(raw_val)
    except (TypeError, ValueError):
        return None
    if math.isnan(f) or math.isinf(f):
        return None
    if expected_fmt == "pct":
        return safe_round(f * 100.0 if f <= 1.05 else f, 1)
    if expected_fmt == "elo":
        return safe_round(f, 0)
    return safe_round(f, 1)


def infer_benchmark_format(values: list) -> str:
    nums = [float(v) for v in values if v is not None]
    if not nums:
        return "index"
    mx = max(nums)
    mn = min(nums)
    if mx <= 1.05 and mn >= 0:
        return "pct"
    if mx >= 400:
        return "elo"
    return "index"


def build_aa_tracks(aa_raw: list, icon_manifest: dict, today_str: str, index_version: str = "v5.1.1"):
    """Transform Artificial Analysis models into 6 self-adapting multi-dimensional tracks."""
    active_raw = [x for x in aa_raw if isinstance(x, dict) and not x.get("deprecated")]

    # Auto-resolve versioned & family benchmark keys so upstream upgrades never go blank
    tb_key, tb_ver = resolve_latest_version_key(active_raw, r"^terminal[-_]?bench[-_]?(\d+)[-_](\d+)$", "terminalbench-4-1", "4.1")
    fc_key, fc_ver = resolve_latest_version_key(active_raw, r"^frontier[-_]?code[-_]?(\d+)[-_](\d+)$", "frontiercode-2-0", "2.0")
    critpt_key, critpt_ver = resolve_latest_version_key(active_raw, r"^critpt[-_]?v(\d+)(?:[-_]hard)?$", "critpt-v2-hard", "v2")
    hle_key = resolve_alias_key(active_raw, [r"^hle[-_]?diamond(?:[-_]?v?\d+)?$", r"^hle$"], "hle-diamond")
    tb_sci_key = resolve_alias_key(active_raw, [r"^terminal[-_]?bench[-_]?science"], "terminal-bench-science")
    fphys_key = resolve_alias_key(active_raw, [r"^frontier[-_]?physics"], "frontierphysics")
    brief_key = resolve_alias_key(active_raw, [r"^aa[-_]?briefcase"], "aa-briefcase")
    auto_key = resolve_alias_key(active_raw, [r"^automation[-_]?bench"], "automationbench-aa")
    gdp_key = resolve_alias_key(active_raw, [r"^gdp[-_]?pdf"], "gdp-pdf")
    omni_acc_key = resolve_alias_key(active_raw, [r"^omniscience[-_]?accuracy"], "omniscience-accuracy")
    omni_nh_key = resolve_alias_key(active_raw, [r"^omniscience[-_]?non[-_]?halluc"], "omniscience-non-hallucination")
    hb_key = resolve_alias_key(active_raw, [r"^health[-_]?bench$", r"^health[-_]?bench[-_]?professional"], "healthbench")

    print(f"[AA:Schema] Active keys: {fc_key} ({fc_ver}), {tb_key} ({tb_ver}), {critpt_key} ({critpt_ver}), {hle_key}, {gdp_key}")

    # Discover all raw score keys & infer formats for graceful backfill if AA introduces new benchmarks
    raw_key_values = defaultdict(list)
    for x in active_raw:
        rs = pick_field(x, "scores", "evaluations", default={}) or {}
        if isinstance(rs, dict):
            for k, v in rs.items():
                if isinstance(v, (int, float)) and not math.isnan(v) and not math.isinf(v):
                    raw_key_values[k].append(float(v))

    normalized = []
    for x in active_raw:
        raw_creator = pick_field(x, "modelCreatorName", "creator.name", "organization", "vendor", default="") or ""
        vendor = normalize_org(raw_creator)
        logo_path = pick_field(x, "modelCreatorLogo", "creator.logo", "logoUrl", "logo")
        if vendor not in icon_manifest and logo_path:
            ensure_official_logo(vendor, logo_path, icon_manifest)
        if vendor not in VENDOR_METADATA and raw_creator:
            VENDOR_METADATA[vendor] = {"name": raw_creator, "nameZh": raw_creator, "country": ""}

        rel = x.get("release") if isinstance(x.get("release"), dict) else {}
        display_name = pick_field(x, "shortName", "name", "modelName", "displayName") or rel.get("name") or ""
        if not display_name:
            continue
        release_name = rel.get("name") or display_name
        release_slug = rel.get("slug") or re.sub(r"[^a-z0-9]+", "-", display_name.lower()).strip("-")

        raw_scores = pick_field(x, "scores", "evaluations", default={}) or {}
        if not isinstance(raw_scores, dict):
            raw_scores = {}

        p_in = safe_round(pick_field(x, "price1mInputTokens", "pricing.input", "pricing.price_1m_input_tokens"), 2)
        p_out = safe_round(pick_field(x, "price1mOutputTokens", "pricing.output", "pricing.price_1m_output_tokens"), 2)
        p_blended_raw = pick_field(x, "price1mBlended3to1", "pricing.blended", "pricing.price_1m_blended_3_to_1")
        if p_blended_raw is not None:
            p_blended = safe_round(p_blended_raw, 2)
        elif p_in is not None and p_out is not None:
            p_blended = safe_round((3.0 * p_in + p_out) / 4.0, 2)
        else:
            p_blended = None

        hb_val = normalize_aa_score_value(raw_scores.get(hb_key), "pct")
        if hb_val is None:
            hb_val = normalize_aa_score_value(raw_scores.get("healthbench-professional"), "pct")

        scores = {}
        # First normalize every numeric raw score key so dynamic backfill always has values ready
        for k, v in raw_scores.items():
            if isinstance(v, (int, float)) and not math.isnan(v) and not math.isinf(v):
                fmt = infer_benchmark_format(raw_key_values[k])
                scores[k] = normalize_aa_score_value(v, fmt)

        # Explicit normalized canonical fields
        scores.update({
            "intelligenceIndex": safe_round(pick_field(x, "intelligenceIndex", "aaIntelligenceIndex", "scores.intelligenceIndex"), 1),
            "omniscience": safe_round(pick_field(x, "omniscience", "omniscienceIndex", "scores.omniscience"), 1),
            fc_key: normalize_aa_score_value(raw_scores.get(fc_key), "pct"),
            tb_key: normalize_aa_score_value(raw_scores.get(tb_key), "pct"),
            tb_sci_key: normalize_aa_score_value(raw_scores.get(tb_sci_key), "pct"),
            hle_key: normalize_aa_score_value(raw_scores.get(hle_key), "pct"),
            critpt_key: normalize_aa_score_value(raw_scores.get(critpt_key), "pct"),
            fphys_key: normalize_aa_score_value(raw_scores.get(fphys_key), "pct"),
            brief_key: normalize_aa_score_value(raw_scores.get(brief_key), "elo"),
            auto_key: normalize_aa_score_value(raw_scores.get(auto_key), "pct"),
            gdp_key: normalize_aa_score_value(raw_scores.get(gdp_key), "pct"),
            omni_acc_key: normalize_aa_score_value(raw_scores.get(omni_acc_key), "pct"),
            omni_nh_key: normalize_aa_score_value(raw_scores.get(omni_nh_key), "pct"),
            "healthbench": hb_val,
            "outputSpeed": safe_round(pick_field(x, "outputSpeed", "medianOutputTokensPerSecond", "tokensPerSecond"), 0),
            "timeToFirstToken": safe_round(pick_field(x, "timeToFirstToken", "medianTimeToFirstTokenSeconds", "ttft"), 2),
            "price1mInputTokens": p_in,
            "price1mOutputTokens": p_out,
            "priceBlended": p_blended,
            "costPerTask": safe_round(pick_field(x, "intelligenceIndexCostPerTask", "costPerTask"), 2),
        })

        open_flag = pick_field(x, "isOpenWeights", "openWeights", "open_weights")
        if open_flag is None:
            open_flag = is_open_license(pick_field(x, "license", default=""))
        is_open = bool(open_flag)
        is_reasoning = bool(pick_field(x, "isReasoning", "reasoning", default=False))
        ctx_raw = pick_field(x, "contextWindowTokens", "contextLength", "contextWindow")

        normalized.append({
            "id": str(pick_field(x, "id", "slug") or re.sub(r"[^a-z0-9]+", "-", display_name.lower()).strip("-")),
            "name": display_name,
            "fullName": pick_field(x, "name", "displayName") or display_name,
            "releaseSlug": release_slug,
            "releaseName": release_name,
            "vendor": vendor,
            "license": "Open Weights" if is_open else "Proprietary",
            "isOpen": is_open,
            "isReasoning": is_reasoning,
            "contextLength": int(ctx_raw) if isinstance(ctx_raw, (int, float)) and ctx_raw > 0 else None,
            "pricing": {"input": p_in, "output": p_out} if p_in is not None and p_out is not None else None,
            "outputSpeed": scores["outputSpeed"],
            "ttft": scores["timeToFirstToken"],
            "costPerTask": scores["costPerTask"],
            "scores": scores,
        })

    def prune_and_backfill_columns(columns: list, items: list, allow_backfill: bool = False):
        """Auto-drop retired columns with <15% coverage in Top-25; optionally backfill newly added AA benchmarks."""
        if not items or len(columns) <= 2:
            return columns
        top_n = items[: min(25, len(items))]
        kept = [columns[0]]  # always keep primary column
        for col in columns[1:]:
            cov = sum(1 for m in top_n if m["scores"].get(col["key"]) is not None) / len(top_n)
            if cov >= 0.15:
                kept.append(col)
            else:
                print(f"[AA:AutoPrune] Dropped low-coverage column '{col['key']}' ({cov:.0%} in top {len(top_n)})")

        if allow_backfill and len(kept) < 7:
            existing_keys = {c["key"] for c in kept}
            skip_keys = {"intelligenceIndex", "omniscience", "outputSpeed", "timeToFirstToken",
                         "price1mInputTokens", "price1mOutputTokens", "priceBlended", "costPerTask"}
            candidates = []
            for k in raw_key_values.keys():
                if k in existing_keys or k in skip_keys:
                    continue
                cov = sum(1 for m in top_n if m["scores"].get(k) is not None) / len(top_n)
                if cov >= 0.45:
                    candidates.append((cov, k))
            candidates.sort(reverse=True)
            for _cov, k in candidates:
                if len(kept) >= 8:
                    break
                fmt = infer_benchmark_format(raw_key_values[k])
                kept.insert(max(1, len(kept) - 2), {
                    "key": k,
                    "label": humanize_benchmark_key(k),
                    "format": fmt,
                    "tooltip": humanize_benchmark_key(k),
                })
                print(f"[AA:AutoBackfill] Added active benchmark column '{k}' ({fmt})")
        return kept

    def make_track(tid, name, short_name, desc, columns, filter_fn, sort_key, lower_is_better=False, unit="", allow_backfill=False):
        prelim = [m for m in normalized if m["scores"].get(sort_key) is not None and filter_fn(m)]
        prelim.sort(key=lambda r: (r["scores"][sort_key] if lower_is_better else -r["scores"][sort_key], -(r["scores"].get("intelligenceIndex") or 0)))

        effective_cols = prune_and_backfill_columns(columns, prelim, allow_backfill=allow_backfill)
        items = []
        for idx, m in enumerate(prelim, 1):
            items.append({
                "id": m["id"],
                "name": m["name"],
                "releaseSlug": m["releaseSlug"],
                "releaseName": m["releaseName"],
                "vendor": m["vendor"],
                "license": m["license"],
                "isOpen": m["isOpen"],
                "isReasoning": m["isReasoning"],
                "rank": idx,
                "score": m["scores"][sort_key],
                "ci": None,
                "votes": None,
                "contextLength": m["contextLength"],
                "pricing": m["pricing"],
                "outputSpeed": m["outputSpeed"],
                "ttft": m["ttft"],
                "costPerTask": m["costPerTask"],
                "scores": {c["key"]: m["scores"].get(c["key"]) for c in effective_cols},
            })

        print(f"[AA:{tid}] Built {len(items)} models, {len(effective_cols)} cols (top={items[0]['name'] if items else 'none'})")
        return {
            "id": tid,
            "name": name,
            "shortName": short_name,
            "source": "artificial_analysis",
            "publishDate": today_str,
            "scoreLabel": effective_cols[0]["label"],
            "scoreUnit": unit,
            "supportsReleaseDedup": True,
            "description": desc,
            "columns": effective_cols,
            "models": items,
        }

    tracks = {}

    tracks["aa_intelligence"] = make_track(
        "aa_intelligence",
        f"AA Intelligence Index {index_version}",
        "Intelligence",
        f"Artificial Analysis Intelligence Index {index_version}",
        [
            {"key": "intelligenceIndex", "label": "AA Index", "primary": True, "format": "index", "tooltip": f"Artificial Analysis Intelligence Index {index_version} (0-100)"},
            {"key": fc_key, "label": f"FrontierCode {fc_ver}", "format": "pct", "tooltip": f"FrontierCode {fc_ver}"},
            {"key": tb_key, "label": f"Terminal-Bench {tb_ver}", "format": "pct", "tooltip": f"Terminal-Bench {tb_ver}"},
            {"key": hle_key, "label": "HLE Diamond", "format": "pct", "tooltip": "Humanity's Last Exam Diamond"},
            {"key": critpt_key, "label": f"CritPt {critpt_ver}", "format": "pct", "tooltip": f"CritPt {critpt_ver} Hard"},
            {"key": brief_key, "label": "AA-Briefcase", "format": "elo", "tooltip": "AA-Briefcase Elo"},
            {"key": auto_key, "label": "AutomationBench", "format": "pct", "tooltip": "AutomationBench-AA"},
            {"key": "outputSpeed", "label": "tok/s", "format": "speed", "tooltip": "Output Speed (tokens/s)"},
            {"key": "priceBlended", "label": "$/1M", "format": "usd", "lowerIsBetter": True, "tooltip": "Blended API Price $/1M (3:1 in:out)"},
        ],
        filter_fn=lambda m: True,
        sort_key="intelligenceIndex",
        allow_backfill=True,
    )

    tracks["aa_pareto"] = make_track(
        "aa_pareto",
        "Pareto Frontier",
        "Pareto",
        f"AA Intelligence Index {index_version} vs Cost / Speed",
        [
            {"key": "intelligenceIndex", "label": "AA Index", "primary": True, "format": "index", "tooltip": f"AA Intelligence Index {index_version}"},
            {"key": "priceBlended", "label": "$/1M", "format": "usd", "lowerIsBetter": True, "tooltip": "Blended API Price $/1M (3:1)"},
            {"key": "costPerTask", "label": "$/Task", "format": "usdTask", "lowerIsBetter": True, "tooltip": "Intelligence Index Cost per Task ($)"},
            {"key": "outputSpeed", "label": "tok/s", "format": "speed", "tooltip": "Output Speed (tokens/s)"},
            {"key": "price1mInputTokens", "label": "Input $/1M", "format": "usd", "lowerIsBetter": True, "tooltip": "Input Price $/1M"},
            {"key": "price1mOutputTokens", "label": "Output $/1M", "format": "usd", "lowerIsBetter": True, "tooltip": "Output Price $/1M"},
            {"key": "timeToFirstToken", "label": "TTFT", "format": "sec", "lowerIsBetter": True, "tooltip": "Time to First Token (s)"},
        ],
        filter_fn=lambda m: True,
        sort_key="intelligenceIndex",
    )
    tracks["aa_pareto"]["isParetoTrack"] = True

    tracks["aa_coding"] = make_track(
        "aa_coding",
        "Coding & Agent",
        "Coding",
        f"FrontierCode {fc_ver} · Terminal-Bench {tb_ver} · TB-Science · AutomationBench",
        [
            {"key": fc_key, "label": f"FrontierCode {fc_ver}", "primary": True, "format": "pct", "tooltip": f"FrontierCode {fc_ver}"},
            {"key": tb_key, "label": f"Terminal-Bench {tb_ver}", "format": "pct", "tooltip": f"Terminal-Bench {tb_ver}"},
            {"key": tb_sci_key, "label": "TB-Science", "format": "pct", "tooltip": "Terminal-Bench Science"},
            {"key": auto_key, "label": "AutomationBench", "format": "pct", "tooltip": "AutomationBench-AA"},
            {"key": gdp_key, "label": "GDP-PDF", "format": "pct", "tooltip": "GDP-PDF"},
            {"key": "intelligenceIndex", "label": "AA Index", "format": "index", "tooltip": f"AA Intelligence Index {index_version}"},
            {"key": "priceBlended", "label": "$/1M", "format": "usd", "lowerIsBetter": True, "tooltip": "Blended API Price $/1M"},
        ],
        filter_fn=lambda m: True,
        sort_key=fc_key,
        unit="%",
    )

    tracks["aa_reasoning"] = make_track(
        "aa_reasoning",
        "Reasoning & Science",
        "Reasoning",
        f"HLE Diamond · CritPt {critpt_ver} Hard · FrontierPhysics · TB-Science · AA-Briefcase",
        [
            {"key": hle_key, "label": "HLE Diamond", "primary": True, "format": "pct", "tooltip": "Humanity's Last Exam Diamond"},
            {"key": critpt_key, "label": f"CritPt {critpt_ver}", "format": "pct", "tooltip": f"CritPt {critpt_ver} Hard"},
            {"key": fphys_key, "label": "FrontierPhysics", "format": "pct", "tooltip": "FrontierPhysics"},
            {"key": tb_sci_key, "label": "TB-Science", "format": "pct", "tooltip": "Terminal-Bench Science"},
            {"key": brief_key, "label": "AA-Briefcase", "format": "elo", "tooltip": "AA-Briefcase Elo"},
            {"key": gdp_key, "label": "GDP-PDF", "format": "pct", "tooltip": "GDP-PDF"},
            {"key": "intelligenceIndex", "label": "AA Index", "format": "index", "tooltip": f"AA Intelligence Index {index_version}"},
        ],
        filter_fn=lambda m: True,
        sort_key=hle_key,
        unit="%",
    )

    tracks["aa_knowledge"] = make_track(
        "aa_knowledge",
        "AA Omniscience",
        "Omniscience",
        "AA Omniscience · Accuracy · Non-Hallucination · GDP-PDF · HealthBench",
        [
            {"key": "omniscience", "label": "Omniscience", "primary": True, "format": "index", "tooltip": "AA Omniscience Index"},
            {"key": omni_acc_key, "label": "Accuracy", "format": "pct", "tooltip": "Omniscience Accuracy"},
            {"key": omni_nh_key, "label": "Non-Halluc.", "format": "pct", "tooltip": "Omniscience Non-Hallucination"},
            {"key": gdp_key, "label": "GDP-PDF", "format": "pct", "tooltip": "GDP-PDF"},
            {"key": "healthbench", "label": "HealthBench", "format": "pct", "tooltip": "HealthBench"},
            {"key": "intelligenceIndex", "label": "AA Index", "format": "index", "tooltip": f"AA Intelligence Index {index_version}"},
        ],
        filter_fn=lambda m: True,
        sort_key="omniscience",
    )

    tracks["aa_efficiency"] = make_track(
        "aa_efficiency",
        "Speed & Price",
        "Speed & Price",
        "Output Speed (tok/s) · TTFT · API Pricing · Cost per Task",
        [
            {"key": "outputSpeed", "label": "tok/s", "primary": True, "format": "speed", "tooltip": "Output Speed (tokens/s)"},
            {"key": "timeToFirstToken", "label": "TTFT", "format": "sec", "lowerIsBetter": True, "tooltip": "Time to First Token (s)"},
            {"key": "priceBlended", "label": "$/1M", "format": "usd", "lowerIsBetter": True, "tooltip": "Blended API Price $/1M"},
            {"key": "price1mInputTokens", "label": "Input $/1M", "format": "usd", "lowerIsBetter": True, "tooltip": "Input Price $/1M"},
            {"key": "price1mOutputTokens", "label": "Output $/1M", "format": "usd", "lowerIsBetter": True, "tooltip": "Output Price $/1M"},
            {"key": "costPerTask", "label": "$/Task", "format": "usdTask", "lowerIsBetter": True, "tooltip": "Cost per Task ($)"},
            {"key": "intelligenceIndex", "label": "AA Index", "format": "index", "tooltip": f"AA Intelligence Index {index_version}"},
        ],
        filter_fn=lambda m: (m["scores"].get("outputSpeed") or 0) > 0 and m["scores"].get("intelligenceIndex") is not None,
        sort_key="outputSpeed",
        unit="tok/s",
    )

    return tracks, {"indexVersion": index_version, "tbVer": tb_ver, "fcVer": fc_ver, "critptVer": critpt_ver}


def fetch_lmarena_config(config_name: str):
    url = (
        "https://huggingface.co/datasets/lmarena-ai/leaderboard-dataset/"
        f"resolve/refs%2Fconvert%2Fparquet/{config_name}/latest/0000.parquet"
    )
    raw = fetch_bytes(url, timeout=40, retries=3)
    table = pq.read_table(io.BytesIO(raw), use_threads=False)
    return table.to_pylist()


def build_lmarena_elo_track(track_id, config_name, name, short_name, desc, columns_spec, max_models=160):
    rows = fetch_lmarena_config(config_name)
    dates = sorted({
        str(pick_field(r, "leaderboard_publish_date", "publish_date", "date"))
        for r in rows
        if pick_field(r, "leaderboard_publish_date", "publish_date", "date")
    })
    pub_date = dates[-1] if dates else ""

    wanted = [c["key"] for c in columns_spec]
    primary = wanted[0]
    by_model = {}
    scores_by_model = defaultdict(dict)

    for r in rows:
        cat = pick_field(r, "category", "subset", "split")
        mname = pick_field(r, "model_name", "model", "name")
        rating = pick_field(r, "rating", "score", "elo")
        if not mname or rating is None:
            continue
        r_val = safe_round(rating, 0)
        if r_val is None:
            continue
        if cat in wanted:
            scores_by_model[mname][cat] = r_val
        if cat == primary:
            q_hi = pick_field(r, "rating_q975", "ci_upper", "score_ci_upper")
            q_lo = pick_field(r, "rating_q025", "ci_lower", "score_ci_lower")
            ci = safe_round((float(q_hi) - float(q_lo)) / 2.0, 0) if q_hi is not None and q_lo is not None else None
            votes = pick_field(r, "votes", "num_battles", "session_count")
            lic = pick_field(r, "license", default="Unknown") or "Unknown"
            org = pick_field(r, "organization", "org", "provider")
            by_model[mname] = {
                "id": re.sub(r"[^a-z0-9]+", "-", str(mname).lower()).strip("-"),
                "name": str(mname),
                "vendor": normalize_org(org),
                "license": str(lic),
                "isOpen": is_open_license(lic),
                "rank": int(r["rank"]) if r.get("rank") is not None else None,
                "score": r_val,
                "ci": int(ci) if ci is not None else None,
                "votes": int(round(float(votes))) if votes is not None and not math.isnan(float(votes)) else None,
                "scores": {},
            }

    models = []
    for mname, item in by_model.items():
        item["scores"] = {k: scores_by_model[mname].get(k) for k in wanted if k in scores_by_model[mname]}
        if primary in item["scores"]:
            models.append(item)

    models.sort(key=lambda x: (-x["score"], x["rank"] if x["rank"] is not None else 9999))
    models = models[:max_models]
    for idx, m in enumerate(models, 1):
        m["rank"] = idx

    # Auto-prune any sub-column that upstream removed completely (0 populated values)
    effective_cols = [columns_spec[0]] + [
        c for c in columns_spec[1:]
        if any(m["scores"].get(c["key"]) is not None for m in models)
    ]

    print(f"[LMArena:{config_name}] Built {len(models)} models, {len(effective_cols)} cols (date={pub_date})")
    return {
        "id": track_id,
        "name": name,
        "shortName": short_name,
        "source": "lmarena",
        "publishDate": pub_date,
        "scoreLabel": effective_cols[0]["label"],
        "scoreUnit": "Elo",
        "supportsReleaseDedup": False,
        "description": desc,
        "columns": effective_cols,
        "models": models,
    }


def build_lmarena_agent_track():
    base_rows = fetch_lmarena_config("agent")
    dates = sorted({
        str(pick_field(r, "leaderboard_publish_date", "publish_date", "date"))
        for r in base_rows
        if pick_field(r, "leaderboard_publish_date", "publish_date", "date")
    })
    pub_date = dates[-1] if dates else ""

    sub_configs = [
        ("capability", "agent_capability", ("index_score", "rating", "score"), 1.0, "Capability", "elo"),
        ("task_outcome", "agent_task_outcome", ("index_score", "rating", "score"), 1.0, "Outcome", "elo"),
        ("tool_efficiency", "agent_tool_efficiency", ("index_score", "rating", "score"), 1.0, "Tool Eff.", "elo"),
        ("bash_reliability", "agent_bash_reliability", ("score", "rating"), 100.0, "Bash", "index"),
        ("steerability", "agent_steerability", ("score", "rating"), 100.0, "Steerability", "index"),
    ]
    sub_maps = {}
    for key, cfg_name, fields, scale, _label, _fmt in sub_configs:
        m = {}
        try:
            for r in fetch_lmarena_config(cfg_name):
                mn = pick_field(r, "model_name", "model", "name")
                val = pick_field(r, *fields)
                if mn and val is not None:
                    f = float(val)
                    adj = f * scale if (scale > 1.0 and f <= 1.05) else f
                    v = safe_round(adj, 1)
                    if v is not None:
                        m[str(mn)] = v
        except Exception as e:
            print(f"[LMArena:{cfg_name}] Warn: {e}")
        sub_maps[key] = m

    models = []
    for r in base_rows:
        mname = pick_field(r, "model_name", "model", "name")
        raw_score = pick_field(r, "score", "rating")
        if not mname or raw_score is None:
            continue
        f_score = float(raw_score)
        overall = safe_round(f_score * 100.0 if f_score <= 1.05 else f_score, 1)
        if overall is None:
            continue
        lo = pick_field(r, "score_ci_lower", "ci_lower")
        hi = pick_field(r, "score_ci_upper", "ci_upper")
        ci = safe_round((float(hi) - float(lo)) * (50.0 if float(hi) <= 1.05 else 0.5), 1) if lo is not None and hi is not None else None
        sessions = pick_field(r, "session_count", "votes", "num_battles")
        scores = {"overall": overall}
        for key, _cfg, _f, _s, _lbl, _fmt in sub_configs:
            if str(mname) in sub_maps[key]:
                scores[key] = sub_maps[key][str(mname)]

        lic = pick_field(r, "license", default="Unknown") or "Unknown"
        models.append({
            "id": re.sub(r"[^a-z0-9]+", "-", str(mname).lower()).strip("-"),
            "name": str(mname),
            "vendor": normalize_org(pick_field(r, "organization", "org", "provider")),
            "license": str(lic),
            "isOpen": is_open_license(lic),
            "rank": int(r["rank"]) if r.get("rank") is not None else None,
            "score": overall,
            "ci": ci,
            "votes": int(round(float(sessions))) if sessions is not None and not math.isnan(float(sessions)) else None,
            "scores": scores,
        })

    models.sort(key=lambda x: (-x["score"], x["rank"] if x["rank"] is not None else 9999))
    for idx, m in enumerate(models, 1):
        m["rank"] = idx

    columns = [{"key": "overall", "label": "Overall", "primary": True, "format": "index"}] + [
        {"key": key, "label": label, "format": fmt}
        for key, _c, _f, _s, label, fmt in sub_configs
        if any(m["scores"].get(key) is not None for m in models)
    ]
    print(f"[LMArena:agent] Built {len(models)} models, {len(columns)} cols (date={pub_date})")
    return {
        "id": "lmarena_agent",
        "name": "Arena Agent",
        "shortName": "Agent",
        "source": "lmarena",
        "publishDate": pub_date,
        "scoreLabel": "Overall",
        "scoreUnit": "",
        "supportsReleaseDedup": False,
        "description": "LMArena Agent Arena",
        "columns": columns,
        "models": models,
    }


def main():
    icon_manifest = {}
    if ICONS_MANIFEST_PATH.exists():
        icon_manifest = json.loads(ICONS_MANIFEST_PATH.read_text(encoding="utf-8"))

    # Load previous snapshot for last-known-good fallback if any upstream source has a transient outage
    prev_payload = None
    if OUT_PATH.exists():
        try:
            prev_payload = json.loads(OUT_PATH.read_text(encoding="utf-8"))
        except Exception:
            prev_payload = None
    prev_tracks = (prev_payload or {}).get("tracks") or {}

    today_str = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    tracks = {}

    # 1. Primary Source: Artificial Analysis
    aa_schema = {"indexVersion": "v5.1.1", "tbVer": "4.1", "fcVer": "2.0", "critptVer": "v2"}
    try:
        aa_raw, index_version = fetch_artificial_analysis_models()
        aa_tracks, aa_schema = build_aa_tracks(aa_raw, icon_manifest, today_str, index_version)
        for tid, t in aa_tracks.items():
            if len(t.get("models") or []) >= 5:
                tracks[tid] = t
            elif tid in prev_tracks:
                print(f"[FALLBACK] AA track '{tid}' returned too few models; preserving previous snapshot.", file=sys.stderr)
                tracks[tid] = prev_tracks[tid]
    except Exception as e:
        print(f"[ERROR] Artificial Analysis fetch failed: {e}", file=sys.stderr)
        for tid, t in prev_tracks.items():
            if t.get("source") == "artificial_analysis":
                tracks[tid] = t
                print(f"[FALLBACK] Preserved previous AA track '{tid}'", file=sys.stderr)

    ICONS_MANIFEST_PATH.write_text(json.dumps(icon_manifest, indent=2, ensure_ascii=False), encoding="utf-8")

    # 2. Complementary Source: LMArena Human Blind-Test Leaderboards
    lmarena_specs = [
        (
            "lmarena_text",
            "text",
            "Arena Text",
            "Text",
            "LMArena Text Arena",
            [
                {"key": "overall", "label": "Overall", "primary": True, "format": "elo"},
                {"key": "hard_prompts", "label": "Hard Prompts", "format": "elo"},
                {"key": "coding", "label": "Coding", "format": "elo"},
                {"key": "math", "label": "Math", "format": "elo"},
                {"key": "chinese", "label": "Chinese", "format": "elo"},
                {"key": "creative_writing", "label": "Creative", "format": "elo"},
                {"key": "instruction_following", "label": "IF", "format": "elo"},
            ],
            160,
        ),
        (
            "lmarena_webdev",
            "webdev",
            "Arena WebDev",
            "WebDev",
            "LMArena WebDev Arena",
            [
                {"key": "overall", "label": "Overall", "primary": True, "format": "elo"},
                {"key": "webdev-react", "label": "React", "format": "elo"},
                {"key": "webdev-html", "label": "HTML", "format": "elo"},
                {"key": "image_to_webdev", "label": "Img2Web", "format": "elo"},
            ],
            120,
        ),
        (
            "lmarena_vision",
            "vision",
            "Arena Vision",
            "Vision",
            "LMArena Vision Arena",
            [
                {"key": "overall", "label": "Overall", "primary": True, "format": "elo"},
                {"key": "ocr", "label": "OCR", "format": "elo"},
                {"key": "diagram", "label": "Diagram", "format": "elo"},
                {"key": "chinese", "label": "Chinese", "format": "elo"},
                {"key": "homework", "label": "Homework", "format": "elo"},
            ],
            120,
        ),
    ]

    lmarena_dates = {}
    for spec in lmarena_specs:
        tid = spec[0]
        try:
            t = build_lmarena_elo_track(*spec)
            if len(t.get("models") or []) >= 5:
                tracks[tid] = t
                lmarena_dates[tid] = t["publishDate"]
            elif tid in prev_tracks:
                tracks[tid] = prev_tracks[tid]
                lmarena_dates[tid] = prev_tracks[tid].get("publishDate", "")
        except Exception as e:
            print(f"[WARN] LMArena {tid} failed: {e}", file=sys.stderr)
            if tid in prev_tracks:
                tracks[tid] = prev_tracks[tid]
                lmarena_dates[tid] = prev_tracks[tid].get("publishDate", "")
                print(f"[FALLBACK] Preserved previous LMArena track '{tid}'", file=sys.stderr)

    try:
        ag = build_lmarena_agent_track()
        if len(ag.get("models") or []) >= 5:
            tracks["lmarena_agent"] = ag
            lmarena_dates["lmarena_agent"] = ag["publishDate"]
        elif "lmarena_agent" in prev_tracks:
            tracks["lmarena_agent"] = prev_tracks["lmarena_agent"]
            lmarena_dates["lmarena_agent"] = prev_tracks["lmarena_agent"].get("publishDate", "")
    except Exception as e:
        print(f"[WARN] LMArena agent failed: {e}", file=sys.stderr)
        if "lmarena_agent" in prev_tracks:
            tracks["lmarena_agent"] = prev_tracks["lmarena_agent"]
            lmarena_dates["lmarena_agent"] = prev_tracks["lmarena_agent"].get("publishDate", "")

    if not tracks:
        print("[ERROR] All upstream sources failed and no fallback snapshot available.", file=sys.stderr)
        sys.exit(1)

    # Assemble vendor registry (preserve previous vendor metadata if a vendor exists)
    prev_vendors = (prev_payload or {}).get("vendors") or {}
    seen_vendors = {m["vendor"] for t in tracks.values() for m in t["models"]}
    vendors = {}
    for v in sorted(seen_vendors):
        meta = VENDOR_METADATA.get(v) or prev_vendors.get(v) or {
            "name": v.replace("-", " ").title(),
            "nameZh": v.replace("-", " ").title(),
            "country": "",
        }
        ic = icon_manifest.get(v) or {}
        vendors[v] = {
            "id": v,
            "name": meta.get("name", v.replace("-", " ").title()),
            "nameZh": meta.get("nameZh", meta.get("name", v)),
            "country": meta.get("country", ""),
            "icon": ic.get("icon", ""),
            "mono": bool(ic.get("mono", False)),
            "iconSource": ic.get("source", ""),
        }

    track_order = [
        "aa_intelligence",
        "aa_pareto",
        "aa_coding",
        "aa_reasoning",
        "aa_knowledge",
        "aa_efficiency",
        "lmarena_agent",
        "lmarena_text",
        "lmarena_webdev",
        "lmarena_vision",
    ]
    # Append any newly introduced track IDs automatically
    for tid in tracks:
        if tid not in track_order:
            track_order.append(tid)

    hashable_tracks = {
        tid: {k: v for k, v in t.items() if k != "publishDate"}
        for tid, t in tracks.items()
    }
    content_blob = json.dumps({"vendors": vendors, "tracks": hashable_tracks}, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    content_hash = hashlib.sha256(content_blob.encode("utf-8")).hexdigest()[:16]

    force_write = "--force" in sys.argv
    if not force_write and prev_payload and prev_payload.get("meta", {}).get("contentHash") == content_hash:
        print(f"\n[UNCHANGED] Content hash {content_hash} unchanged; skipping write.")
        sys.stdout.flush()
        return

    payload = {
        "meta": {
            "generatedAt": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "contentHash": content_hash,
            "refreshStrategy": "SWR",
            "scheduleCron": "17 * * * *",
            "scheduleIntervalHours": 1,
            "scheduleLabel": "SWR + 每小时探测",
            "trackOrder": [t for t in track_order if t in tracks],
            "sources": [
                {
                    "id": "artificial_analysis",
                    "name": "Artificial Analysis",
                    "url": "https://artificialanalysis.ai/leaderboards/models",
                    "datasetUrl": "https://artificialanalysis.ai/evaluations/artificial-analysis-intelligence-index",
                    "description": f"Intelligence Index {aa_schema['indexVersion']} · FrontierCode {aa_schema['fcVer']} · Terminal-Bench {aa_schema['tbVer']} · HLE Diamond · CritPt {aa_schema['critptVer']} · Omniscience · Speed & Pricing",
                    "publishDate": today_str,
                },
                {
                    "id": "lmarena",
                    "name": "LMArena",
                    "url": "https://lmarena.ai/leaderboard",
                    "datasetUrl": "https://huggingface.co/datasets/lmarena-ai/leaderboard-dataset",
                    "description": "Agent · Text · WebDev · Vision Arena Elo",
                    "publishDates": lmarena_dates,
                },
            ],
        },
        "vendors": vendors,
        "tracks": tracks,
    }

    OUT_PATH.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    size_kb = OUT_PATH.stat().st_size / 1024
    missing_icons = [vid for vid, v in vendors.items() if not v.get("icon")]
    print(f"\n[DONE] Wrote {OUT_PATH} ({size_kb:.1f} KB, hash={content_hash}), {len(tracks)} tracks, {len(vendors)} vendors, missing_icons={missing_icons}")
    sys.stdout.flush()


if __name__ == "__main__":
    main()
    os._exit(0)
