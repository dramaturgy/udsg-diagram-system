import { describe, expect, it } from "vitest";
import { renderVectorIconGroup, resolveIconBody } from "@udsg/renderer";

// ============================================================================
// Milestone-19 §0 — `cross` icon (Activity Flow-Final `✕`, 24×24 geometric)
// ============================================================================

describe("Milestone-19 §0 — cross icon", () => {
  it("registers a 24×24 geometric cross body", () => {
    const body = resolveIconBody("cross");
    expect(body).toBe(
      '<line x1="5" y1="5" x2="19" y2="19"/><line x1="19" y1="5" x2="5" y2="19"/>'
    );
    // Two diagonal strokes crossing at the 24×24 center.
    expect(body.match(/<line/g)).toHaveLength(2);
  });

  it("resolves underscore and case variants to the same canonical icon", () => {
    expect(resolveIconBody("cross")).toBe(resolveIconBody("Cross"));
    expect(resolveIconBody("cross")).toBe(resolveIconBody("CROSS"));
  });

  it("renders the icon deterministically (byte-identical groups)", () => {
    const params = {
      id: "glyph_cross",
      iconKey: "cross",
      x: 10,
      y: 12,
      width: 14,
      height: 14,
      stroke: "#111111",
      fill: "none",
      strokeWidth: 1.5,
    };
    const first = Buffer.from(renderVectorIconGroup(params));
    const second = Buffer.from(renderVectorIconGroup(params));
    expect(Buffer.compare(first, second)).toBe(0);
    expect(first.toString("utf8")).toContain('data-icon-key="cross"');
    expect(first.toString("utf8")).toContain('<line x1="5" y1="5"');
  });
});
