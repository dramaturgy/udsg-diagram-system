import type { EntityID, MarkerType } from "@udsg/schema";
import type { ResolvedVisualStyle } from "@udsg/tokens";
import {
  measureTextRunWidth,
  roundCoord,
  type MultiPolygonGeometry,
  type SolvedGlyph,
  type SolvedPath,
  type SolvedRegion,
  type SolvedSceneGraph,
} from "@udsg/solver";
import { renderVectorIconGroup } from "./icons.js";

// ============================================================================
// PUBLIC SVG RENDERER OPTIONS & HELPERS
// ============================================================================

export interface SvgRenderOptions {
  /** Whether to emit the root Field canvas background `<rect>` (default: true) */
  includeBackground?: boolean;
  /** Optional accessible `<title>` element inserted at top of `<svg>` */
  title?: string;
}

/**
 * A non-boolean interval-derived `Region` thinner than this on its short axis
 * and filled with `"none"` renders as a single SVG `<line>` on the centerline
 * (e.g. a UML operand divider). Thicker bands (activation bars) stay `<rect>`.
 */
const HAIRLINE_RULE_MAX_PX = 1.5;

function fmt(value: number): string {
  return String(roundCoord(value));
}

export function escapeXml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/**
 * Normalizes SVG `font-family` stacks so static `Inter_18pt-*.ttf` OpenType
 * family names (`"Inter 18pt"`) resolve identically alongside `"Inter"`.
 */
export function normalizeSvgFontFamily(fontFamily: string): string {
  const parts = fontFamily
    .split(",")
    .map((part) => part.trim())
    .filter((part) => part.length > 0);

  const hasInter18 = parts.some(
    (p) => p.replace(/^['"]|['"]$/g, "").toLowerCase() === "inter 18pt"
  );
  if (hasInter18) {
    return parts.join(", ");
  }

  const normalized: string[] = [];
  for (const part of parts) {
    normalized.push(part);
    const unquoted = part.replace(/^['"]|['"]$/g, "");
    if (unquoted.toLowerCase() === "inter") {
      normalized.push("Inter 18pt");
    }
  }
  return normalized.join(", ");
}

// ============================================================================
// GEOMETRY SERIALIZERS
// ============================================================================

export function multiPolygonToSvgPath(multiPoly: MultiPolygonGeometry): string {
  const segments: string[] = [];

  for (const poly of multiPoly) {
    for (const ring of poly) {
      if (ring.length < 3) continue;
      const first = ring[0]!;
      let cmd = `M ${fmt(first[0])} ${fmt(first[1])}`;
      const limit =
        ring.length > 1 &&
        Math.abs(ring[ring.length - 1]![0] - first[0]) <= 1e-4 &&
        Math.abs(ring[ring.length - 1]![1] - first[1]) <= 1e-4
          ? ring.length - 1
          : ring.length;

      for (let i = 1; i < limit; i++) {
        const pt = ring[i]!;
        cmd += ` L ${fmt(pt[0])} ${fmt(pt[1])}`;
      }
      cmd += " Z";
      segments.push(cmd);
    }
  }

  return segments.join(" ");
}

function sanitizeIdFragment(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, "_");
}

/** Serializes a closed polygon ring into SVG `<polygon points="...">` pairs. */
function ringToPolygonPoints(ring: ReadonlyArray<readonly [number, number]>): string {
  const points = ring.map(([px, py]) => `${fmt(px)},${fmt(py)}`);
  if (
    points.length > 1 &&
    ring.length > 1 &&
    Math.abs(ring[0]![0] - ring[ring.length - 1]![0]) <= 1e-4 &&
    Math.abs(ring[0]![1] - ring[ring.length - 1]![1]) <= 1e-4
  ) {
    points.pop();
  }
  return points.join(" ");
}

// ============================================================================
// DIRECTIONAL MARKER <defs> BUILDER
// ============================================================================

interface MarkerSpec {
  id: string;
  markerType: Exclude<MarkerType, "none">;
  placement: "start" | "end";
  size: number;
  stroke: string;
  strokeWidth: number;
}

function buildMarkerId(
  markerType: Exclude<MarkerType, "none">,
  placement: "start" | "end",
  size: number,
  stroke: string,
  strokeWidth: number
): string {
  const colorSlug = sanitizeIdFragment(stroke.replace(/^#/, "hex_"));
  const sizeSlug = sanitizeIdFragment(fmt(size).replace(".", "p"));
  const swSlug = sanitizeIdFragment(fmt(strokeWidth).replace(".", "p"));
  return `marker_${markerType}_${placement}_${sizeSlug}_${swSlug}_${colorSlug}`;
}

function renderMarkerDef(spec: MarkerSpec): string {
  const { id, markerType, placement, size, stroke, strokeWidth } = spec;
  const half = size / 2;
  const sw = Math.max(1, Math.min(strokeWidth, size * 0.35));
  const strokeEsc = escapeXml(stroke);

  switch (markerType) {
    case "arrow_filled": {
      const yTop = size * 0.12;
      const yBot = size * 0.88;
      if (placement === "end") {
        const refX = Math.max(0, size - sw * 0.45);
        return `<marker id="${escapeXml(id)}" viewBox="0 0 ${fmt(size)} ${fmt(size)}" refX="${fmt(refX)}" refY="${fmt(half)}" markerWidth="${fmt(size)}" markerHeight="${fmt(size)}" markerUnits="userSpaceOnUse" orient="auto"><path d="M 0 ${fmt(yTop)} L ${fmt(size)} ${fmt(half)} L 0 ${fmt(yBot)} Z" fill="${strokeEsc}" stroke="none"/></marker>`;
      }
      const refX = Math.min(size, sw * 0.45);
      return `<marker id="${escapeXml(id)}" viewBox="0 0 ${fmt(size)} ${fmt(size)}" refX="${fmt(refX)}" refY="${fmt(half)}" markerWidth="${fmt(size)}" markerHeight="${fmt(size)}" markerUnits="userSpaceOnUse" orient="auto"><path d="M ${fmt(size)} ${fmt(yTop)} L 0 ${fmt(half)} L ${fmt(size)} ${fmt(yBot)} Z" fill="${strokeEsc}" stroke="none"/></marker>`;
    }

    case "arrow_open": {
      const pad = sw * 0.6;
      const yTop = size * 0.15;
      const yBot = size * 0.85;
      if (placement === "end") {
        const tipX = Math.max(pad, size - pad);
        return `<marker id="${escapeXml(id)}" viewBox="0 0 ${fmt(size)} ${fmt(size)}" refX="${fmt(tipX)}" refY="${fmt(half)}" markerWidth="${fmt(size)}" markerHeight="${fmt(size)}" markerUnits="userSpaceOnUse" orient="auto"><path d="M ${fmt(pad)} ${fmt(yTop)} L ${fmt(tipX)} ${fmt(half)} L ${fmt(pad)} ${fmt(yBot)}" fill="none" stroke="${strokeEsc}" stroke-width="${fmt(sw)}" stroke-linecap="round" stroke-linejoin="round"/></marker>`;
      }
      const tipX = pad;
      const backX = Math.max(pad, size - pad);
      return `<marker id="${escapeXml(id)}" viewBox="0 0 ${fmt(size)} ${fmt(size)}" refX="${fmt(tipX)}" refY="${fmt(half)}" markerWidth="${fmt(size)}" markerHeight="${fmt(size)}" markerUnits="userSpaceOnUse" orient="auto"><path d="M ${fmt(backX)} ${fmt(yTop)} L ${fmt(tipX)} ${fmt(half)} L ${fmt(backX)} ${fmt(yBot)}" fill="none" stroke="${strokeEsc}" stroke-width="${fmt(sw)}" stroke-linecap="round" stroke-linejoin="round"/></marker>`;
    }

    case "triangle_hollow": {
      // Closed hollow triangle inset by `pad` so the stroke never clips the viewBox.
      // `refX` anchors the triangle's base (the edge the connector meets) so the
      // visible stroke can stop at the base while the tip lands on the target
      // border (the renderer shortens the connector by the triangle's depth).
      const pad = sw * 0.6;
      const yTop = size * 0.15;
      const yBot = size * 0.85;
      if (placement === "end") {
        const tipX = Math.max(pad, size - pad);
        return `<marker id="${escapeXml(id)}" viewBox="0 0 ${fmt(size)} ${fmt(size)}" refX="${fmt(pad)}" refY="${fmt(half)}" markerWidth="${fmt(size)}" markerHeight="${fmt(size)}" markerUnits="userSpaceOnUse" orient="auto"><path d="M ${fmt(pad)} ${fmt(yTop)} L ${fmt(tipX)} ${fmt(half)} L ${fmt(pad)} ${fmt(yBot)} Z" fill="none" stroke="${strokeEsc}" stroke-width="${fmt(sw)}" stroke-linejoin="round"/></marker>`;
      }
      const tipX = pad;
      const backX = Math.max(pad, size - pad);
      return `<marker id="${escapeXml(id)}" viewBox="0 0 ${fmt(size)} ${fmt(size)}" refX="${fmt(backX)}" refY="${fmt(half)}" markerWidth="${fmt(size)}" markerHeight="${fmt(size)}" markerUnits="userSpaceOnUse" orient="auto"><path d="M ${fmt(backX)} ${fmt(yTop)} L ${fmt(tipX)} ${fmt(half)} L ${fmt(backX)} ${fmt(yBot)} Z" fill="none" stroke="${strokeEsc}" stroke-width="${fmt(sw)}" stroke-linejoin="round"/></marker>`;
    }

    case "diamond": {
      const yTop = size * 0.14;
      const yBot = size * 0.86;
      const refX = placement === "end" ? size - sw * 0.35 : sw * 0.35;
      return `<marker id="${escapeXml(id)}" viewBox="0 0 ${fmt(size)} ${fmt(size)}" refX="${fmt(refX)}" refY="${fmt(half)}" markerWidth="${fmt(size)}" markerHeight="${fmt(size)}" markerUnits="userSpaceOnUse" orient="auto"><path d="M 0 ${fmt(half)} L ${fmt(half)} ${fmt(yTop)} L ${fmt(size)} ${fmt(half)} L ${fmt(half)} ${fmt(yBot)} Z" fill="${strokeEsc}" stroke="none"/></marker>`;
    }

    case "diamond_hollow": {
      // Hollow diamond inset by `pad` (unlike the strokeless filled `diamond`).
      // `refX` anchors the inner vertex so the connector can stop there and the
      // outer vertex lands on the target border.
      const pad = sw * 0.6;
      const yTop = size * 0.14;
      const yBot = size * 0.86;
      const refX = placement === "end" ? pad : size - pad;
      return `<marker id="${escapeXml(id)}" viewBox="0 0 ${fmt(size)} ${fmt(size)}" refX="${fmt(refX)}" refY="${fmt(half)}" markerWidth="${fmt(size)}" markerHeight="${fmt(size)}" markerUnits="userSpaceOnUse" orient="auto"><path d="M ${fmt(pad)} ${fmt(half)} L ${fmt(half)} ${fmt(yTop)} L ${fmt(size - pad)} ${fmt(half)} L ${fmt(half)} ${fmt(yBot)} Z" fill="none" stroke="${strokeEsc}" stroke-width="${fmt(sw)}" stroke-linejoin="round"/></marker>`;
    }

    case "circle": {
      const r = Math.max(1, (size - sw) * 0.42);
      const refX = placement === "end" ? half + r : half - r;
      return `<marker id="${escapeXml(id)}" viewBox="0 0 ${fmt(size)} ${fmt(size)}" refX="${fmt(refX)}" refY="${fmt(half)}" markerWidth="${fmt(size)}" markerHeight="${fmt(size)}" markerUnits="userSpaceOnUse" orient="auto"><circle cx="${fmt(half)}" cy="${fmt(half)}" r="${fmt(r)}" fill="${strokeEsc}" stroke="none"/></marker>`;
    }

    case "circle_hollow": {
      const r = Math.max(1, (size - sw) * 0.42);
      // Anchor the ball's inner edge so the connector stops at the rim and the
      // outer rim lands on the target border.
      const refX = placement === "end" ? half - r : half + r;
      return `<marker id="${escapeXml(id)}" viewBox="0 0 ${fmt(size)} ${fmt(size)}" refX="${fmt(refX)}" refY="${fmt(half)}" markerWidth="${fmt(size)}" markerHeight="${fmt(size)}" markerUnits="userSpaceOnUse" orient="auto"><circle cx="${fmt(half)}" cy="${fmt(half)}" r="${fmt(r)}" fill="none" stroke="${strokeEsc}" stroke-width="${fmt(sw)}"/></marker>`;
    }

    case "bar": {
      const pad = sw * 0.5;
      return `<marker id="${escapeXml(id)}" viewBox="0 0 ${fmt(size)} ${fmt(size)}" refX="${fmt(half)}" refY="${fmt(half)}" markerWidth="${fmt(size)}" markerHeight="${fmt(size)}" markerUnits="userSpaceOnUse" orient="auto"><line x1="${fmt(half)}" y1="${fmt(pad)}" x2="${fmt(half)}" y2="${fmt(size - pad)}" stroke="${strokeEsc}" stroke-width="${fmt(sw)}" stroke-linecap="round"/></marker>`;
    }
  }
}

// ============================================================================
// REGION & CLIP-PATH SHAPE RENDERING
// ============================================================================

function buildCylinderSilhouettePath(
  x: number,
  y: number,
  w: number,
  h: number
): { bodyPath: string; rimPath: string } {
  const capRy = Math.min(14, Math.max(6, h * 0.14));
  const rx = w / 2;
  const topCy = y + capRy;
  const botCy = Math.max(topCy, y + h - capRy);
  const rightX = x + w;

  const bodyPath = `M ${fmt(x)} ${fmt(topCy)} A ${fmt(rx)} ${fmt(capRy)} 0 0 1 ${fmt(rightX)} ${fmt(topCy)} L ${fmt(rightX)} ${fmt(botCy)} A ${fmt(rx)} ${fmt(capRy)} 0 0 1 ${fmt(x)} ${fmt(botCy)} Z`;
  const rimPath = `M ${fmt(x)} ${fmt(topCy)} A ${fmt(rx)} ${fmt(capRy)} 0 0 0 ${fmt(rightX)} ${fmt(topCy)}`;
  return { bodyPath, rimPath };
}

function renderClipPathDef(region: SolvedRegion): string | null {
  const { x, y, width: w, height: h } = region.bounds;
  if (w <= 0 && h <= 0 && region.polygons.length === 0) {
    return null;
  }

  const clipId = `clip_${region.id}`;
  const def = region.entity.definition;

  if (def.mode === "parametric") {
    if (def.shape === "rectangle") {
      const rx = Math.min(Math.max(0, region.style.cornerRadius), w / 2, h / 2);
      const rxAttr = rx > 0 ? ` rx="${fmt(rx)}" ry="${fmt(rx)}"` : "";
      return `<clipPath id="${escapeXml(clipId)}"><rect x="${fmt(x)}" y="${fmt(y)}" width="${fmt(w)}" height="${fmt(h)}"${rxAttr}/></clipPath>`;
    }
    if (def.shape === "circle") {
      const r = Math.min(w, h) / 2;
      return `<clipPath id="${escapeXml(clipId)}"><circle cx="${fmt(x + w / 2)}" cy="${fmt(y + h / 2)}" r="${fmt(r)}"/></clipPath>`;
    }
    if (def.shape === "ellipse") {
      return `<clipPath id="${escapeXml(clipId)}"><ellipse cx="${fmt(x + w / 2)}" cy="${fmt(y + h / 2)}" rx="${fmt(w / 2)}" ry="${fmt(h / 2)}"/></clipPath>`;
    }
    if (def.shape === "cylinder") {
      const { bodyPath } = buildCylinderSilhouettePath(x, y, w, h);
      return `<clipPath id="${escapeXml(clipId)}"><path d="${bodyPath}"/></clipPath>`;
    }
    if (def.shape === "trapezoid") {
      const ring = region.polygons[0]?.[0];
      if (!ring || ring.length < 3) return null;
      return `<clipPath id="${escapeXml(clipId)}"><polygon points="${ringToPolygonPoints(ring)}"/></clipPath>`;
    }
    if (def.shape === "folded_corner") {
      const ring = region.polygons[0]?.[0];
      if (!ring || ring.length < 3) return null;
      return `<clipPath id="${escapeXml(clipId)}"><polygon points="${ringToPolygonPoints(ring)}"/></clipPath>`;
    }
    if (def.shape === "cut_corner") {
      const ring = region.polygons[0]?.[0];
      if (!ring || ring.length < 3) return null;
      return `<clipPath id="${escapeXml(clipId)}"><polygon points="${ringToPolygonPoints(ring)}"/></clipPath>`;
    }
  }

  if (def.mode === "derived" && !region.derivedFromBoolean && w > 0 && h > 0) {
    // Hairline rules paint as a single `<line>`, not a clipped surface.
    if (
      region.style.fill === "none" &&
      region.style.stroke !== "none" &&
      region.style.strokeWidth > 0 &&
      Math.min(w, h) <= HAIRLINE_RULE_MAX_PX
    ) {
      return null;
    }
    const maxCap = Math.min(w, h) <= 12 ? 2 : Math.min(w, h) / 2;
    const rx = Math.min(Math.max(0, region.style.cornerRadius), maxCap, w / 2, h / 2);
    const rxAttr = rx > 0 ? ` rx="${fmt(rx)}" ry="${fmt(rx)}"` : "";
    return `<clipPath id="${escapeXml(clipId)}"><rect x="${fmt(x)}" y="${fmt(y)}" width="${fmt(w)}" height="${fmt(h)}"${rxAttr}/></clipPath>`;
  }

  const d = multiPolygonToSvgPath(region.polygons);
  if (!d) return null;
  return `<clipPath id="${escapeXml(clipId)}"><path d="${d}" clip-rule="evenodd"/></clipPath>`;
}

function formatSurfaceStyleAttrs(style: ResolvedVisualStyle): string {
  const attrs: string[] = [];
  const hasFill = style.fill !== "none" && style.fillOpacity > 0;
  attrs.push(`fill="${hasFill ? escapeXml(style.fill) : "none"}"`);
  if (hasFill && style.fillOpacity < 1) {
    attrs.push(`fill-opacity="${fmt(style.fillOpacity)}"`);
  }

  const hasStroke = style.stroke !== "none" && style.strokeWidth > 0;
  if (hasStroke) {
    attrs.push(`stroke="${escapeXml(style.stroke)}"`);
    attrs.push(`stroke-width="${fmt(style.strokeWidth)}"`);
    if (style.strokeDash.length > 0) {
      attrs.push(
        `stroke-dasharray="${style.strokeDash.map((n) => fmt(n)).join(" ")}"`
      );
    }
  } else {
    attrs.push('stroke="none"');
  }

  return attrs.join(" ");
}

function renderRegionElement(region: SolvedRegion): string | null {
  const { x, y, width: w, height: h } = region.bounds;
  const style = region.style;

  const isInvisible =
    (style.fill === "none" || style.fillOpacity <= 0) &&
    (style.stroke === "none" || style.strokeWidth <= 0);
  if (isInvisible) return null;

  if ((w <= 0 || h <= 0) && region.polygons.length === 0) {
    return null;
  }

  const idAttr = escapeXml(region.id);
  const styleAttrs = formatSurfaceStyleAttrs(style);
  const def = region.entity.definition;

  if (def.mode === "parametric") {
    switch (def.shape) {
      case "rectangle": {
        if (w <= 0 || h <= 0) return null;
        const rx = Math.min(Math.max(0, style.cornerRadius), w / 2, h / 2);
        const rxAttr = rx > 0 ? ` rx="${fmt(rx)}" ry="${fmt(rx)}"` : "";
        return `<rect id="${idAttr}" x="${fmt(x)}" y="${fmt(y)}" width="${fmt(w)}" height="${fmt(h)}"${rxAttr} ${styleAttrs}/>`;
      }

      case "circle": {
        if (w <= 0 || h <= 0) return null;
        const r = Math.min(w, h) / 2;
        return `<circle id="${idAttr}" cx="${fmt(x + w / 2)}" cy="${fmt(y + h / 2)}" r="${fmt(r)}" ${styleAttrs}/>`;
      }

      case "ellipse": {
        if (w <= 0 || h <= 0) return null;
        return `<ellipse id="${idAttr}" cx="${fmt(x + w / 2)}" cy="${fmt(y + h / 2)}" rx="${fmt(w / 2)}" ry="${fmt(h / 2)}" ${styleAttrs}/>`;
      }

      case "cylinder": {
        if (w <= 0 || h <= 0) return null;
        const { bodyPath, rimPath } = buildCylinderSilhouettePath(x, y, w, h);
        const hasStroke = style.stroke !== "none" && style.strokeWidth > 0;
        const dashAttr =
          hasStroke && style.strokeDash.length > 0
            ? ` stroke-dasharray="${style.strokeDash.map((n) => fmt(n)).join(" ")}"`
            : "";
        const rimEl = hasStroke
          ? `<path d="${rimPath}" fill="none" stroke="${escapeXml(style.stroke)}" stroke-width="${fmt(style.strokeWidth)}"${dashAttr}/>`
          : "";
        return `<g id="${idAttr}" data-shape="cylinder"><path d="${bodyPath}" ${styleAttrs} stroke-linejoin="round"/>${rimEl}</g>`;
      }

      case "diamond":
      case "hexagon": {
        const d = multiPolygonToSvgPath(region.polygons);
        if (!d) return null;
        return `<path id="${idAttr}" d="${d}" fill-rule="evenodd" ${styleAttrs} stroke-linejoin="round"/>`;
      }

      case "trapezoid": {
        const ring = region.polygons[0]?.[0];
        if (!ring || ring.length < 3) return null;
        return `<polygon id="${idAttr}" points="${ringToPolygonPoints(ring)}" ${styleAttrs} stroke-linejoin="round"/>`;
      }

      case "cut_corner": {
        // Plain one-corner-cut pentagon (no fold crease), e.g. a UML frame tab.
        const ring = region.polygons[0]?.[0];
        if (!ring || ring.length < 3) return null;
        return `<polygon id="${idAttr}" points="${ringToPolygonPoints(ring)}" ${styleAttrs} stroke-linejoin="round"/>`;
      }

      case "folded_corner": {
        const ring = region.polygons[0]?.[0];
        if (!ring || ring.length < 3) return null;
        const hasStroke = style.stroke !== "none" && style.strokeWidth > 0;
        const dashAttr =
          hasStroke && style.strokeDash.length > 0
            ? ` stroke-dasharray="${style.strokeDash.map((n) => fmt(n)).join(" ")}"`
            : "";
        // Crease from the outer pentagon's fold vertices (v1 = top-cut, v2 = side-cut).
        const v1 = ring[1]!;
        const v2 = ring[2]!;
        const creasePath = `M ${fmt(v1[0])} ${fmt(v1[1])} L ${fmt(v1[0])} ${fmt(v2[1])} L ${fmt(v2[0])} ${fmt(v2[1])}`;
        const creaseEl = hasStroke
          ? `<path d="${creasePath}" fill="none" stroke="${escapeXml(style.stroke)}" stroke-width="${fmt(style.strokeWidth)}"${dashAttr} stroke-linejoin="round"/>`
          : "";
        return `<g id="${idAttr}" data-shape="folded_corner"><path d="${multiPolygonToSvgPath(region.polygons)}" fill-rule="evenodd" ${styleAttrs} stroke-linejoin="round"/>${creaseEl}</g>`;
      }
    }
  }

  // IntervalConstraint-derived rectangular region (e.g., UML activation bar / Gantt span)
  if (def.mode === "derived" && !region.derivedFromBoolean) {
    if (w <= 0 || h <= 0) return null;

    // A 1px hairline rule (e.g. a UML operand divider) renders as a single SVG
    // `<line>` on the centerline rather than a 1px-tall `<rect>`, whose two
    // stroked edges double/offset under `stroke-dasharray` antialiasing.
    if (
      style.fill === "none" &&
      style.stroke !== "none" &&
      style.strokeWidth > 0 &&
      Math.min(w, h) <= HAIRLINE_RULE_MAX_PX
    ) {
      const dashAttr =
        style.strokeDash.length > 0
          ? ` stroke-dasharray="${style.strokeDash.map((n) => fmt(n)).join(" ")}"`
          : "";
      const strokeAttr = `stroke="${escapeXml(style.stroke)}" stroke-width="${fmt(style.strokeWidth)}"${dashAttr} stroke-linecap="round"`;
      if (h <= w) {
        const lineCy = y + h / 2;
        return `<line id="${idAttr}" x1="${fmt(x)}" y1="${fmt(lineCy)}" x2="${fmt(x + w)}" y2="${fmt(lineCy)}" ${strokeAttr}/>`;
      }
      const lineCx = x + w / 2;
      return `<line id="${idAttr}" x1="${fmt(lineCx)}" y1="${fmt(y)}" x2="${fmt(lineCx)}" y2="${fmt(y + h)}" ${strokeAttr}/>`;
    }

    const maxCap = Math.min(w, h) <= 12 ? 2 : Math.min(w, h) / 2;
    const rx = Math.min(Math.max(0, style.cornerRadius), maxCap, w / 2, h / 2);
    const rxAttr = rx > 0 ? ` rx="${fmt(rx)}" ry="${fmt(rx)}"` : "";
    return `<rect id="${idAttr}" x="${fmt(x)}" y="${fmt(y)}" width="${fmt(w)}" height="${fmt(h)}"${rxAttr} ${styleAttrs}/>`;
  }

  // BooleanGeometry (`union`, `intersect`, `subtract`) & `boundary_driven` MultiPolygon rings
  const d = multiPolygonToSvgPath(region.polygons);
  if (!d) return null;
  return `<path id="${idAttr}" d="${d}" fill-rule="evenodd" ${styleAttrs} stroke-linejoin="round"/>`;
}

// ============================================================================
// PATH & GLYPH RENDERING
// ============================================================================

/**
 * Visible-stroke trim depth (in marker user units) for a closed hollow marker
 * head. The connector's stroke is shortened by this amount at that endpoint so
 * it stops at the marker's inner edge (where `refX` anchors) while the marker's
 * outer tip lands on the original target border (UML generalization /
 * realization / aggregation). Returns `0` for heads that legitimately sit on the
 * line (`arrow_filled` / `arrow_open` / `diamond` / `circle` / `bar` / `none`).
 */
function hollowMarkerStrokeTrim(
  markerType: MarkerType,
  size: number,
  strokeWidth: number
): number {
  const sw = Math.max(1, Math.min(strokeWidth, size * 0.35));
  switch (markerType) {
    case "triangle_hollow":
    case "diamond_hollow": {
      const pad = sw * 0.6;
      return Math.max(0, size - 2 * pad);
    }
    case "circle_hollow": {
      const r = Math.max(1, (size - sw) * 0.42);
      return 2 * r;
    }
    default:
      return 0;
  }
}

/** Shortens a polyline's first/last vertices by `startTrim` / `endTrim` units. */
function trimPolylineEndpoints(
  points: readonly { x: number; y: number }[],
  startTrim: number,
  endTrim: number
): Array<{ x: number; y: number }> {
  let pts = points.map((p) => ({ x: p.x, y: p.y }));

  if (startTrim > 0) {
    let remaining = startTrim;
    while (pts.length >= 2) {
      const a = pts[0]!;
      const b = pts[1]!;
      const segLen = Math.hypot(b.x - a.x, b.y - a.y);
      if (segLen <= 1e-9) {
        pts.shift();
        continue;
      }
      if (segLen > remaining) {
        const t = remaining / segLen;
        pts[0] = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
        remaining = 0;
        break;
      }
      remaining -= segLen;
      pts.shift();
    }
    if (remaining > 0) {
      const last = pts[pts.length - 1] ?? points[points.length - 1]!;
      pts = [
        { x: last.x, y: last.y },
        { x: last.x, y: last.y },
      ];
    }
  }

  if (endTrim > 0 && pts.length >= 2) {
    let remaining = endTrim;
    while (pts.length >= 2) {
      const a = pts[pts.length - 2]!;
      const b = pts[pts.length - 1]!;
      const segLen = Math.hypot(b.x - a.x, b.y - a.y);
      if (segLen <= 1e-9) {
        pts.pop();
        continue;
      }
      if (segLen > remaining) {
        const t = remaining / segLen;
        pts[pts.length - 1] = { x: b.x + (a.x - b.x) * t, y: b.y + (a.y - b.y) * t };
        remaining = 0;
        break;
      }
      remaining -= segLen;
      pts.pop();
    }
    if (remaining > 0) {
      const first = pts[0] ?? points[0]!;
      pts = [
        { x: first.x, y: first.y },
        { x: first.x, y: first.y },
      ];
    }
  }

  return pts;
}

function formatPolylinePoints(
  points: readonly { x: number; y: number }[]
): string {
  return points
    .map((p, idx) => `${idx === 0 ? "M" : "L"} ${fmt(p.x)} ${fmt(p.y)}`)
    .join(" ");
}

/**
 * Returns the connector `d`, trimming the visible stroke away from closed
 * hollow marker heads so the line never crosses their transparent interior.
 * Filled / open heads and non-polyline curves keep the exact solved geometry.
 */
function resolveVisibleStrokePathData(solvedPath: SolvedPath): string {
  const { style, entity } = solvedPath;
  if (
    style.markerSize <= 0 ||
    solvedPath.curveGeometry.kind !== "polyline" ||
    solvedPath.points.length < 2
  ) {
    return solvedPath.svgPathData;
  }

  const startTrim =
    entity.startMarker !== "none"
      ? hollowMarkerStrokeTrim(
          entity.startMarker,
          style.markerSize,
          style.strokeWidth
        )
      : 0;
  const endTrim =
    entity.endMarker !== "none"
      ? hollowMarkerStrokeTrim(
          entity.endMarker,
          style.markerSize,
          style.strokeWidth
        )
      : 0;

  if (startTrim <= 0 && endTrim <= 0) return solvedPath.svgPathData;
  // Never collapse a connector shorter than its marker heads.
  if (startTrim + endTrim >= solvedPath.totalLength - 0.5) {
    return solvedPath.svgPathData;
  }

  const trimmed = trimPolylineEndpoints(solvedPath.points, startTrim, endTrim);
  if (trimmed.length < 2) return solvedPath.svgPathData;
  return formatPolylinePoints(trimmed);
}

function renderPathElement(
  solvedPath: SolvedPath,
  startMarkerId: string | null,
  endMarkerId: string | null
): string | null {
  const style = solvedPath.style;
  if (
    !solvedPath.svgPathData ||
    solvedPath.points.length < 2 ||
    style.stroke === "none" ||
    style.strokeWidth <= 0
  ) {
    return null;
  }

  const attrs: string[] = [
    `id="${escapeXml(solvedPath.id)}"`,
    `d="${escapeXml(resolveVisibleStrokePathData(solvedPath))}"`,
    'fill="none"',
    `stroke="${escapeXml(style.stroke)}"`,
    `stroke-width="${fmt(style.strokeWidth)}"`,
    'stroke-linecap="round"',
    'stroke-linejoin="round"',
  ];

  if (style.strokeDash.length > 0) {
    attrs.push(
      `stroke-dasharray="${style.strokeDash.map((n) => fmt(n)).join(" ")}"`
    );
  }
  if (startMarkerId) {
    attrs.push(`marker-start="url(#${escapeXml(startMarkerId)})"`);
  }
  if (endMarkerId) {
    attrs.push(`marker-end="url(#${escapeXml(endMarkerId)})"`);
  }

  return `<path ${attrs.join(" ")}/>`;
}

function renderGlyphElement(glyph: SolvedGlyph): string | null {
  const payload = glyph.entity.content;
  const { x: boxX, y: boxY, width: boxW, height: boxH } = glyph.bounds;
  const style = glyph.style;

  const rawRotation = glyph.entity.rotation ?? 0;
  const isRotated =
    Number.isFinite(rawRotation) && Math.abs(rawRotation % 360) > 1e-6;
  const cx = boxX + boxW / 2;
  const cy = boxY + boxH / 2;
  const w = isRotated ? (glyph.unrotatedWidth ?? boxW) : boxW;
  const h = isRotated ? (glyph.unrotatedHeight ?? boxH) : boxH;
  const x = isRotated ? cx - w / 2 : boxX;
  const y = isRotated ? cy - h / 2 : boxY;
  const rotateAttr = isRotated
    ? ` transform="rotate(${fmt(rawRotation)} ${fmt(cx)} ${fmt(cy)})"`
    : "";

  if (payload.contentType === "text") {
    if ((w <= 0 && h <= 0) || payload.text.length === 0) {
      return null;
    }

    const lines = glyph.lines.length > 0 ? glyph.lines : [payload.text];
    const hasPill = Boolean(glyph.isPathAnchored);
    const padX = hasPill ? Math.min(Math.max(0, style.padding), 6) : 0;
    const padY = hasPill
      ? Math.min(Math.max(0, Math.round(style.padding / 2)), 4)
      : 0;

    const align = payload.align ?? "center";
    const textAnchor =
      align === "left" ? "start" : align === "right" ? "end" : "middle";
    const anchorX =
      align === "left"
        ? x + padX
        : align === "right"
          ? x + w - padX
          : x + w / 2;

    const lineAdvance = style.fontSize * style.lineHeight;
    const fontFamily = normalizeSvgFontFamily(style.fontFamily);

    const lineBaselineY = (idx: number): number =>
      y + padY + idx * lineAdvance + lineAdvance * 0.5 + style.fontSize * 0.35;

    const tspans = lines
      .map(
        (line, idx) =>
          `<tspan x="${fmt(anchorX)}" y="${fmt(lineBaselineY(idx))}">${escapeXml(line)}</tspan>`
      )
      .join("");

    const isUnderlined = payload.decoration === "underline";
    // `@resvg/resvg-js` v2.6.2 ignores `text-decoration="underline"`, so emit explicit
    // per-line `<line>` strokes aligned to each non-blank line.
    const underlineEl = isUnderlined
      ? lines
          .map((line, idx) => {
            if (line.trim().length === 0) return "";
            const lineWidth = measureTextRunWidth(
              line,
              style.fontSize,
              style.fontFamily,
              style.fontWeight
            );
            const startX =
              align === "left"
                ? anchorX
                : align === "right"
                  ? anchorX - lineWidth
                  : anchorX - lineWidth / 2;
            const uy = lineBaselineY(idx) + style.fontSize * 0.16;
            const sw = Math.max(1, style.fontSize * 0.075);
            return `<line x1="${fmt(startX)}" y1="${fmt(uy)}" x2="${fmt(startX + lineWidth)}" y2="${fmt(uy)}" stroke="${escapeXml(style.textColor)}" stroke-width="${fmt(sw)}" stroke-linecap="round"/>`;
          })
          .join("")
      : "";

    if (hasPill) {
      const hasPillFill = style.fill !== "none" && style.fillOpacity > 0;
      const pillFillAttr = hasPillFill
        ? `fill="${escapeXml(style.fill)}"${style.fillOpacity < 1 ? ` fill-opacity="${fmt(style.fillOpacity)}"` : ""}`
        : 'fill="none"';
      const hasExplicitPillStroke =
        glyph.entity.tokenOverrides?.stroke !== undefined &&
        style.stroke !== "none" &&
        style.strokeWidth > 0;
      const pillStrokeAttr = hasExplicitPillStroke
        ? ` stroke="${escapeXml(style.stroke)}" stroke-width="${fmt(style.strokeWidth)}"`
        : ' stroke="none"';
      const pillRx = Math.min(4, w / 2, h / 2);

      const pillRect = `<rect x="${fmt(x)}" y="${fmt(y)}" width="${fmt(w)}" height="${fmt(h)}" rx="${fmt(pillRx)}" ry="${fmt(pillRx)}" ${pillFillAttr}${pillStrokeAttr}/>`;
      const textEl = `<text font-family="${escapeXml(fontFamily)}" font-size="${fmt(style.fontSize)}" font-weight="${fmt(style.fontWeight)}" fill="${escapeXml(style.textColor)}" text-anchor="${textAnchor}">${tspans}</text>`;
      return `<g id="${escapeXml(glyph.id)}" data-glyph="edge-label"${rotateAttr}>${pillRect}${textEl}${underlineEl}</g>`;
    }

    if (isUnderlined) {
      const textEl = `<text font-family="${escapeXml(fontFamily)}" font-size="${fmt(style.fontSize)}" font-weight="${fmt(style.fontWeight)}" fill="${escapeXml(style.textColor)}" text-anchor="${textAnchor}">${tspans}</text>`;
      return `<g id="${escapeXml(glyph.id)}" data-decoration="underline"${rotateAttr}>${textEl}${underlineEl}</g>`;
    }

    return `<text id="${escapeXml(glyph.id)}"${rotateAttr} font-family="${escapeXml(fontFamily)}" font-size="${fmt(style.fontSize)}" font-weight="${fmt(style.fontWeight)}" fill="${escapeXml(style.textColor)}" text-anchor="${textAnchor}">${tspans}</text>`;
  }

  if (payload.contentType === "vector_icon") {
    if (w <= 0 || h <= 0) return null;
    return renderVectorIconGroup({
      id: glyph.id,
      iconKey: payload.iconKey,
      x,
      y,
      width: w,
      height: h,
      stroke: style.stroke,
      fill: style.fill,
      strokeWidth: style.strokeWidth > 0 ? style.strokeWidth : 1.75,
      ...(isRotated ? { rotation: { deg: rawRotation, cx, cy } } : {}),
    });
  }

  // raster_image
  if (w <= 0 || h <= 0) return null;
  return `<image id="${escapeXml(glyph.id)}" href="${escapeXml(payload.uri)}" x="${fmt(x)}" y="${fmt(y)}" width="${fmt(w)}" height="${fmt(h)}"${rotateAttr} preserveAspectRatio="xMidYMid meet"/>`;
}

// ============================================================================
// CLIP WRAPPING & DETERMINISTIC PAINT ORDER
// ============================================================================

function resolveEffectiveClipIds(
  explicitClipIds: readonly EntityID[] | undefined,
  entityId: EntityID,
  fieldId: EntityID,
  solved: SolvedSceneGraph,
  activeClipSet: ReadonlySet<EntityID>
): EntityID[] {
  if (explicitClipIds && explicitClipIds.length > 0) {
    return explicitClipIds.filter((cid) => activeClipSet.has(cid));
  }

  // Fallback Field-hierarchy walk if caller constructed SolvedSceneGraph manually
  const chain: EntityID[] = [];
  const visited = new Set<EntityID>([entityId]);
  let cursorRegionId = solved.fields[fieldId]?.entity.parentRegionId ?? null;

  while (cursorRegionId && !visited.has(cursorRegionId)) {
    visited.add(cursorRegionId);
    const reg = solved.regions[cursorRegionId];
    if (!reg) break;
    if (reg.entity.clipChildren && activeClipSet.has(reg.id)) {
      chain.push(reg.id);
    }
    cursorRegionId = solved.fields[reg.entity.fieldId]?.entity.parentRegionId ?? null;
  }

  return chain.reverse();
}

function wrapWithClipPaths(markup: string, clipIds: readonly EntityID[]): string {
  let current = markup;
  for (let i = clipIds.length - 1; i >= 0; i--) {
    const clipId = clipIds[i]!;
    current = `<g clip-path="url(#clip_${escapeXml(clipId)})">${current}</g>`;
  }
  return current;
}

interface PaintItem {
  id: EntityID;
  zIndex: number;
  primitiveOrder: 0 | 1 | 2;
  markup: string;
}

/**
 * Pure, deterministic SVG serializer for a `SolvedSceneGraph`.
 * Produces byte-identical `<svg>` markup honoring `(zIndex ASC, primitiveOrder ASC, id ASC)`.
 */
export function renderSvg(
  solved: SolvedSceneGraph,
  options?: SvgRenderOptions
): string {
  const canvasW = Math.max(1, roundCoord(solved.canvasBounds.width));
  const canvasH = Math.max(1, roundCoord(solved.canvasBounds.height));

  // 1. Collect directional `<marker>` definitions from renderable Paths
  const markerMap = new Map<string, MarkerSpec>();
  const pathMarkerRefs = new Map<
    EntityID,
    { startMarkerId: string | null; endMarkerId: string | null }
  >();

  for (const pathId of Object.keys(solved.paths).sort()) {
    const sp = solved.paths[pathId]!;
    const style = sp.style;
    const isRenderable =
      Boolean(sp.svgPathData) &&
      sp.points.length >= 2 &&
      style.stroke !== "none" &&
      style.strokeWidth > 0;

    let startMarkerId: string | null = null;
    let endMarkerId: string | null = null;

    if (isRenderable && style.markerSize > 0) {
      if (sp.entity.startMarker !== "none") {
        startMarkerId = buildMarkerId(
          sp.entity.startMarker,
          "start",
          style.markerSize,
          style.stroke,
          style.strokeWidth
        );
        if (!markerMap.has(startMarkerId)) {
          markerMap.set(startMarkerId, {
            id: startMarkerId,
            markerType: sp.entity.startMarker,
            placement: "start",
            size: style.markerSize,
            stroke: style.stroke,
            strokeWidth: style.strokeWidth,
          });
        }
      }

      if (sp.entity.endMarker !== "none") {
        endMarkerId = buildMarkerId(
          sp.entity.endMarker,
          "end",
          style.markerSize,
          style.stroke,
          style.strokeWidth
        );
        if (!markerMap.has(endMarkerId)) {
          markerMap.set(endMarkerId, {
            id: endMarkerId,
            markerType: sp.entity.endMarker,
            placement: "end",
            size: style.markerSize,
            stroke: style.stroke,
            strokeWidth: style.strokeWidth,
          });
        }
      }
    }

    pathMarkerRefs.set(pathId, { startMarkerId, endMarkerId });
  }

  // 2. Collect `<clipPath>` definitions for Regions with `clipChildren: true`
  const clipDefs: string[] = [];
  const activeClipRegionIds = new Set<EntityID>();

  for (const regionId of Object.keys(solved.regions).sort()) {
    const reg = solved.regions[regionId]!;
    if (!reg.entity.clipChildren) continue;
    const defMarkup = renderClipPathDef(reg);
    if (defMarkup) {
      clipDefs.push(defMarkup);
      activeClipRegionIds.add(regionId);
    }
  }

  const sortedMarkerDefs = [...markerMap.keys()]
    .sort()
    .map((id) => renderMarkerDef(markerMap.get(id)!));

  // 3. Flatten and sort all renderable primitives by (zIndex ASC, primitiveOrder ASC, id ASC)
  const paintQueue: PaintItem[] = [];

  for (const regionId of Object.keys(solved.regions).sort()) {
    const reg = solved.regions[regionId]!;
    const rawMarkup = renderRegionElement(reg);
    if (!rawMarkup) continue;
    const clipIds = resolveEffectiveClipIds(
      reg.clipRegionIds,
      reg.id,
      reg.entity.fieldId,
      solved,
      activeClipRegionIds
    );
    paintQueue.push({
      id: reg.id,
      zIndex: reg.entity.zIndex,
      primitiveOrder: 0,
      markup: wrapWithClipPaths(rawMarkup, clipIds),
    });
  }

  for (const pathId of Object.keys(solved.paths).sort()) {
    const sp = solved.paths[pathId]!;
    const refs = pathMarkerRefs.get(pathId) ?? {
      startMarkerId: null,
      endMarkerId: null,
    };
    const rawMarkup = renderPathElement(sp, refs.startMarkerId, refs.endMarkerId);
    if (!rawMarkup) continue;
    const clipIds = resolveEffectiveClipIds(
      sp.clipRegionIds,
      sp.id,
      sp.entity.fieldId,
      solved,
      activeClipRegionIds
    );
    paintQueue.push({
      id: sp.id,
      zIndex: sp.entity.zIndex,
      primitiveOrder: 1,
      markup: wrapWithClipPaths(rawMarkup, clipIds),
    });
  }

  for (const glyphId of Object.keys(solved.glyphs).sort()) {
    const sg = solved.glyphs[glyphId]!;
    const rawMarkup = renderGlyphElement(sg);
    if (!rawMarkup) continue;
    const clipIds = resolveEffectiveClipIds(
      sg.clipRegionIds,
      sg.id,
      sg.entity.fieldId,
      solved,
      activeClipRegionIds
    );
    paintQueue.push({
      id: sg.id,
      zIndex: sg.entity.zIndex,
      primitiveOrder: 2,
      markup: wrapWithClipPaths(rawMarkup, clipIds),
    });
  }

  paintQueue.sort(
    (a, b) =>
      a.zIndex - b.zIndex ||
      a.primitiveOrder - b.primitiveOrder ||
      a.id.localeCompare(b.id)
  );

  // 4. Assemble final self-contained SVG document
  const lines: string[] = [];
  lines.push(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${fmt(canvasW)} ${fmt(canvasH)}" width="${fmt(canvasW)}" height="${fmt(canvasH)}">`
  );

  if (options?.title) {
    lines.push(`  <title>${escapeXml(options.title)}</title>`);
  }

  if (sortedMarkerDefs.length > 0 || clipDefs.length > 0) {
    lines.push("  <defs>");
    for (const def of sortedMarkerDefs) {
      lines.push(`    ${def}`);
    }
    for (const def of clipDefs) {
      lines.push(`    ${def}`);
    }
    lines.push("  </defs>");
  }

  if (options?.includeBackground !== false) {
    const rootField = solved.fields[solved.rootFieldId];
    const bgFill = rootField?.style.fill;
    if (bgFill && bgFill !== "none") {
      lines.push(
        `  <rect id="canvas_bg" x="0" y="0" width="${fmt(canvasW)}" height="${fmt(canvasH)}" fill="${escapeXml(bgFill)}"/>`
      );
    }
  }

  for (const item of paintQueue) {
    lines.push(`  ${item.markup}`);
  }

  lines.push("</svg>");
  return `${lines.join("\n")}\n`;
}
