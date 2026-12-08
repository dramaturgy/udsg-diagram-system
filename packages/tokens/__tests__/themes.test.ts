import Ajv2020Import from "ajv/dist/2020.js";
import { describe, expect, it, vi } from "vitest";
import {
  blueprintDarkTheme,
  blueprintLightTheme,
  DesignTokenResolver,
  listAvailableThemes,
  loadThemeDictionary,
  monochromePrintTheme,
  sketchWhiteboardTheme,
  tokenSchema,
  type BuiltInThemeId,
} from "@udsg/tokens";

const Ajv2020 =
  typeof Ajv2020Import === "function"
    ? Ajv2020Import
    : (Ajv2020Import as { default: typeof Ajv2020Import }).default;

const CANONICAL_ROLES = [
  "canvas.root",
  "entity.primary",
  "entity.secondary",
  "entity.accent",
  "entity.status.success",
  "entity.status.warning",
  "entity.status.danger",
  "zone.boundary",
  "zone.lane",
  "zone.frame",
  "zone.overlap.venn_a",
  "zone.overlap.venn_b",
  "zone.overlap.intersection",
  "connector.sync",
  "connector.async",
  "connector.lifeline",
  "glyph.label.node",
  "glyph.label.edge",
  "glyph.icon.default",
] as const;

const SPACE_TOKENS = [
  "space.none",
  "space.xs",
  "space.sm",
  "space.md",
  "space.lg",
  "space.xl",
  "space.xxl",
] as const;

describe("Built-In Theme Catalog (@udsg/tokens)", () => {
  it("lists all 4 built-in themes in canonical order", () => {
    const themes = listAvailableThemes();
    expect(themes).toEqual([
      "blueprint-light",
      "blueprint-dark",
      "monochrome-print",
      "sketch-whiteboard",
    ]);
  });

  it("validates every built-in theme JSON against token.schema.json with Ajv2020", () => {
    const ajv = new Ajv2020({ strict: true, allowUnionTypes: true, allErrors: true });
    const validate = ajv.compile(tokenSchema);

    const rawThemes = [
      blueprintLightTheme,
      blueprintDarkTheme,
      monochromePrintTheme,
      sketchWhiteboardTheme,
    ];

    for (const raw of rawThemes) {
      const ok = validate(raw);
      expect(ok, JSON.stringify(validate.errors)).toBe(true);
    }

    for (const themeId of listAvailableThemes()) {
      const loaded = loadThemeDictionary(themeId);
      expect(loaded.themeId).toBe(themeId);
      expect(validate(loaded)).toBe(true);
    }
  });

  it("returns defensive clones from loadThemeDictionary and throws on unknown themeId", () => {
    const first = loadThemeDictionary("blueprint-dark");
    first.semanticRoles["entity.primary"]!.fill = "#FF00FF";

    const second = loadThemeDictionary("blueprint-dark");
    expect(second.semanticRoles["entity.primary"]!.fill).not.toBe("#FF00FF");

    expect(() => loadThemeDictionary("nonexistent-neon")).toThrow(
      /Unknown themeId "nonexistent-neon"/
    );
  });

  it("resolves all 19 canonical semanticRoles (including zone.lane & zone.frame) and spacing tokens across all 4 themes without warnings", () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    for (const themeId of listAvailableThemes()) {
      const dict = loadThemeDictionary(themeId);
      const resolver = new DesignTokenResolver(dict);

      for (const role of CANONICAL_ROLES) {
        expect(
          Object.prototype.hasOwnProperty.call(dict.semanticRoles, role),
          `Theme "${themeId}" should explicitly define semanticRole "${role}"`
        ).toBe(true);
        const style = resolver.resolveSemanticRole(role);
        expect(style.fill.startsWith("{")).toBe(false);
        expect(style.stroke.startsWith("{")).toBe(false);
        expect(style.textColor.startsWith("{")).toBe(false);
        expect(style.fontFamily.startsWith("{")).toBe(false);
        expect(typeof style.fontSize).toBe("number");
        expect(style.fontSize).toBeGreaterThan(0);
        expect(typeof style.strokeWidth).toBe("number");
        expect(Array.isArray(style.strokeDash)).toBe(true);
      }

      for (const spaceKey of SPACE_TOKENS) {
        const val = resolver.resolveNumericToken(spaceKey, -1);
        expect(val).toBeGreaterThanOrEqual(0);
      }
    }

    expect(warnSpy).not.toHaveBeenCalled();
    warnSpy.mockRestore();
  });

  it("provides distinct visual tokens and bundled font families across the 4 themes", () => {
    const byId = Object.fromEntries(
      listAvailableThemes().map((id) => [
        id,
        new DesignTokenResolver(loadThemeDictionary(id)),
      ])
    ) as Record<BuiltInThemeId, DesignTokenResolver>;

    // blueprint-light vs blueprint-dark canvas contrast
    expect(byId["blueprint-light"].resolveSemanticRole("canvas.root").fill).toBe(
      "#F8FAFC"
    );
    expect(byId["blueprint-dark"].resolveSemanticRole("canvas.root").fill).toBe(
      "#0F172A"
    );

    // monochrome-print uses pure white canvas and Geist / Geist Mono typography
    expect(byId["monochrome-print"].resolveSemanticRole("canvas.root").fill).toBe(
      "#FFFFFF"
    );
    expect(
      byId["monochrome-print"].resolveSemanticRole("entity.primary").fontFamily
    ).toContain("Geist");
    expect(
      byId["monochrome-print"].resolveSemanticRole("glyph.label.edge").fontFamily
    ).toContain("Geist Mono");

    // sketch-whiteboard uses warm parchment canvas and softer radii
    expect(byId["sketch-whiteboard"].resolveSemanticRole("canvas.root").fill).toBe(
      "#FAF7F0"
    );
    expect(
      byId["sketch-whiteboard"].resolveSemanticRole("entity.primary").cornerRadius
    ).toBeGreaterThan(
      byId["blueprint-light"].resolveSemanticRole("entity.primary").cornerRadius
    );

    // zone.lane inherits from zone.boundary with sharp corners (0), solid stroke, and hairline border across all 4 themes
    for (const themeId of listAvailableThemes()) {
      const boundary = byId[themeId].resolveSemanticRole("zone.boundary");
      const lane = byId[themeId].resolveSemanticRole("zone.lane");
      expect(lane.cornerRadius).toBe(0);
      expect(lane.strokeDash).toEqual([]);
      expect(lane.strokeWidth).toBe(
        byId[themeId].resolveNumericToken("border.width.hairline", -1)
      );
      expect(lane.fill).toBe(boundary.fill);
      expect(lane.stroke).toBe(boundary.stroke);
      expect(lane.textColor).toBe(boundary.textColor);
    }

    // zone.frame is a transparent grouping/annotation frame: fill none, solid
    // neutral stroke, sharp corners, and space.sm padding across all 4 themes
    for (const themeId of listAvailableThemes()) {
      const frame = byId[themeId].resolveSemanticRole("zone.frame");
      expect(frame.fill).toBe("none");
      expect(frame.stroke).toBe(
        byId[themeId].resolveSemanticRole("zone.boundary").stroke
      );
      expect(frame.strokeDash).toEqual([]);
      expect(frame.cornerRadius).toBe(0);
      expect(frame.strokeWidth).toBe(
        byId[themeId].resolveNumericToken("border.width.thin", -1)
      );
      expect(frame.padding).toBe(
        byId[themeId].resolveNumericToken("space.sm", -1)
      );
    }
  });
});
