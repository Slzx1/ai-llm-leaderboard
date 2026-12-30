import React, { useEffect, useId, useMemo, useRef, useState } from "react";

/**
 * Feature detection: only Desktop Chromium reliably supports SVG url(#...)
 * inside backdrop-filter without dropping the frosted blur pass.
 * Android WebView, iOS Safari, and Firefox use pure hardware-composited
 * frosted glass + specular rim highlight so blur NEVER disappears.
 */
function supportsDesktopSvgBackdrop() {
  if (typeof navigator === "undefined" || typeof window === "undefined") return false;
  const ua = navigator.userAgent || "";
  const isMobile = /Android|iPhone|iPad|iPod|Mobile|wv\)/i.test(ua);
  const isChromium = /Chrome\/\d+|Edg\/\d+/i.test(ua) && !/Firefox/i.test(ua);
  return isChromium && !isMobile;
}

const displacementCache = new Map();

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function roundedBoxSDF(x, y, halfW, halfH, r) {
  const qx = Math.abs(x) - halfW + r;
  const qy = Math.abs(y) - halfH + r;
  return (
    Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) +
    Math.min(Math.max(qx, qy), 0) -
    r
  );
}

function createLiquidDisplacementMap(width, height, radius, edgeBand = 0.24) {
  const cw = Math.max(48, Math.min(192, Math.round(width / 3)));
  const ch = Math.max(24, Math.min(128, Math.round(height / 3)));
  const rRatio = Math.min(0.49, Math.max(0.06, radius / Math.max(1, Math.min(width, height))));
  const key = `${cw}x${ch}x${Math.round(rRatio * 100)}x${Math.round(edgeBand * 100)}`;
  if (displacementCache.has(key)) return displacementCache.get(key);

  if (typeof document === "undefined") return "";
  const canvas = document.createElement("canvas");
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";

  const img = ctx.createImageData(cw, ch);
  const data = img.data;
  const aspect = cw / ch;
  const halfW = aspect * 0.5;
  const halfH = 0.5;
  const r = rRatio;

  for (let py = 0; py < ch; py++) {
    const ny = (py + 0.5) / ch - 0.5;
    for (let px = 0; px < cw; px++) {
      const nx = ((px + 0.5) / cw - 0.5) * aspect;
      const d = roundedBoxSDF(nx, ny, halfW, halfH, r);

      let dx = 0;
      let dy = 0;
      if (d > -edgeBand && d <= 0.02) {
        const eps = 0.008;
        const gx =
          roundedBoxSDF(nx + eps, ny, halfW, halfH, r) -
          roundedBoxSDF(nx - eps, ny, halfW, halfH, r);
        const gy =
          roundedBoxSDF(nx, ny + eps, halfW, halfH, r) -
          roundedBoxSDF(nx, ny - eps, halfW, halfH, r);
        const len = Math.hypot(gx, gy) || 1;
        const edgeFactor = smoothstep(-edgeBand, 0, d);
        const bend = Math.pow(edgeFactor, 1.9);
        dx = (gx / len) * bend;
        dy = (gy / len) * bend;
      }

      const idx = (py * cw + px) * 4;
      data[idx] = Math.max(0, Math.min(255, Math.round(128 + dx * 124)));
      data[idx + 1] = 128;
      data[idx + 2] = Math.max(0, Math.min(255, Math.round(128 + dy * 124)));
      data[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  const url = canvas.toDataURL("image/png");
  if (displacementCache.size > 24) {
    const firstKey = displacementCache.keys().next().value;
    displacementCache.delete(firstKey);
  }
  displacementCache.set(key, url);
  return url;
}

const VARIANT_CONFIG = {
  topbar: { useSvgLens: true, scale: 16, blur: 20, saturation: 185, radius: 0, edgeBand: 0.3 },
  pill: { useSvgLens: true, scale: 22, blur: 22, saturation: 192, radius: 999, edgeBand: 0.36 },
  dock: { useSvgLens: true, scale: 20, blur: 22, saturation: 190, radius: 22, edgeBand: 0.28 },
  modal: { useSvgLens: false, scale: 0, blur: 24, saturation: 185, radius: 18, edgeBand: 0.14 },
  drawer: { useSvgLens: false, scale: 0, blur: 24, saturation: 185, radius: 0, edgeBand: 0.14 },
};

/**
 * Single Source of Truth Apple Liquid Glass Surface:
 * - Layer 1 (.lg-backdrop): Guaranteed hardware frosted blur + saturate on ALL browsers
 *   (Android WebView, Mobile Chrome, Safari, Firefox, Desktop Chromium) — never mixes
 *   url(#...) so blur can NEVER fail or turn transparent!
 * - Layer 2 (.lg-refract): Optional Desktop-Chromium-only SVG edge lens refraction layer
 * - Layer 3 (.lg-rim): Zero-rerender pointer-reactive specular bevel rim
 */
export function LiquidGlassSurface({
  as: Tag = "div",
  variant = "pill",
  className = "",
  style,
  children,
  interactive = true,
  ...rest
}) {
  const rawId = useId();
  const filterId = useMemo(() => `lg-${rawId.replace(/[^a-zA-Z0-9_-]/g, "")}`, [rawId]);
  const hostRef = useRef(null);
  const rafPointerRef = useRef(null);
  const cfg = VARIANT_CONFIG[variant] || VARIANT_CONFIG.pill;
  const allowSvgLens = useMemo(() => cfg.useSvgLens && supportsDesktopSvgBackdrop(), [cfg.useSvgLens]);
  const [size, setSize] = useState({ w: 320, h: 64 });

  useEffect(() => {
    if (!allowSvgLens) return undefined;
    const node = hostRef.current;
    if (!node || typeof ResizeObserver === "undefined") return undefined;
    const update = () => {
      const rect = node.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setSize((prev) =>
          Math.abs(prev.w - rect.width) > 12 || Math.abs(prev.h - rect.height) > 12
            ? { w: Math.round(rect.width), h: Math.round(rect.height) }
            : prev
        );
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(node);
    return () => ro.disconnect();
  }, [allowSvgLens]);

  useEffect(() => {
    return () => {
      if (rafPointerRef.current) cancelAnimationFrame(rafPointerRef.current);
    };
  }, []);

  const mapUrl = useMemo(
    () => (allowSvgLens ? createLiquidDisplacementMap(size.w, size.h, cfg.radius, cfg.edgeBand) : ""),
    [allowSvgLens, size.w, size.h, cfg.radius, cfg.edgeBand]
  );

  const handlePointerMove = (e) => {
    if (!interactive || !hostRef.current) return;
    const clientX = e.clientX;
    const clientY = e.clientY;
    if (rafPointerRef.current) return;
    rafPointerRef.current = requestAnimationFrame(() => {
      rafPointerRef.current = null;
      const node = hostRef.current;
      if (!node) return;
      const rect = node.getBoundingClientRect();
      const nx = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
      const ny = Math.max(0, Math.min(1, (clientY - rect.top) / Math.max(1, rect.height)));
      const angle = Math.round(132 + (nx - 0.5) * 56);
      node.style.setProperty("--lg-angle", `${angle}deg`);
      node.style.setProperty("--lg-mx", `${(nx * 100).toFixed(1)}%`);
      node.style.setProperty("--lg-my", `${(ny * 100).toFixed(1)}%`);
    });
  };

  const frostCss = `blur(${cfg.blur}px) saturate(${cfg.saturation}%)`;

  return (
    <Tag
      ref={hostRef}
      className={`liquid-glass lg-${variant} ${className}`.trim()}
      style={style}
      onPointerMove={interactive ? handlePointerMove : undefined}
      {...rest}
    >
      {allowSvgLens && mapUrl && (
        <svg className="lg-svg-defs" width="0" height="0" aria-hidden="true">
          <defs>
            <filter
              id={filterId}
              x="-6%"
              y="-6%"
              width="112%"
              height="112%"
              colorInterpolationFilters="sRGB"
            >
              <feImage
                href={mapUrl}
                x="0"
                y="0"
                width="100%"
                height="100%"
                preserveAspectRatio="none"
                result="DISP_MAP"
              />
              <feDisplacementMap
                in="SourceGraphic"
                in2="DISP_MAP"
                scale={cfg.scale}
                xChannelSelector="R"
                yChannelSelector="B"
              />
            </filter>
          </defs>
        </svg>
      )}

      {/* Layer 1: Guaranteed hardware-composited frosted glass on ALL platforms */}
      <span
        className="lg-backdrop"
        aria-hidden="true"
        style={{
          backdropFilter: frostCss,
          WebkitBackdropFilter: frostCss,
        }}
      />

      {/* Layer 2: Progressive Desktop-Chromium edge refraction (non-destructive) */}
      {allowSvgLens && mapUrl && (
        <span
          className="lg-refract"
          aria-hidden="true"
          style={{
            backdropFilter: `url(#${filterId})`,
          }}
        />
      )}

      {/* Layer 3: Pointer-reactive specular rim bevel highlight */}
      <span className="lg-rim" aria-hidden="true" />

      {/* Crisp foreground content */}
      <div className="lg-content">{children}</div>
    </Tag>
  );
}
