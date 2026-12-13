import type {
  ContainConstraint,
  EntityID,
  Glyph,
  MountConstraint,
  Region,
  UniversalDiagramSceneGraph,
} from "@udsg/schema";
import type { DesignTokenResolver, ResolvedVisualStyle } from "@udsg/tokens";
import { clamp, foldedCornerFoldSize, cutCornerCutSize, type CutCorner, type BoundingBox } from "./geometry.js";

// ============================================================================
// PASS 1 STATE & CONTRACTS
// ============================================================================

export interface MeasuredGlyph {
  id: EntityID;
  width: number;
  height: number;
  unrotatedWidth: number;
  unrotatedHeight: number;
  lines: string[];
  style: ResolvedVisualStyle;
  isContained: boolean;
}

export interface MeasuredRegion {
  id: EntityID;
  width: number;
  height: number;
  style: ResolvedVisualStyle;
  containConstraint?: ContainConstraint;
  /** Reserved top header band for anchored container titles (0 when none) */
  headerBandHeight?: number;
  /** Minimum container width required to fit the anchored header title */
  headerMinWidth?: number;
  /**
   * Per-side inward intrusion reserved for `MountConstraint`s straddling this
   * host's border (already folded into `width`/`height`). Pass 2 consumes it two
   * ways: `positionContainedChildren` shifts a `stack_v`/`stack_h`/`grid` host's
   * contained-child inner box by these insets, and `wrapFreeGroupContainers`
   * expands a `free` container's four edges by `pad + insets` — either way a wide
   * named port clears the host's own header/name content (and, for a `free` host,
   * its interior member `Region`s and their ports). Absent when no mount reserves
   * clearance.
   */
  mountInsets?: { left: number; right: number; top: number; bottom: number };
  /**
   * Minimum host edge length required along a face carrying `>= 2` same-edge
   * `MountConstraint`s (Milestone-22 §3), already folded into `width`/`height`.
   * `minMountHeight` floors the height for `left`/`right` faces (ports stack
   * vertically); `minMountWidth` floors the width for `top`/`bottom` faces.
   * Pass 2's `wrapFreeGroupContainers` re-applies the floor after recomputing a
   * `free` container's box from its members. Absent when the host carries fewer
   * than two mounts on every face.
   */
  minMountWidth?: number;
  minMountHeight?: number;
}

/**
 * Tolerance separating distinct `at` fractions from coincident/nearly-equal ones
 * when reserving a same-edge multi-mount host span (Milestone-22 §3). Shared with
 * Pass 2's coincident-cluster spreading so both passes agree on the grouping.
 */
export const MOUNT_AT_EPS = 1e-6;

/**
 * Minimum host edge length required so `>= 2` `MountConstraint`s sharing a host
 * face (`parentRegionId`, `position`) stay `REGION_OVERLAP`-free (Milestone-22
 * §3). Distinct `at` fractions must be far enough apart that the two adjacent
 * port spans (plus `clearance`) fit inside the fraction gap `Δat · L`; each
 * cluster of coincident/nearly-equal `at` values is instead spread in Pass 2 and
 * only needs its combined span reserved. End margins keep the extreme ports from
 * overhanging the host edge. `getDims` measures a mounted `Region` cycle-guarded.
 */
function computeMinMountFaceLength(
  hostMounts: readonly MountConstraint[],
  getDims: (id: EntityID) => { width: number; height: number },
  clearance: number,
  spaceXs: number
): { minWidth: number; minHeight: number } {
  const byPosition = new Map<string, MountConstraint[]>();
  for (const m of hostMounts) {
    const list = byPosition.get(m.position);
    if (list) list.push(m);
    else byPosition.set(m.position, [m]);
  }

  let minWidth = 0;
  let minHeight = 0;

  for (const [position, list] of byPosition) {
    if (list.length < 2) continue;
    const axisIsY = position === "left" || position === "right";
    const entries = list
      .map((m) => {
        const d = getDims(m.entityId);
        return {
          m,
          at: clamp(m.at ?? 0.5, 0, 1),
          span: axisIsY ? d.height : d.width,
          off: axisIsY ? (m.offset?.dy ?? 0) : (m.offset?.dx ?? 0),
        };
      })
      .sort((a, b) => a.at - b.at || a.m.entityId.localeCompare(b.m.entityId));

    let required = 0;

    // Distinct adjacent `at` pairs: the two port spans + `clearance` must fit in
    // the fraction gap `Δat · L` (offsets shift each port along the face).
    for (let i = 0; i + 1 < entries.length; i++) {
      const a = entries[i]!;
      const b = entries[i + 1]!;
      const dAt = b.at - a.at;
      if (dAt > MOUNT_AT_EPS) {
        const need = (a.span / 2 + b.span / 2 + clearance - (b.off - a.off)) / dAt;
        if (need > required) required = need;
      }
    }

    // Coincident/nearly-equal clusters are spread (Pass 2) so only their combined
    // span plus end margins must fit within the face.
    let i = 0;
    while (i < entries.length) {
      let j = i;
      while (
        j + 1 < entries.length &&
        entries[j + 1]!.at - entries[j]!.at <= MOUNT_AT_EPS
      ) {
        j++;
      }
      if (j > i) {
        let span = 0;
        for (let k = i; k <= j; k++) {
          span += entries[k]!.span;
          if (k > i) span += clearance;
        }
        span += 2 * spaceXs;
        if (span > required) required = span;
      }
      i = j + 1;
    }

    // End margins keep the extreme ports from overhanging the host edge.
    const first = entries[0]!;
    const last = entries[entries.length - 1]!;
    if (first.at > MOUNT_AT_EPS) {
      const need = (spaceXs + first.span / 2 - first.off) / first.at;
      if (need > required) required = need;
    }
    if (1 - last.at > MOUNT_AT_EPS) {
      const need = (spaceXs + last.span / 2 + last.off) / (1 - last.at);
      if (need > required) required = need;
    }

    required = Math.max(0, required);
    if (axisIsY) {
      if (required > minHeight) minHeight = required;
    } else if (required > minWidth) {
      minWidth = required;
    }
  }

  return { minWidth, minHeight };
}

export interface Pass1MeasurementState {
  fieldStyles: Map<EntityID, ResolvedVisualStyle>;
  pathStyles: Map<EntityID, ResolvedVisualStyle>;
  glyphs: Map<EntityID, MeasuredGlyph>;
  regions: Map<EntityID, MeasuredRegion>;
  containByParent: Map<EntityID, ContainConstraint>;
  containedChildIds: Set<EntityID>;
}

// ============================================================================
// DETERMINISTIC TYPOGRAPHIC METRICS & LINE WRAPPING
// ============================================================================

const NARROW_CHARS = new Set(["i", "l", "I", "1", "!", "|", ".", ",", ":", ";", "'", "`"]);
const PUNCT_CHARS = new Set(["(", ")", "[", "]", "{", "}", "-", "/", "\\", '"', "*", "?"]);
const WIDE_LOWER = new Set(["m", "w"]);
const EXTRA_WIDE_SYMBOLS = new Set(["@", "%"]);
const WIDE_SYMBOLS = new Set(["&", "+", "=", "<", ">", "~", "^", "$", "#"]);

function isMonospaceFont(fontFamily: string): boolean {
  const lower = fontFamily.toLowerCase();
  return (
    lower.includes("mono") ||
    lower.includes("fira") ||
    lower.includes("consolas") ||
    lower.includes("courier")
  );
}

function resolveWeightScale(fontWeight: number): number {
  if (fontWeight >= 700) return 1.06;
  if (fontWeight >= 600) return 1.04;
  return 1.0;
}

export function measureCharAdvance(
  ch: string,
  fontSize: number,
  isMono: boolean,
  weightScale: number
): number {
  const code = ch.codePointAt(0) ?? 0;
  if (code > 0x2e7f) {
    return fontSize * 1.0;
  }
  if (isMono) {
    return fontSize * 0.61;
  }
  if (ch === " ") return fontSize * 0.3;
  if (NARROW_CHARS.has(ch)) return fontSize * 0.34 * weightScale;
  if (PUNCT_CHARS.has(ch)) return fontSize * 0.4 * weightScale;
  if (EXTRA_WIDE_SYMBOLS.has(ch)) return fontSize * 0.98 * weightScale;
  if (WIDE_SYMBOLS.has(ch)) return fontSize * 0.74 * weightScale;
  if (WIDE_LOWER.has(ch)) return fontSize * 0.84 * weightScale;
  if (ch === "W") return fontSize * 1.02 * weightScale;
  if (ch === "M") return fontSize * 0.92 * weightScale;
  if (ch >= "0" && ch <= "9") return fontSize * 0.65 * weightScale;
  if (ch >= "A" && ch <= "Z") return fontSize * 0.72 * weightScale;
  return fontSize * 0.56 * weightScale;
}

export function measureTextRunWidth(
  text: string,
  fontSize: number,
  fontFamily: string,
  fontWeight: number
): number {
  if (text.length === 0) return 0;
  const isMono = isMonospaceFont(fontFamily);
  const weightScale = resolveWeightScale(fontWeight);
  let total = 0;
  for (const ch of text) {
    total += measureCharAdvance(ch, fontSize, isMono, weightScale);
  }
  return total;
}

function breakOversizedWord(
  word: string,
  maxWidth: number,
  fontSize: number,
  fontFamily: string,
  fontWeight: number
): string[] {
  const chunks: string[] = [];
  let current = "";
  let currentWidth = 0;
  const isMono = isMonospaceFont(fontFamily);
  const weightScale = resolveWeightScale(fontWeight);

  for (const ch of word) {
    const chWidth = measureCharAdvance(ch, fontSize, isMono, weightScale);
    if (current.length > 0 && currentWidth + chWidth > maxWidth) {
      chunks.push(current);
      current = ch;
      currentWidth = chWidth;
    } else {
      current += ch;
      currentWidth += chWidth;
    }
  }
  if (current.length > 0) {
    chunks.push(current);
  }
  return chunks.length > 0 ? chunks : [word];
}

export function wrapTextDeterministically(
  rawText: string,
  maxWidth: number | undefined,
  fontSize: number,
  fontFamily: string,
  fontWeight: number
): { lines: string[]; maxLineWidth: number } {
  const paragraphs = rawText.split(/\r?\n/);
  const lines: string[] = [];

  for (const paragraph of paragraphs) {
    if (!maxWidth || maxWidth <= 0 || paragraph.trim().length === 0) {
      lines.push(paragraph);
      continue;
    }

    const words = paragraph.trim().split(/\s+/);
    let currentLine = "";

    for (const word of words) {
      const wordWidth = measureTextRunWidth(word, fontSize, fontFamily, fontWeight);
      if (wordWidth > maxWidth) {
        if (currentLine.length > 0) {
          lines.push(currentLine);
          currentLine = "";
        }
        const pieces = breakOversizedWord(
          word,
          maxWidth,
          fontSize,
          fontFamily,
          fontWeight
        );
        for (let i = 0; i < pieces.length - 1; i++) {
          lines.push(pieces[i]!);
        }
        currentLine = pieces[pieces.length - 1] ?? "";
        continue;
      }

      const candidate = currentLine.length === 0 ? word : `${currentLine} ${word}`;
      const candidateWidth = measureTextRunWidth(
        candidate,
        fontSize,
        fontFamily,
        fontWeight
      );
      if (currentLine.length > 0 && candidateWidth > maxWidth) {
        lines.push(currentLine);
        currentLine = word;
      } else {
        currentLine = candidate;
      }
    }

    lines.push(currentLine);
  }

  if (lines.length === 0) {
    lines.push("");
  }

  let maxLineWidth = 0;
  for (const line of lines) {
    const w = measureTextRunWidth(line, fontSize, fontFamily, fontWeight);
    if (w > maxLineWidth) maxLineWidth = w;
  }

  return { lines, maxLineWidth };
}

// ============================================================================
// INSCRIBED PARAMETRIC SHAPE GEOMETRY
// ============================================================================

/**
 * Normalizes a trapezoid `topWidthRatio` into inscribed-fit terms:
 * - `k` is the narrow-to-wide edge ratio in `[0, 1]` (orientation agnostic).
 * - `kW` floors `k` at `0.4` so the outer width never blows up.
 * - `fStar` is the fractional distance from the narrow edge at which the interior
 *   width reaches `kW * outerWidth` (0 for standard frustums).
 */
function trapezoidRatios(topWidthRatio?: number): {
  k: number;
  kW: number;
  fStar: number;
} {
  const r = topWidthRatio !== undefined ? topWidthRatio : 0.6;
  const raw = r <= 1 ? r : 1 / r;
  const k = Math.min(1, Math.max(0, Number.isFinite(raw) ? raw : 1));
  const kW = Math.max(k, 0.4);
  const fStar = k >= 0.4 - 1e-9 ? 0 : (kW - k) / (1 - k);
  return { k, kW, fStar };
}

export function expandForInscribedShape(
  shape:
    | "rectangle"
    | "circle"
    | "ellipse"
    | "diamond"
    | "hexagon"
    | "cylinder"
    | "trapezoid"
    | "folded_corner"
    | "cut_corner",
  contentWidth: number,
  contentHeight: number,
  padding: number,
  topWidthRatio?: number,
  foldRatio?: number,
  cutRatio?: number,
  cutCorner?: CutCorner
): { width: number; height: number } {
  const innerW = contentWidth + 2 * padding;
  const innerH = contentHeight + 2 * padding;

  switch (shape) {
    case "rectangle":
      return { width: innerW, height: innerH };

    case "circle": {
      const diameter = Math.max(innerW, innerH) * Math.SQRT2;
      return { width: diameter, height: diameter };
    }

    case "ellipse":
      // Circumscribed ellipse around (innerW, innerH) has axes sqrt(2) * inner
      return {
        width: innerW * Math.SQRT2,
        height: innerH * Math.SQRT2,
      };

    case "diamond":
      // Rhombus satisfies (contentW / W) + (contentH / H) <= 1 for all padding >= 0
      return {
        width: contentWidth * 2 + 2 * padding,
        height: contentHeight * 2 + 2 * padding,
      };

    case "hexagon":
      // Side caps inset 18% on each side -> central flat span is 64% of total width
      return {
        width: innerW / 0.64,
        height: innerH,
      };

    case "cylinder": {
      const capRy = Math.min(14, Math.max(8, innerH * 0.16));
      return {
        width: innerW,
        height: innerH + 2.6 * capRy,
      };
    }

    case "trapezoid": {
      const { kW, fStar } = trapezoidRatios(topWidthRatio);
      const width = innerW / Math.max(kW, 1e-6);
      // Standard frustums keep compact tier height; sharp frustums / apexes grow
      // vertically so the centered content band clears both sloped walls.
      const height =
        fStar <= 1e-9 ? innerH : innerH / Math.max(1e-3, 1 - 2 * fStar);
      return { width, height };
    }

    case "folded_corner": {
      // Invert the right-fold clearance: `w - f - 2*pad >= contentWidth` where
      // `f = r * min(w, h)` and `pad` is already folded into `innerW`/`innerH`.
      const r = Math.min(0.45, Math.max(0.05, foldRatio ?? 0.18));
      const width =
        innerW >= innerH * (1 - r) ? innerW + r * innerH : innerW / (1 - r);
      return { width, height: innerH };
    }

    case "cut_corner": {
      // Same inversion as `folded_corner` (a one-corner cut), with `cutRatio`
      // clamped to `[0.05, 0.5]`; over-reserving is harmless for the annotation.
      const r = Math.min(0.5, Math.max(0.05, cutRatio ?? 0.4));
      const width =
        innerW >= innerH * (1 - r) ? innerW + r * innerH : innerW / (1 - r);
      return { width, height: innerH };
    }
  }
}

/**
 * Computes the safe inscribed inner content box of a solved `Region` for child placement.
 */
export function computeInscribedInnerBox(
  region: Region,
  outerBounds: BoundingBox,
  padding: number
): BoundingBox {
  const { x, y, width: w, height: h } = outerBounds;
  const shape =
    region.definition.mode === "parametric"
      ? region.definition.shape
      : "rectangle";

  switch (shape) {
    case "rectangle": {
      const iw = Math.max(0, w - 2 * padding);
      const ih = Math.max(0, h - 2 * padding);
      return { x: x + (w - iw) / 2, y: y + (h - ih) / 2, width: iw, height: ih };
    }

    case "circle": {
      const inscribedSide = Math.min(w, h) / Math.SQRT2;
      const side = Math.max(0, inscribedSide - 2 * padding);
      return {
        x: x + (w - side) / 2,
        y: y + (h - side) / 2,
        width: side,
        height: side,
      };
    }

    case "ellipse": {
      const inscribedW = w / Math.SQRT2;
      const inscribedH = h / Math.SQRT2;
      const iw = Math.max(0, inscribedW - 2 * padding);
      const ih = Math.max(0, inscribedH - 2 * padding);
      return { x: x + (w - iw) / 2, y: y + (h - ih) / 2, width: iw, height: ih };
    }

    case "diamond": {
      const iw = Math.max(0, (w - 2 * padding) / 2);
      const ih = Math.max(0, (h - 2 * padding) / 2);
      return { x: x + (w - iw) / 2, y: y + (h - ih) / 2, width: iw, height: ih };
    }

    case "hexagon": {
      const flatW = w * 0.64;
      const iw = Math.max(0, flatW - 2 * padding);
      const ih = Math.max(0, h - 2 * padding);
      return { x: x + (w - iw) / 2, y: y + (h - ih) / 2, width: iw, height: ih };
    }

    case "cylinder": {
      const capRy = Math.min(14, Math.max(6, h * 0.14));
      const topClearance = 1.85 * capRy;
      const bottomClearance = 0.75 * capRy;
      const iw = Math.max(0, w - 2 * padding);
      const availableBodyH = Math.max(0, h - topClearance - bottomClearance);
      const ih = Math.max(0, availableBodyH - 2 * padding);
      return {
        x: x + (w - iw) / 2,
        y: y + topClearance + Math.max(0, availableBodyH - ih) / 2,
        width: iw,
        height: ih,
      };
    }

    case "trapezoid": {
      const { kW, fStar } = trapezoidRatios(
        region.definition.mode === "parametric"
          ? region.definition.topWidthRatio
          : undefined
      );
      const iw = Math.max(0, kW * w - 2 * padding);
      const ih = Math.max(0, h * (1 - 2 * fStar) - 2 * padding);
      return { x: x + (w - iw) / 2, y: y + (h - ih) / 2, width: iw, height: ih };
    }

    case "folded_corner": {
      const f = foldedCornerFoldSize(
        region.definition.mode === "parametric"
          ? region.definition.foldRatio
          : undefined,
        w,
        h
      );
      const iw = Math.max(0, w - f - 2 * padding);
      const ih = Math.max(0, h - 2 * padding);
      return { x: x + padding, y: y + padding, width: iw, height: ih };
    }

    case "cut_corner": {
      const f = cutCornerCutSize(
        region.definition.mode === "parametric"
          ? region.definition.cutRatio
          : undefined,
        w,
        h
      );
      const cutCorner =
        region.definition.mode === "parametric"
          ? region.definition.cutCorner
          : undefined;
      const onRight =
        cutCorner !== "top-left" && cutCorner !== "bottom-left";
      const iw = Math.max(0, w - f - 2 * padding);
      const ih = Math.max(0, h - 2 * padding);
      return {
        x: onRight ? x + padding : x + f + padding,
        y: y + padding,
        width: iw,
        height: ih,
      };
    }
  }
}

// ============================================================================
// PASS 1 ENTRY POINT
// ============================================================================

function computeRotatedGlyphAabb(
  unrotatedWidth: number,
  unrotatedHeight: number,
  rotationDeg: number | undefined
): { width: number; height: number } {
  const deg =
    rotationDeg !== undefined && Number.isFinite(rotationDeg)
      ? rotationDeg % 360
      : 0;
  if (Math.abs(deg) <= 1e-6 || (unrotatedWidth === 0 && unrotatedHeight === 0)) {
    return { width: unrotatedWidth, height: unrotatedHeight };
  }
  const rad = (deg * Math.PI) / 180;
  const rawCos = Math.abs(Math.cos(rad));
  const rawSin = Math.abs(Math.sin(rad));
  const absCos = rawCos <= 1e-12 ? 0 : rawCos >= 1 - 1e-12 ? 1 : rawCos;
  const absSin = rawSin <= 1e-12 ? 0 : rawSin >= 1 - 1e-12 ? 1 : rawSin;
  return {
    width: unrotatedWidth * absCos + unrotatedHeight * absSin,
    height: unrotatedWidth * absSin + unrotatedHeight * absCos,
  };
}

function measureGlyph(
  glyph: Glyph,
  style: ResolvedVisualStyle,
  isContained: boolean,
  hasPillPadding: boolean
): MeasuredGlyph {
  const payload = glyph.content;

  if (payload.contentType === "text") {
    const { lines, maxLineWidth } = wrapTextDeterministically(
      payload.text,
      payload.maxWidth,
      style.fontSize,
      style.fontFamily,
      style.fontWeight
    );
    const lineAdvance = style.fontSize * style.lineHeight;
    const rawHeight = lines.length * lineAdvance;

    // Path-anchored labels (e.g., edge badges) include compact pill clearance
    const padX = hasPillPadding ? Math.min(Math.max(0, style.padding), 6) : 0;
    const padY = hasPillPadding
      ? Math.min(Math.max(0, Math.round(style.padding / 2)), 4)
      : 0;

    const unrotatedWidth = payload.text.length === 0 ? 0 : maxLineWidth + 2 * padX;
    const unrotatedHeight = payload.text.length === 0 ? 0 : rawHeight + 2 * padY;
    const { width, height } = computeRotatedGlyphAabb(
      unrotatedWidth,
      unrotatedHeight,
      glyph.rotation
    );

    return {
      id: glyph.id,
      width,
      height,
      unrotatedWidth,
      unrotatedHeight,
      lines,
      style,
      isContained,
    };
  }

  if (payload.contentType === "vector_icon") {
    const baseSize = style.size > 0 ? style.size : 20;
    const aspect =
      payload.aspectRatio && payload.aspectRatio > 0 ? payload.aspectRatio : 1;
    const unrotatedWidth = aspect >= 1 ? baseSize * aspect : baseSize;
    const unrotatedHeight = aspect >= 1 ? baseSize : baseSize / aspect;
    const { width, height } = computeRotatedGlyphAabb(
      unrotatedWidth,
      unrotatedHeight,
      glyph.rotation
    );
    return {
      id: glyph.id,
      width,
      height,
      unrotatedWidth,
      unrotatedHeight,
      lines: [],
      style,
      isContained,
    };
  }

  // raster_image
  const baseSize = style.size > 0 ? style.size : 48;
  const aspect = payload.aspectRatio > 0 ? payload.aspectRatio : 1;
  const unrotatedWidth = baseSize * aspect;
  const unrotatedHeight = baseSize;
  const { width, height } = computeRotatedGlyphAabb(
    unrotatedWidth,
    unrotatedHeight,
    glyph.rotation
  );
  return {
    id: glyph.id,
    width,
    height,
    unrotatedWidth,
    unrotatedHeight,
    lines: [],
    style,
    isContained,
  };
}

/**
 * Pass 1 — Bottom-Up Intrinsic Measurement:
 * 1. Resolves design tokens for every primitive.
 * 2. Measures leaf `Glyph`s deterministically (character-width wrapping & icon aspect ratios).
 * 3. Propagates `ContainConstraint`s bottom-up in post-order with inscribed shape bounds.
 */
export function runPass1Measure(
  sceneGraph: UniversalDiagramSceneGraph,
  resolver: DesignTokenResolver
): Pass1MeasurementState {
  const fieldStyles = new Map<EntityID, ResolvedVisualStyle>();
  const pathStyles = new Map<EntityID, ResolvedVisualStyle>();
  const glyphs = new Map<EntityID, MeasuredGlyph>();
  const regions = new Map<EntityID, MeasuredRegion>();
  const containByParent = new Map<EntityID, ContainConstraint>();
  const containedChildIds = new Set<EntityID>();
  const pathAnchoredGlyphIds = new Set<EntityID>();
  const mountsByParent = new Map<EntityID, MountConstraint[]>();

  for (const constraint of sceneGraph.operators.constraints) {
    if (constraint.type === "contain") {
      containByParent.set(constraint.parentRegionId, constraint);
      for (const childId of constraint.childIds) {
        containedChildIds.add(childId);
      }
    } else if (constraint.type === "mount") {
      const list = mountsByParent.get(constraint.parentRegionId) ?? [];
      list.push(constraint);
      mountsByParent.set(constraint.parentRegionId, list);
    } else if (
      constraint.type === "anchor" &&
      Boolean(sceneGraph.entities.paths[constraint.targetId])
    ) {
      pathAnchoredGlyphIds.add(constraint.entityId);
    }
  }

  for (const fieldId of Object.keys(sceneGraph.entities.fields).sort()) {
    const field = sceneGraph.entities.fields[fieldId]!;
    fieldStyles.set(fieldId, resolver.resolveEntityStyle(field));
  }

  for (const pathId of Object.keys(sceneGraph.entities.paths).sort()) {
    const path = sceneGraph.entities.paths[pathId]!;
    pathStyles.set(pathId, resolver.resolveEntityStyle(path));
  }

  for (const glyphId of Object.keys(sceneGraph.entities.glyphs).sort()) {
    const glyph = sceneGraph.entities.glyphs[glyphId]!;
    const style = resolver.resolveEntityStyle(glyph);
    const isContained = containedChildIds.has(glyphId);
    const hasPillPadding = !isContained && pathAnchoredGlyphIds.has(glyphId);
    glyphs.set(glyphId, measureGlyph(glyph, style, isContained, hasPillPadding));
  }

  // Detect container `Region`s that reserve a top header band for an anchored title
  // `Glyph` (ContainConstraint with >= 1 child Region + a `top`/`top-left`/`top-right` anchor).
  const headerAnchorsByRegion = new Map<EntityID, EntityID[]>();
  for (const constraint of sceneGraph.operators.constraints) {
    if (constraint.type !== "anchor") continue;
    if (
      constraint.position !== "top" &&
      constraint.position !== "top-left" &&
      constraint.position !== "top-right"
    ) {
      continue;
    }
    const contain = containByParent.get(constraint.targetId);
    if (!contain) continue;
    if (
      !contain.childIds.some((cid) => Boolean(sceneGraph.entities.regions[cid]))
    ) {
      continue;
    }
    if (!glyphs.has(constraint.entityId)) continue;
    const list = headerAnchorsByRegion.get(constraint.targetId) ?? [];
    list.push(constraint.entityId);
    headerAnchorsByRegion.set(constraint.targetId, list);
  }

  const visiting = new Set<EntityID>();

  const getChildDimensions = (
    entityId: EntityID
  ): { width: number; height: number } => {
    const glyph = glyphs.get(entityId);
    if (glyph) {
      return { width: glyph.width, height: glyph.height };
    }
    const regionEntity = sceneGraph.entities.regions[entityId];
    if (regionEntity) {
      const measured = measureRegionPostOrder(regionEntity);
      return { width: measured.width, height: measured.height };
    }
    return { width: 0, height: 0 };
  };

  const measureRegionPostOrder = (region: Region): MeasuredRegion => {
    const existing = regions.get(region.id);
    if (existing) return existing;

    const style = resolver.resolveEntityStyle(region);
    const contain = containByParent.get(region.id);

    if (visiting.has(region.id)) {
      // Defensive cycle guard
      const fallback: MeasuredRegion = {
        id: region.id,
        width: 64,
        height: 40,
        style,
      };
      regions.set(region.id, fallback);
      return fallback;
    }

    visiting.add(region.id);

    let width = 0;
    let height = 0;
    let headerBandHeight = 0;
    let headerMinWidth = 0;

    if (contain && contain.childIds.length > 0) {
      const padding = resolver.resolveNumericToken(
        contain.paddingToken,
        style.padding
      );
      const gap = contain.gapToken
        ? resolver.resolveNumericToken(contain.gapToken, style.gap)
        : style.gap;

      const childDims = contain.childIds.map((id) => getChildDimensions(id));

      let contentWidth = 0;
      let contentHeight = 0;

      if (contain.layout === "stack_v") {
        for (const d of childDims) {
          if (d.width > contentWidth) contentWidth = d.width;
          contentHeight += d.height;
        }
        contentHeight += Math.max(0, childDims.length - 1) * gap;
      } else if (contain.layout === "stack_h") {
        for (const d of childDims) {
          contentWidth += d.width;
          if (d.height > contentHeight) contentHeight = d.height;
        }
        contentWidth += Math.max(0, childDims.length - 1) * gap;
      } else if (contain.layout === "grid") {
        const cols = Math.max(1, Math.ceil(Math.sqrt(childDims.length)));
        const rows = Math.ceil(childDims.length / cols);
        const colWidths = new Array<number>(cols).fill(0);
        const rowHeights = new Array<number>(rows).fill(0);

        childDims.forEach((d, idx) => {
          const r = Math.floor(idx / cols);
          const c = idx % cols;
          if (d.width > colWidths[c]!) colWidths[c] = d.width;
          if (d.height > rowHeights[r]!) rowHeights[r] = d.height;
        });

        contentWidth =
          colWidths.reduce((s, v) => s + v, 0) + Math.max(0, cols - 1) * gap;
        contentHeight =
          rowHeights.reduce((s, v) => s + v, 0) + Math.max(0, rows - 1) * gap;
      } else {
        // layout === "free": conservative intrinsic estimate; Pass 2 wraps exact solved child coordinates
        for (const d of childDims) {
          if (d.width > contentWidth) contentWidth = d.width;
          contentHeight += d.height;
        }
        contentHeight += Math.max(0, childDims.length - 1) * gap;
      }

      const shape =
        region.definition.mode === "parametric"
          ? region.definition.shape
          : "rectangle";

      const headerGlyphIds = headerAnchorsByRegion.get(region.id);
      if (headerGlyphIds && headerGlyphIds.length > 0) {
        const spaceSm = resolver.resolveNumericToken("space.sm", 8);
        let maxGlyphH = 0;
        let maxGlyphW = 0;
        for (const gid of headerGlyphIds) {
          const mg = glyphs.get(gid);
          if (!mg) continue;
          if (mg.height > maxGlyphH) maxGlyphH = mg.height;
          if (mg.width > maxGlyphW) maxGlyphW = mg.width;
        }
        headerBandHeight =
          maxGlyphH + spaceSm + Math.max(0, spaceSm - padding);
        // Reserve enough horizontal room for the title inset symmetrically on both
        // sides by `max(space.sm, padding)` so top-left/top-right titles never overflow.
        headerMinWidth = maxGlyphW + 2 * Math.max(spaceSm, padding);
        contentHeight += headerBandHeight;
        if (headerMinWidth > contentWidth) contentWidth = headerMinWidth;
      }

      const expanded = expandForInscribedShape(
        shape,
        contentWidth,
        contentHeight,
        padding,
        region.definition.mode === "parametric"
          ? region.definition.topWidthRatio
          : undefined,
        region.definition.mode === "parametric"
          ? region.definition.foldRatio
          : undefined,
        region.definition.mode === "parametric"
          ? region.definition.cutRatio
          : undefined,
        region.definition.mode === "parametric"
          ? region.definition.cutCorner
          : undefined
      );
      width = expanded.width;
      height = expanded.height;
    } else if (region.definition.mode === "parametric") {
      if (region.definition.shape === "circle") {
        const defaultDiameter = Math.max(36, style.padding * 2.5);
        const explicitDiameter = Math.max(
          region.definition.width ?? 0,
          region.definition.height ?? 0
        );
        const d = explicitDiameter > 0 ? explicitDiameter : defaultDiameter;
        width = d;
        height = d;
      } else {
        width =
          region.definition.width !== undefined
            ? region.definition.width
            : Math.max(48, style.padding * 4);
        height =
          region.definition.height !== undefined
            ? region.definition.height
            : Math.max(32, style.padding * 2.5);
      }
    }

    if (region.definition.mode === "parametric") {
      if (region.definition.width !== undefined) {
        width = Math.max(width, region.definition.width);
      }
      if (region.definition.height !== undefined) {
        height = Math.max(height, region.definition.height);
      }
      if (region.definition.shape === "circle") {
        const diameter = Math.max(width, height);
        width = diameter;
        height = diameter;
      }
    }

    // Reserve per-side inward intrusion for `MountConstraint`s straddling this
    // host's border (Milestone-22 §1). A mounted `Region` straddles the host edge
    // and intrudes `mountSize/2 ± offset` inward; when that exceeds the declared
    // container padding the host's own header/name content is overlapped. Grow the
    // host outward on the intruded faces (with a `space.xs` clearance) so Pass 2
    // can re-apply the reserve by the same amount — a `stack_v`/`stack_h`/`grid`
    // host shifts its contained-child inner box per-side (`positionContainedChildren`),
    // a `free` host expands its four edges per-side (`wrapFreeGroupContainers`), so
    // content stays put and the host expands just enough to clear the port. This
    // per-side reserve never bloats a perpendicular face — only the §3 same-edge
    // span floor below extends a face's *length*. Mounted dimensions are measured
    // first (cycle-guarded via `visiting`).
    let mountInsets: { left: number; right: number; top: number; bottom: number } | undefined;
    let minMountWidth = 0;
    let minMountHeight = 0;
    const hostMounts = mountsByParent.get(region.id);
    if (hostMounts && hostMounts.length > 0) {
      const spaceXs = resolver.resolveNumericToken("space.xs", 4);
      const declaredPad = contain
        ? resolver.resolveNumericToken(contain.paddingToken, style.padding)
        : style.padding;

      let maxInLeft = 0;
      let maxInRight = 0;
      let maxInTop = 0;
      let maxInBottom = 0;
      for (const m of hostMounts) {
        const dims = getChildDimensions(m.entityId);
        const dx = m.offset?.dx ?? 0;
        const dy = m.offset?.dy ?? 0;
        if (m.position === "left") {
          maxInLeft = Math.max(maxInLeft, Math.max(0, dims.width / 2 + dx));
        } else if (m.position === "right") {
          maxInRight = Math.max(maxInRight, Math.max(0, dims.width / 2 - dx));
        } else if (m.position === "top") {
          maxInTop = Math.max(maxInTop, Math.max(0, dims.height / 2 + dy));
        } else {
          maxInBottom = Math.max(maxInBottom, Math.max(0, dims.height / 2 - dy));
        }
      }

      const extraLeft = Math.max(0, maxInLeft + spaceXs - declaredPad);
      const extraRight = Math.max(0, maxInRight + spaceXs - declaredPad);
      const extraTop = Math.max(0, maxInTop + spaceXs - declaredPad);
      const extraBottom = Math.max(0, maxInBottom + spaceXs - declaredPad);

      if (extraLeft + extraRight + extraTop + extraBottom > 0) {
        width += extraLeft + extraRight;
        height += extraTop + extraBottom;
        mountInsets = {
          left: extraLeft,
          right: extraRight,
          top: extraTop,
          bottom: extraBottom,
        };
      }

      // §3: reserve the minimum host edge length when `>= 2` mounts share a face
      // with distinct `at` fractions (coincident clusters are spread in Pass 2),
      // so sibling ports on the same border never overlap. `minMountHeight` floors
      // the `left`/`right` faces; `minMountWidth` floors the `top`/`bottom` faces.
      const faceFloor = computeMinMountFaceLength(
        hostMounts,
        getChildDimensions,
        spaceXs,
        spaceXs
      );
      minMountWidth = faceFloor.minWidth;
      minMountHeight = faceFloor.minHeight;
      if (minMountHeight > height) height = minMountHeight;
      if (minMountWidth > width) width = minMountWidth;
    }

    visiting.delete(region.id);

    const measured: MeasuredRegion = {
      id: region.id,
      width,
      height,
      style,
      ...(contain ? { containConstraint: contain } : {}),
      ...(headerBandHeight > 0 ? { headerBandHeight } : {}),
      ...(headerMinWidth > 0 ? { headerMinWidth } : {}),
      ...(mountInsets ? { mountInsets } : {}),
      ...(minMountWidth > 0 ? { minMountWidth } : {}),
      ...(minMountHeight > 0 ? { minMountHeight } : {}),
    };
    regions.set(region.id, measured);
    return measured;
  };

  for (const regionId of Object.keys(sceneGraph.entities.regions).sort()) {
    measureRegionPostOrder(sceneGraph.entities.regions[regionId]!);
  }

  return {
    fieldStyles,
    pathStyles,
    glyphs,
    regions,
    containByParent,
    containedChildIds,
  };
}
