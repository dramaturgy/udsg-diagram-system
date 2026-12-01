import type { BaseEntity } from "@udsg/schema";

// ============================================================================
// 1. TOKEN DICTIONARY & RESOLVED STYLE TYPES
// ============================================================================

export type TokenValue = string | number | number[];

export interface TokenDictionary {
  themeId: string;
  version: string;
  primitives: Record<string, unknown>;
  semanticRoles: Record<string, Record<string, TokenValue>>;
}

export interface ResolvedVisualStyle {
  // Surface & Geometry
  fill: string;
  fillOpacity: number;
  cornerRadius: number;
  padding: number;
  gap: number;

  // Stroke & Markers
  stroke: string;
  strokeWidth: number;
  strokeDash: number[];
  markerSize: number;

  // Typography & Icons
  textColor: string;
  fontFamily: string;
  fontSize: number;
  fontWeight: number;
  lineHeight: number;
  size: number;
}

const DEFAULT_FALLBACK_STYLE: ResolvedVisualStyle = {
  fill: "#FFFFFF",
  fillOpacity: 1,
  cornerRadius: 4,
  padding: 12,
  gap: 8,
  stroke: "#334155",
  strokeWidth: 1.5,
  strokeDash: [],
  markerSize: 8,
  textColor: "#0F172A",
  fontFamily: "sans-serif",
  fontSize: 14,
  fontWeight: 500,
  lineHeight: 1.3,
  size: 20,
};

// ============================================================================
// 2. TOKEN RESOLVER ENGINE
// ============================================================================

export class DesignTokenResolver {
  private dictionary: TokenDictionary;
  private aliasCache = new Map<string, TokenValue>();
  private roleCache = new Map<string, ResolvedVisualStyle>();

  constructor(dictionary: TokenDictionary) {
    this.dictionary = dictionary;
  }

  /**
   * Swaps the active theme dictionary and clears memoization caches.
   */
  public setTheme(dictionary: TokenDictionary): void {
    this.dictionary = dictionary;
    this.aliasCache.clear();
    this.roleCache.clear();
  }

  /**
   * Resolves a complete visual style object for any UDSG Entity,
   * merging: System Defaults -> Base Semantic Role -> Entity Token Overrides.
   */
  public resolveEntityStyle(entity: BaseEntity): ResolvedVisualStyle {
    const baseRoleStyle = this.resolveSemanticRole(entity.semanticRole);

    if (!entity.tokenOverrides || Object.keys(entity.tokenOverrides).length === 0) {
      return baseRoleStyle;
    }

    // Apply entity-level overrides (supports both raw values and "{...}" token references)
    const resolvedOverrides: Record<string, TokenValue> = {};
    for (const [prop, rawVal] of Object.entries(entity.tokenOverrides)) {
      resolvedOverrides[prop] = this.resolveValue(rawVal);
    }

    return {
      ...baseRoleStyle,
      ...resolvedOverrides,
    } as ResolvedVisualStyle;
  }

  /**
   * Resolves a spacing or numeric layout token used by the Constraint Solver
   * (e.g., "space.md" or "{primitives.space.md}" -> 16).
   */
  public resolveNumericToken(tokenRef: string | number, fallback = 0): number {
    if (typeof tokenRef === "number") return tokenRef;

    // Normalize shorthand like "space.md" into "{primitives.space.md}"
    const normalized = tokenRef.startsWith("{")
      ? tokenRef
      : `{primitives.${tokenRef}}`;

    const resolved = this.resolveValue(normalized);
    return typeof resolved === "number" ? resolved : fallback;
  }

  /**
   * Resolves a semanticRole key (e.g., "entity.status.danger") with hierarchical fallback
   * to parent namespaces (e.g., "entity.primary").
   */
  public resolveSemanticRole(roleKey: string): ResolvedVisualStyle {
    if (this.roleCache.has(roleKey)) {
      return this.roleCache.get(roleKey)!;
    }

    const rawRole = this.dictionary.semanticRoles[roleKey];
    if (!rawRole) {
      console.warn(`[UDSG TokenResolver] Unknown semanticRole "${roleKey}", using fallback.`);
      return DEFAULT_FALLBACK_STYLE;
    }

    // Inherit base properties if this is a specialized sub-role (e.g., "entity.status.danger" -> "entity.primary")
    const parentRole = this.inferParentRole(roleKey);
    const parentStyle = parentRole
      ? this.resolveSemanticRole(parentRole)
      : DEFAULT_FALLBACK_STYLE;

    const resolvedEntries: Record<string, TokenValue> = {};
    for (const [key, value] of Object.entries(rawRole)) {
      resolvedEntries[key] = this.resolveValue(value);
    }

    const merged: ResolvedVisualStyle = {
      ...parentStyle,
      ...resolvedEntries,
    } as ResolvedVisualStyle;

    this.roleCache.set(roleKey, merged);
    return merged;
  }

  /**
   * Dereferences "{path.to.token}" strings against the dictionary root.
   */
  private resolveValue(value: TokenValue, visited = new Set<string>()): TokenValue {
    if (typeof value !== "string") return value;

    const match = value.match(/^\{(.+)\}$/);
    if (!match) return value; // Literal string (e.g., "#FFFFFF" or "Inter")

    const path = match[1];
    if (this.aliasCache.has(path)) {
      return this.aliasCache.get(path)!;
    }

    if (visited.has(path)) {
      throw new Error(`[UDSG TokenResolver] Circular token reference detected: ${path}`);
    }
    visited.add(path);

    const target = this.lookupPath(this.dictionary, path);
    if (target === undefined) {
      console.warn(`[UDSG TokenResolver] Unresolved token reference "{${path}}"`);
      return value;
    }

    const resolved = this.resolveValue(target as TokenValue, visited);
    this.aliasCache.set(path, resolved);
    return resolved;
  }

  private lookupPath(obj: unknown, path: string): unknown {
    return path.split(".").reduce((acc: unknown, segment: string) => {
      if (acc && typeof acc === "object" && segment in acc) {
        return (acc as Record<string, unknown>)[segment];
      }
      return undefined;
    }, obj);
  }

  private inferParentRole(roleKey: string): string | null {
    if (roleKey.startsWith("entity.") && roleKey !== "entity.primary") {
      return "entity.primary";
    }
    if (roleKey.startsWith("zone.") && roleKey !== "zone.boundary") {
      return "zone.boundary";
    }
    if (roleKey.startsWith("connector.") && roleKey !== "connector.sync") {
      return "connector.sync";
    }
    return null;
  }
}