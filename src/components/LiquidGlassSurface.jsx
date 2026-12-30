import React, { useEffect, useId, useMemo, useRef, useState } from "react";

/**
 * Generates a high-precision Apple Liquid Glass optical edge-refraction displacement map
 * (same rounded-rectangle SDF + Fresnel edge-bend physics used in liquid-glass-react),
 * cached by quantized aspect ratio so resizing stays silky 60fps.
 */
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

function createLiquidDisplacementMap(width, height, radius, edgeBand = 0.22) {
  const cw = Math.max(48, Math.min(240, Math.round(width / 2)));
  const ch = Math.max(24, Math.min(180, Math.round(height / 2)));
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

      // Compute outward normal via central difference near the glass bevel rim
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
        // Steep lens refraction curve concentrated near the perimeter rim, crystal clear center
        const edgeFactor = smoothstep(-edgeBand, 0, d);
        const bend = Math.pow(edgeFactor, 1.85);
        dx = (gx / len) * bend;
        dy = (gy / len) * bend;
      }

      const idx = (py * cw + px) * 4;
      data[idx] = Math.max(0, Math.min(255, Math.round(128 + dx * 124)));     // R -> X displacement
      data[idx + 1] = 128;                                                    // G -> neutral
      data[idx + 2] = Math.max(0, Math.min(255, Math.round(128 + dy * 124))); // B -> Y displacement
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
  topbar: { scale: 26, aberration: 1.8, blur: 16, saturation: 185, radius: 0, edgeBand: 0.34 },
  pill: { scale: 34, aberration: 2.4, blur: 18, saturation: 190, radius: 999, edgeBand: 0.38 },
  dock: { scale: 32, aberration: 2.2, blur: 18, saturation: 188, radius: 22, edgeBand: 0.3 },
  modal: { scale: 24, aberration: 1.6, blur: 20, saturation: 180, radius: 18, edgeBand: 0.14 },
  drawer: { scale: 22, aberration: 1.4, blur: 20, saturation: 180, radius: 0, edgeBand: 0.14 },
};

/**
 * Layout-safe Apple Liquid Glass surface:
 * - Real Chromium/Android WebView SVG feDisplacementMap + RGB edge chromatic aberration
 * - Mouse-reactive specular rim highlight (dual screen + overlay rim light)
 * - Clean frosted-glass fallback on Safari / Firefox
 * - Preserves sticky/fixed/flex/grid positioning with zero layout breakage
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
  const [size, setSize] = useState({ w: 320, h: 64 });
  const [lightAngle, setLightAngle] = useState(132);
  const cfg = VARIANT_CONFIG[variant] || VARIANT_CONFIG.pill;

  useEffect(() => {
    const node = hostRef.current;
    if (!node || typeof ResizeObserver === "undefined") return;
    const update = () => {
      const rect = node.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setSize((prev) =>
          Math.abs(prev.w - rect.width) > 6 || Math.abs(prev.h - rect.height) > 6
            ? { w: Math.round(rect.width), h: Math.round(rect.height) }
            : prev
        );
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(node);
    return () => ro.disconnect();
  }, []);

  const mapUrl = useMemo(
    () => createLiquidDisplacementMap(size.w, size.h, cfg.radius, cfg.edgeBand),
    [size.w, size.h, cfg.radius, cfg.edgeBand]
  );

  const handlePointerMove = (e) => {
    if (!interactive || !hostRef.current) return;
    const rect = hostRef.current.getBoundingClientRect();
    const rx = ((e.clientX - rect.left) / Math.max(1, rect.width) - 0.5) * 2;
    setLightAngle(Math.round(132 + rx * 28));
  };

  return (
    <Tag
      ref={hostRef}
      className={`liquid-glass lg-${variant} ${className}`.trim()}
      style={{
        ...style,
        "--lg-angle": `${lightAngle}deg`,
      }}
      onPointerMove={interactive ? handlePointerMove : undefined}
      {...rest}
    >
      {/* Hidden SVG optical refraction + chromatic edge aberration filter */}
      {mapUrl && (
        <svg className="lg-svg-defs" width="0" height="0" aria-hidden="true">
          <defs>
            <filter
              id={filterId}
              x="-15%"
              y="-15%"
              width="130%"
              height="130%"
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
              {/* Red channel edge refraction */}
              <feDisplacementMap
                in="SourceGraphic"
                in2="DISP_MAP"
                scale={cfg.scale + cfg.aberration}
                xChannelSelector="R"
                yChannelSelector="B"
                result="DISP_R"
              />
              <feColorMatrix
                in="DISP_R"
                type="matrix"
                values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0"
                result="CH_R"
              />
              {/* Green channel center refraction */}
              <feDisplacementMap
                in="SourceGraphic"
                in2="DISP_MAP"
                scale={cfg.scale}
                xChannelSelector="R"
                yChannelSelector="B"
                result="DISP_G"
              />
              <feColorMatrix
                in="DISP_G"
                type="matrix"
                values="0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0"
                result="CH_G"
              />
              {/* Blue channel edge refraction */}
              <feDisplacementMap
                in="SourceGraphic"
                in2="DISP_MAP"
                scale={Math.max(4, cfg.scale - cfg.aberration)}
                xChannelSelector="R"
                yChannelSelector="B"
                result="DISP_B"
              />
              <feColorMatrix
                in="DISP_B"
                type="matrix"
                values="0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0"
                result="CH_B"
              />
              <feBlend in="CH_R" in2="CH_G" mode="screen" result="CH_RG" />
              <feBlend in="CH_RG" in2="CH_B" mode="screen" result="CH_RGB" />
            </filter>
          </defs>
        </svg>
      )}

      {/* Optical backdrop refraction layer */}
      <span
        className="lg-backdrop"
        aria-hidden="true"
        style={{
          backdropFilter: mapUrl
            ? `url(#${filterId}) blur(${cfg.blur}px) saturate(${cfg.saturation}%)`
            : `blur(${cfg.blur}px) saturate(${cfg.saturation}%)`,
          WebkitBackdropFilter: `blur(${cfg.blur}px) saturate(${cfg.saturation}%)`,
        }}
      />

      {/* Specular rim refraction highlight layer */}
      <span className="lg-rim" aria-hidden="true" />

      {/* Crisp foreground content */}
      <div className="lg-content">{children}</div>
    </Tag>
  );
}
