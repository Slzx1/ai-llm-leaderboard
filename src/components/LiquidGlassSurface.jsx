import React, { useEffect, useRef } from "react";

const VARIANT_CONFIG = {
  topbar: { blur: 20, saturation: 185 },
  pill: { blur: 22, saturation: 192 },
  dock: { blur: 22, saturation: 190 },
  modal: { blur: 24, saturation: 185 },
  drawer: { blur: 24, saturation: 185 },
};

/**
 * Single Source of Truth Apple Liquid Glass Surface:
 * - Layer 1 (.lg-backdrop): Pure hardware-composited frosted glass (`blur + saturate`) on ALL
 *   browsers (Desktop Chromium, Android WebView, Safari, Firefox) — zero SVG feDisplacementMap
 *   corner-smear artifacts on rounded pills and guaranteed 120fps GPU compositing.
 * - Layer 2 (.lg-rim): Zero-rerender pointer-reactive specular bevel rim highlight.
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
  const hostRef = useRef(null);
  const rafPointerRef = useRef(null);
  const cfg = VARIANT_CONFIG[variant] || VARIANT_CONFIG.pill;

  useEffect(() => {
    return () => {
      if (rafPointerRef.current) cancelAnimationFrame(rafPointerRef.current);
    };
  }, []);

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
      {/* Layer 1: Guaranteed hardware-composited frosted glass on ALL platforms */}
      <span
        className="lg-backdrop"
        aria-hidden="true"
        style={{
          backdropFilter: frostCss,
          WebkitBackdropFilter: frostCss,
        }}
      />

      {/* Layer 2: Pointer-reactive specular rim bevel highlight */}
      <span className="lg-rim" aria-hidden="true" />

      {/* Crisp foreground content */}
      <div className="lg-content">{children}</div>
    </Tag>
  );
}
