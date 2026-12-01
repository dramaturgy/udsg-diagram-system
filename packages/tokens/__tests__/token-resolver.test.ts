import Ajv2020 from "ajv/dist/2020.js";
import { describe, expect, it, vi } from "vitest";
import type { BaseEntity } from "@udsg/schema";
import {
  blueprintLightTheme,
  DesignTokenResolver,
  tokenSchema,
  type TokenDictionary,
} from "@udsg/tokens";

function createTestDictionary(): TokenDictionary {
  return {
    themeId: "test-theme",
    version: "1.0.0",
    primitives: {
      color: {
        brand: "#2563EB",
        danger: "#DC2626",
        surface: "#F8FAFC",
      },
      alias: {
        level1: "{primitives.color.brand}",
        level2: "{primitives.alias.level1}",
        cycleA: "{primitives.alias.cycleB}",
        cycleB: "{primitives.alias.cycleA}",
        selfCycle: "{primitives.alias.selfCycle}",
      },
      space: {
        none: 0,
        sm: 8,
        md: 16,
        lg: 24,
      },
      dash: {
        dashed: [6, 4],
      },
    },
    semanticRoles: {
      "entity.primary": {
        fill: "{primitives.color.surface}",
        stroke: "{primitives.alias.level2}",
        strokeWidth: 2,
        cornerRadius: 10,
        padding: "{primitives.space.md}",
        gap: "{primitives.space.sm}",
        fontFamily: "Inter, sans-serif",
        fontSize: 15,
        fontWeight: 600,
      },
      "entity.status.danger": {
        stroke: "{primitives.color.danger}",
        textColor: "{primitives.color.danger}",
      },
      "zone.boundary": {
        fill: "#E2E8F0",
        fillOpacity: 0.5,
        strokeDash: "{primitives.dash.dashed}",
        padding: "{primitives.space.lg}",
      },
      "zone.overlap.intersection": {
        fillOpacity: 0.25,
      },
      "connector.sync": {
        stroke: "#1E293B",
        strokeWidth: 1.5,
        markerSize: 10,
      },
      "connector.async": {
        strokeDash: "{primitives.dash.dashed}",
      },
      "glyph.label.node": {
        fontSize: 13,
        textColor: "#0F172A",
      },
      "entity.broken_ref": {
        fill: "{primitives.color.missing}",
      },
      "entity.circular_ref": {
        fill: "{primitives.alias.cycleA}",
      },
      "entity.self_circular_ref": {
        fill: "{primitives.alias.selfCycle}",
      },
    },
  };
}

function makeEntity(
  semanticRole: string,
  tokenOverrides?: Record<string, string | number>
): BaseEntity {
  return {
    id: "ent_test",
    zIndex: 1,
    semanticRole,
    ...(tokenOverrides !== undefined ? { tokenOverrides } : {}),
  };
}

describe("DesignTokenResolver", () => {
  describe("TokenDictionary schema & blueprint-light theme", () => {
    it("validates blueprint-light.json against token.schema.json with Ajv2020", () => {
      const ajv = new Ajv2020({ strict: true, allowUnionTypes: true });
      const validate = ajv.compile(tokenSchema);
      expect(validate(blueprintLightTheme)).toBe(true);
    });

    it("resolves every canonical semanticRole in blueprint-light.json without warnings", () => {
      const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
      const resolver = new DesignTokenResolver(blueprintLightTheme as TokenDictionary);

      const canonicalRoles = [
        "canvas.root",
        "entity.primary",
        "entity.secondary",
        "entity.accent",
        "entity.status.success",
        "entity.status.warning",
        "entity.status.danger",
        "zone.boundary",
        "zone.overlap.venn_a",
        "zone.overlap.venn_b",
        "zone.overlap.intersection",
        "connector.sync",
        "connector.async",
        "connector.lifeline",
        "glyph.label.node",
        "glyph.label.edge",
        "glyph.icon.default",
      ];

      for (const role of canonicalRoles) {
        const resolved = resolver.resolveSemanticRole(role);
        expect(typeof resolved.fill).toBe("string");
        expect(resolved.fill.startsWith("{")).toBe(false);
        expect(typeof resolved.stroke).toBe("string");
        expect(resolved.stroke.startsWith("{")).toBe(false);
        expect(typeof resolved.fontSize).toBe("number");
        expect(Array.isArray(resolved.strokeDash)).toBe(true);
      }

      expect(resolver.resolveSemanticRole("entity.status.danger")).toMatchObject({
        fill: "#FFF1F2",
        stroke: "#F43F5E",
        textColor: "#BE123C",
        padding: 16,
        gap: 8,
        fontWeight: 600,
      });

      expect(resolver.resolveSemanticRole("connector.async")).toMatchObject({
        stroke: "#3B82F6",
        strokeWidth: 1.5,
        strokeDash: [6, 4],
        markerSize: 8,
      });

      expect(warnSpy).not.toHaveBeenCalled();
      warnSpy.mockRestore();
    });
  });

  describe("precedence hierarchy & semantic role inheritance", () => {
    it("merges DEFAULT_FALLBACK_STYLE -> parent role -> sub-role -> entity tokenOverrides", () => {
      const resolver = new DesignTokenResolver(createTestDictionary());

      // 1. Sub-role inherits from entity.primary + DEFAULT_FALLBACK_STYLE
      const dangerStyle = resolver.resolveEntityStyle(makeEntity("entity.status.danger"));
      expect(dangerStyle).toEqual({
        // From DEFAULT_FALLBACK_STYLE
        fillOpacity: 1,
        strokeDash: [],
        markerSize: 8,
        lineHeight: 1.3,
        size: 20,
        // Inherited from entity.primary (including 2-hop alias level2 -> level1 -> brand)
        fill: "#F8FAFC",
        strokeWidth: 2,
        cornerRadius: 10,
        padding: 16,
        gap: 8,
        fontFamily: "Inter, sans-serif",
        fontSize: 15,
        fontWeight: 600,
        // Overridden by entity.status.danger
        stroke: "#DC2626",
        textColor: "#DC2626",
      });

      // 2. Entity-level tokenOverrides take highest precedence (both token refs & raw literals)
      const overridden = resolver.resolveEntityStyle(
        makeEntity("entity.status.danger", {
          fill: "{primitives.alias.level2}",
          padding: "{primitives.space.lg}",
          cornerRadius: 20,
          strokeWidth: 3,
        })
      );
      expect(overridden.fill).toBe("#2563EB");
      expect(overridden.padding).toBe(24);
      expect(overridden.cornerRadius).toBe(20);
      expect(overridden.strokeWidth).toBe(3);
      expect(overridden.stroke).toBe("#DC2626");
    });

    it("inherits across zone.* -> zone.boundary and connector.* -> connector.sync namespaces", () => {
      const resolver = new DesignTokenResolver(createTestDictionary());

      const intersectionStyle = resolver.resolveSemanticRole("zone.overlap.intersection");
      expect(intersectionStyle.fill).toBe("#E2E8F0");
      expect(intersectionStyle.fillOpacity).toBe(0.25);
      expect(intersectionStyle.strokeDash).toEqual([6, 4]);
      expect(intersectionStyle.padding).toBe(24);

      const asyncConnectorStyle = resolver.resolveSemanticRole("connector.async");
      expect(asyncConnectorStyle.stroke).toBe("#1E293B");
      expect(asyncConnectorStyle.strokeWidth).toBe(1.5);
      expect(asyncConnectorStyle.markerSize).toBe(10);
      expect(asyncConnectorStyle.strokeDash).toEqual([6, 4]);

      const glyphStyle = resolver.resolveSemanticRole("glyph.label.node");
      expect(glyphStyle.fontSize).toBe(13);
      expect(glyphStyle.fill).toBe("#FFFFFF"); // DEFAULT_FALLBACK_STYLE
    });

    it("returns cached role reference when tokenOverrides is omitted or empty", () => {
      const resolver = new DesignTokenResolver(createTestDictionary());
      const first = resolver.resolveEntityStyle(makeEntity("entity.primary"));
      const second = resolver.resolveEntityStyle(makeEntity("entity.primary", {}));
      expect(first).toBe(second);
    });
  });

  describe("alias dereferencing, error handling & numeric tokens", () => {
    it("warns and falls back to DEFAULT_FALLBACK_STYLE for unknown semantic roles", () => {
      const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
      const resolver = new DesignTokenResolver(createTestDictionary());

      const style = resolver.resolveSemanticRole("unknown.namespace.role");
      expect(style.fill).toBe("#FFFFFF");
      expect(style.stroke).toBe("#334155");
      expect(style.fontSize).toBe(14);
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('Unknown semanticRole "unknown.namespace.role"')
      );

      warnSpy.mockRestore();
    });

    it("warns and preserves raw token string for unresolved token references", () => {
      const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
      const resolver = new DesignTokenResolver(createTestDictionary());

      const style = resolver.resolveSemanticRole("entity.broken_ref");
      expect(style.fill).toBe("{primitives.color.missing}");
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('Unresolved token reference "{primitives.color.missing}"')
      );

      warnSpy.mockRestore();
    });

    it("detects indirect and direct circular token references and throws", () => {
      const resolver = new DesignTokenResolver(createTestDictionary());

      expect(() => resolver.resolveSemanticRole("entity.circular_ref")).toThrow(
        /Circular token reference detected/
      );
      expect(() => resolver.resolveSemanticRole("entity.self_circular_ref")).toThrow(
        /Circular token reference detected/
      );
    });

    it("resolves numeric tokens from numbers, shorthand paths, explicit paths, and fallbacks", () => {
      const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
      const resolver = new DesignTokenResolver(createTestDictionary());

      expect(resolver.resolveNumericToken(42)).toBe(42);
      expect(resolver.resolveNumericToken(0, 12)).toBe(0);
      expect(resolver.resolveNumericToken("space.none", 12)).toBe(0);
      expect(resolver.resolveNumericToken("space.md")).toBe(16);
      expect(resolver.resolveNumericToken("{primitives.space.lg}")).toBe(24);

      // Non-numeric token falls back to provided default
      expect(resolver.resolveNumericToken("color.brand", 10)).toBe(10);
      expect(resolver.resolveNumericToken("{primitives.dash.dashed}", 6)).toBe(6);

      // Unresolved token falls back to default (0 when omitted)
      expect(resolver.resolveNumericToken("space.unknown")).toBe(0);
      expect(resolver.resolveNumericToken("space.unknown", 18)).toBe(18);

      warnSpy.mockRestore();
    });
  });

  describe("setTheme cache invalidation", () => {
    it("clears memoized role and alias caches when switching themes", () => {
      const lightTheme = createTestDictionary();
      const darkTheme: TokenDictionary = {
        themeId: "blueprint-dark",
        version: "1.0.0",
        primitives: {
          color: {
            brand: "#60A5FA",
            surface: "#0F172A",
          },
          alias: {
            level1: "{primitives.color.brand}",
            level2: "{primitives.alias.level1}",
          },
          space: {
            sm: 10,
            md: 20,
          },
        },
        semanticRoles: {
          "entity.primary": {
            fill: "{primitives.color.surface}",
            stroke: "{primitives.alias.level2}",
            padding: "{primitives.space.md}",
          },
        },
      };

      const resolver = new DesignTokenResolver(lightTheme);
      expect(resolver.resolveSemanticRole("entity.primary").fill).toBe("#F8FAFC");
      expect(resolver.resolveSemanticRole("entity.primary").stroke).toBe("#2563EB");
      expect(resolver.resolveNumericToken("space.md")).toBe(16);

      resolver.setTheme(darkTheme);

      expect(resolver.resolveSemanticRole("entity.primary").fill).toBe("#0F172A");
      expect(resolver.resolveSemanticRole("entity.primary").stroke).toBe("#60A5FA");
      expect(resolver.resolveNumericToken("space.md")).toBe(20);
    });
  });
});
