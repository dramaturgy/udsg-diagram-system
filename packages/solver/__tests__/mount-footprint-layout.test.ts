import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { EntityID, UniversalDiagramSceneGraph } from "@udsg/schema";
import { DesignTokenResolver, loadThemeDictionary } from "@udsg/tokens";
import { compileDiagramInput } from "@udsg/compiler";
import { solveSceneGraph, type SolvedSceneGraph } from "@udsg/solver";

// ============================================================================
// Milestone-22 §1 — Per-Side Inward Port Clearance & Host-Header Hygiene
//
// `evaluateFieldMounts` straddles every mounted `Region` on its host edge
// *after* Pass-1 containment sizing. A wide labeled `left`/`right` port therefore
// intrudes `mountW/2 ± offset` inward over the host's own header/name content
// (Finding 6A) with zero `LABEL_OVERLAP` warnings (the detector only checks
// Path-anchored labels). §1 reserves that per-side inward intrusion in Pass 1
// (`MeasuredRegion.mountInsets`, growing the host outward by
// `max(0, inward + space.xs - declaredPad)` on the intruded faces) and shifts the
// `stack_v` / `stack_h` / `grid` contained-child inner box back by the same
// insets in Pass 2, so content stays put while the host expands just enough to
// clear the port. Perpendicular faces are never bloated.
//
// Regression guards: the committed `class-model` golden (`reg_pkg_tab_auth`) and
// the `component` decorative `12×6` tabs both have `inward + space.xs <= pad`, so
// their solved geometry must remain byte-for-byte unchanged.
// ============================================================================

const EXAMPLES_DIR = resolve(import.meta.dirname, "../../../examples");

function createResolver(): DesignTokenResolver {
  return new DesignTokenResolver(loadThemeDictionary("blueprint-light"));
}

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

function overlaps(a: Box, b: Box, tol = 0.5): boolean {
  const ox = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const oy = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  return ox > tol && oy > tol;
}

function solve(sg: UniversalDiagramSceneGraph): SolvedSceneGraph {
  return solveSceneGraph(sg, createResolver());
}

/** Transitive contained `Glyph`s of a host `Region` (its header/name content). */
function containedGlyphIds(sg: UniversalDiagramSceneGraph, hostId: EntityID): EntityID[] {
  const out: EntityID[] = [];
  const walk = (parentId: EntityID): void => {
    for (const cst of sg.operators.constraints) {
      if (cst.type !== "contain" || cst.parentRegionId !== parentId) continue;
      for (const cid of cst.childIds) {
        if (sg.entities.glyphs[cid]) out.push(cid);
        else if (sg.entities.regions[cid]) walk(cid);
      }
    }
  };
  walk(hostId);
  return out;
}

function finding6AScene(): UniversalDiagramSceneGraph {
  return compileDiagramInput({
    macro: "structure",
    direction: "LR",
    nodes: [
      {
        id: "notifier",
        kind: "component",
        label: "NotificationSvc",
        ports: [
          { id: "events_in", label: "events_in", position: "left", at: 0.5 },
          { id: "events_out", label: "events_out", position: "right", at: 0.5 },
        ],
      },
      {
        id: "short_part",
        kind: "part",
        label: "Pose",
        ports: [{ id: "pose_out", label: "pose_out", position: "right", at: 0.5 }],
      },
    ],
    relationships: [
      { id: "r1", from: "notifier.events_out", to: "short_part", kind: "dependency" },
    ],
  });
}

describe("Milestone-22 §1 — mounted-port footprint reservation (Pass 1/Pass 2)", () => {
  it("Finding 6A: wide centered left/right labeled ports clear the host header glyphs", () => {
    const sg = finding6AScene();
    const solved = solve(sg);

    const mounts = sg.operators.constraints.filter((c) => c.type === "mount");
    expect(mounts.length).toBe(3);

    for (const m of mounts) {
      const portBox = solved.regions[m.entityId]!.bounds;
      const hostGlyphs = containedGlyphIds(sg, m.parentRegionId);
      expect(hostGlyphs.length).toBeGreaterThan(0);

      for (const hgid of hostGlyphs) {
        const hostGlyph = solved.glyphs[hgid]!.bounds;
        // The port *Region* must not overlap the host header glyph...
        expect(overlaps(portBox, hostGlyph)).toBe(false);
        // ...and neither must the port's own label glyph (Finding 6A was silent).
        const portGlyphs = containedGlyphIds(sg, m.entityId);
        for (const pgid of portGlyphs) {
          expect(overlaps(solved.glyphs[pgid]!.bounds, hostGlyph)).toBe(false);
        }
      }
    }
  });

  it("Finding 6A: the host expands only on the intruded faces (perpendicular sides intact)", () => {
    const sg = finding6AScene();
    const solved = solve(sg);

    // `NotificationSvc` has one port per side: the host grows left and right, but
    // its height (top/bottom faces) must stay at its single-header intrinsic size.
    const host = solved.regions.reg_node_notifier!.bounds;
    const portIn = solved.regions.reg_port_notifier_events_in!.bounds;
    const portOut = solved.regions.reg_port_notifier_events_out!.bounds;

    // Both ports straddle their host faces.
    expect(portIn.x + portIn.width / 2).toBeCloseTo(host.x, 2);
    expect(portOut.x + portOut.width / 2).toBeCloseTo(host.x + host.width, 2);
    // The header glyph is vertically centered — the (unchanged) height fits it.
    const label = solved.glyphs.glyph_node_notifier!.bounds;
    expect(label.y).toBeGreaterThanOrEqual(host.y - 1e-6);
    expect(label.y + label.height).toBeLessThanOrEqual(host.y + host.height + 1e-6);
  });

  it("Finding 6A: deterministic across repeated solves", () => {
    const sg = finding6AScene();
    const first = solve(sg);
    const second = solve(structuredClone(sg));
    expect(JSON.stringify(second)).toBe(JSON.stringify(first));
  });

  it("committed `class-model` golden (`reg_pkg_tab_auth`) is unchanged", () => {
    const sg = JSON.parse(
      readFileSync(resolve(EXAMPLES_DIR, "class-model.udsg.json"), "utf8")
    ) as UniversalDiagramSceneGraph;
    const solved = solve(sg);

    expect(solved.warnings).toEqual([]);
    // Exact committed golden geometry — `inward = 12.4 <= hostPad = 32` so the
    // `space.xs` clearance reserves nothing and the host/tab are byte-identical.
    expect(solved.regions.reg_pkg_tab_auth!.bounds).toEqual({
      x: 221.05,
      y: 204.4,
      width: 40.61,
      height: 24.8,
    });
    expect(solved.regions.reg_node_auth!.bounds).toEqual({
      x: 65.93,
      y: 216.8,
      width: 350.84,
      height: 573.6,
    });
  });

  it("`component` decorative `12×6` tabs never grow their host", () => {
    const base = {
      macro: "structure" as const,
      direction: "LR" as const,
      nodes: [
        { id: "svc", kind: "component" as const, label: "Service", ports: [] },
        { id: "other", kind: "node" as const, label: "Other" },
      ],
      relationships: [{ id: "r", from: "svc", to: "other", kind: "dependency" as const }],
    };
    const withTabs = solve(compileDiagramInput(base));
    const withoutTabs = solve(
      compileDiagramInput({
        ...base,
        nodes: [{ ...base.nodes[0], tabs: false }, base.nodes[1]],
      })
    );

    // Two decorative tabs straddle the left edge at `at: 0.22` / `0.40`.
    const tab0 = withTabs.regions.reg_comp_tab_svc_0!.bounds;
    const tab1 = withTabs.regions.reg_comp_tab_svc_1!.bounds;
    expect(tab0.width).toBeCloseTo(12, 2);
    expect(tab0.height).toBeCloseTo(6, 2);
    expect(tab1.width).toBeCloseTo(12, 2);

    // `inward = 6`, `pad = space.md = 16` => no reserved clearance => the host is
    // exactly as wide as without the decorative tabs.
    expect(withTabs.regions.reg_node_svc!.bounds.width).toBeCloseTo(
      withoutTabs.regions.reg_node_svc!.bounds.width,
      2
    );
    expect(withTabs.regions.reg_node_svc!.bounds.height).toBeCloseTo(
      withoutTabs.regions.reg_node_svc!.bounds.height,
      2
    );
  });
});
