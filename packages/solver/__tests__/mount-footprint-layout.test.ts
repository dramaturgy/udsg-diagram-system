import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { EntityID, UniversalDiagramSceneGraph } from "@udsg/schema";
import { DesignTokenResolver, loadThemeDictionary } from "@udsg/tokens";
import { compileDiagramInput } from "@udsg/compiler";
import {
  detectMountedPortGlyphOverlaps,
  solveSceneGraph,
  type SolvedSceneGraph,
} from "@udsg/solver";

// ============================================================================
// Milestone-22 §1 — Per-Side Inward Port Clearance & Host-Header Hygiene
//
// `evaluateFieldMounts` straddles every mounted `Region` on its host edge
// *after* Pass-1 containment sizing. A wide labeled `left`/`right` port therefore
// intrudes `mountW/2 ± offset` inward over the host's own header/name content
// (Finding 6A) with zero `LABEL_OVERLAP` warnings (the detector only inspected
// Path-anchored labels until §5 added the scoped mounted-port/host-glyph check).
// §1 reserves that per-side inward intrusion in Pass 1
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

// Finding 9 — a `free` container (`flight_controller`) whose border carries a
// wide right port (`motor_out`) wraps interior `part`s (`sensor_fusion` with its
// own right port `pose_out`, and `pid_loop`) without reserving the parent inward
// overhang (container port vs `part`) nor the child outward overhang (container
// port vs `partPort`). Pass-1 folds `max(0, inward + space.xs - pad)` into
// `MeasuredRegion.mountInsets`; `wrapFreeGroupContainers` (Pass 2) now expands
// each child by its own outward mount overhang and the container's four edges by
// `pad + mountInsets` so the border port clears the interior content.
function finding9Scene(): UniversalDiagramSceneGraph {
  return compileDiagramInput({
    macro: "structure",
    direction: "LR",
    nodes: [
      {
        id: "flight_controller",
        kind: "component",
        label: "FlightController",
        ports: [{ id: "motor_out", label: "motor_out", position: "right", at: 0.5 }],
      },
      {
        id: "sensor_fusion",
        kind: "part",
        parent: "flight_controller",
        label: "SensorFusion",
        ports: [{ id: "pose_out", label: "pose_out", position: "right", at: 0.5 }],
      },
      { id: "pid_loop", kind: "part", parent: "flight_controller", label: "PIDLoop" },
      { id: "esc", kind: "node", label: "MotorESC" },
    ],
    relationships: [
      { id: "r_int", from: "sensor_fusion.pose_out", to: "pid_loop", kind: "association" },
      { id: "r_ext", from: "flight_controller.motor_out", to: "esc", kind: "dependency" },
    ],
  });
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

// ============================================================================
// Milestone-22 §2 — `free`-Container Mount Wrapping
//
// `wrapFreeGroupContainers` wraps a `free` container's member Regions with a
// uniform `pad`, ignoring both the container's own border-port inward overhang
// and each child's outward port overhang. For Finding 9 that let the container's
// wide `motor_out` right port intrude over the interior `pid_loop` (`part`) and
// left `sensor_fusion.pose_out` (`partPort`) un-enclosed. §2 folds each child's
// outward overhang into the wrapper bounds and expands the container's four
// edges individually by `max(pad, parentMountInwardOnFace + space.xs)`.
// ============================================================================

describe("Milestone-22 §2 — free-container mount wrapping (Pass 2)", () => {
  it("Finding 9: container border port clears interior `part` and child `partPort`", () => {
    const sg = finding9Scene();
    const solved = solve(sg);

    // No overlap warnings at all (pre-fix: `REGION_OVERLAP` for motor_out ↔ pid_loop).
    expect(solved.warnings).toEqual([]);
    expect(solved.warnings.filter((w) => w.code === "REGION_OVERLAP")).toHaveLength(0);

    const motorOut = solved.regions.reg_port_flight_controller_motor_out!.bounds;
    const pidLoop = solved.regions.reg_node_pid_loop!.bounds;
    const poseOut = solved.regions.reg_port_sensor_fusion_pose_out!.bounds;

    // containerPort ↔ part and containerPort ↔ partPort must not overlap.
    expect(overlaps(motorOut, pidLoop)).toBe(false);
    expect(overlaps(motorOut, poseOut)).toBe(false);
  });

  it("Finding 9: the container expands on the mounted face so the port is enclosed", () => {
    const sg = finding9Scene();
    const solved = solve(sg);

    const container = solved.regions.reg_node_flight_controller!.bounds;
    const motorOut = solved.regions.reg_port_flight_controller_motor_out!.bounds;
    const poseOut = solved.regions.reg_port_sensor_fusion_pose_out!.bounds;
    const pidLoop = solved.regions.reg_node_pid_loop!.bounds;

    // The container port straddles the container's right edge...
    expect(motorOut.x + motorOut.width / 2).toBeCloseTo(container.x + container.width, 2);
    // ...and its inward half (mountW/2 = 42.73) stays clear of the interior part.
    expect(motorOut.x).toBeGreaterThan(pidLoop.x + pidLoop.width);
    // The child port (`pose_out`) outward overhang is enclosed by the container.
    expect(poseOut.x + poseOut.width).toBeLessThanOrEqual(container.x + container.width + 1e-6);
    expect(poseOut.x).toBeGreaterThanOrEqual(container.x - 1e-6);
  });

  it("Finding 9: deterministic across repeated solves", () => {
    const sg = finding9Scene();
    const first = solve(sg);
    const second = solve(structuredClone(sg));
    expect(JSON.stringify(second)).toBe(JSON.stringify(first));
  });
});

// ============================================================================
// Milestone-22 §3 — Same-Edge Multi-Mount Span & Spacing
//
// `evaluateFieldMounts` places every mounted `Region` at `at · faceLength`, so
// two labeled ports sharing one host face with close `at` fractions overlap
// (`REGION_OVERLAP`) unless the host edge is long enough to hold their combined
// span. §3 reserves that minimum edge length in Pass 1 (`minMountWidth` /
// `minMountHeight` on `MeasuredRegion`, honored again by `wrapFreeGroupContainers`
// for `free` containers) when `>= 2` mounts share `(parentRegionId, position)`
// with distinct `at` values, and deterministically spreads coincident/
// nearly-equal `at` clusters in Pass 2.
//
// Guard: the committed `component` decorative `12×6` tabs (`at: 0.22, 0.40`)
// already clear their 4px spacing floor at the intrinsic host height, so both
// the tabs and their host must stay byte-identical.
// ============================================================================

/** A host `component` carrying `ats.length` labeled ports on its right edge. */
function sameEdgeHostScene(ats: number[]): UniversalDiagramSceneGraph {
  return compileDiagramInput({
    macro: "structure",
    direction: "LR",
    nodes: [
      {
        id: "bus_node",
        kind: "component",
        label: "Bus",
        tabs: false,
        ports: ats.map((at, i) => ({
          id: `p_${i}`,
          label: `p_${i}`,
          position: "right" as const,
          at,
        })),
      },
      { id: "sink", kind: "node", label: "Sink" },
    ],
    relationships: [],
  });
}

/** A `free` container `component` carrying labeled ports on its right border. */
function freeContainerPortScene(ats: number[]): UniversalDiagramSceneGraph {
  return compileDiagramInput({
    macro: "structure",
    direction: "LR",
    nodes: [
      {
        id: "fc",
        kind: "component",
        label: "FC",
        tabs: false,
        ports: ats.map((at, i) => ({
          id: `o_${i}`,
          label: `o_${i}`,
          position: "right" as const,
          at,
        })),
      },
      { id: "inner", kind: "part", parent: "fc", label: "Inner" },
      { id: "esc", kind: "node", label: "ESC" },
    ],
    relationships: ats.map((_, i) => ({
      id: `r_${i}`,
      from: `fc.o_${i}`,
      to: "esc",
      kind: "dependency" as const,
    })),
  });
}

describe("Milestone-22 §3 — same-edge multi-mount span & spacing", () => {
  it("dual distinct-`at` ports (`0.4`/`0.6`) on one edge are `REGION_OVERLAP`-free", () => {
    const sg = sameEdgeHostScene([0.4, 0.6]);
    const solved = solve(sg);

    expect(solved.warnings).toEqual([]);
    expect(solved.warnings.filter((w) => w.code === "REGION_OVERLAP")).toHaveLength(0);

    const portA = solved.regions.reg_port_bus_node_p_0!.bounds;
    const portB = solved.regions.reg_port_bus_node_p_1!.bounds;
    expect(overlaps(portA, portB)).toBe(false);

    // The host grew from its intrinsic `69.6px` height to the reserved face floor
    // `(12.4 + 12.4 + 4) / 0.2 = 144px` so the two `at` fractions separate cleanly.
    const host = solved.regions.reg_node_bus_node!.bounds;
    expect(host.height).toBeCloseTo(144, 2);
    expect(portA.y + portA.height).toBeLessThanOrEqual(portB.y + 1e-6);
    // Both ports stay fully inside the host face.
    expect(portA.y).toBeGreaterThanOrEqual(host.y - 1e-6);
    expect(portB.y + portB.height).toBeLessThanOrEqual(host.y + host.height + 1e-6);
  });

  it("coincident-`at` ports (`0.5`/`0.5`) on one edge are deterministically spaced", () => {
    const sg = sameEdgeHostScene([0.5, 0.5]);
    const solved = solve(sg);

    expect(solved.warnings).toEqual([]);
    expect(solved.warnings.filter((w) => w.code === "REGION_OVERLAP")).toHaveLength(0);

    const portA = solved.regions.reg_port_bus_node_p_0!.bounds;
    const portB = solved.regions.reg_port_bus_node_p_1!.bounds;
    // Coincident fractions are spread symmetrically about `0.5` (never left stacked).
    expect(portA.y).not.toBeCloseTo(portB.y, 2);
    expect(overlaps(portA, portB)).toBe(false);

    // The intrinsic host height (`69.6px`) already fits the `61.6px` combined span,
    // so the host is unchanged while the ports are spread apart.
    const host = solved.regions.reg_node_bus_node!.bounds;
    expect(host.height).toBeCloseTo(69.6, 2);
    expect(portA.y + portA.height).toBeLessThanOrEqual(portB.y + 1e-6);
    expect(portA.y).toBeGreaterThanOrEqual(host.y - 1e-6);
    expect(portB.y + portB.height).toBeLessThanOrEqual(host.y + host.height + 1e-6);
  });

  it("same-edge multi-ports are deterministic across repeated solves", () => {
    for (const ats of [
      [0.4, 0.6],
      [0.5, 0.5],
    ]) {
      const sg = sameEdgeHostScene(ats);
      const first = solve(sg);
      const second = solve(structuredClone(sg));
      expect(JSON.stringify(second)).toBe(JSON.stringify(first));
    }
  });

  it("`free` container multi-port face honors the reserved span floor", () => {
    const sg = freeContainerPortScene([0.45, 0.55]);
    const solved = solve(sg);

    expect(solved.warnings).toEqual([]);
    expect(solved.warnings.filter((w) => w.code === "REGION_OVERLAP")).toHaveLength(0);

    const container = solved.regions.reg_node_fc!.bounds;
    const portA = solved.regions.reg_port_fc_o_0!.bounds;
    const portB = solved.regions.reg_port_fc_o_1!.bounds;
    expect(overlaps(portA, portB)).toBe(false);

    // `wrapFreeGroupContainers` re-applies the Pass-1 floor after wrapping the
    // member (`(12.4 + 12.4 + 4) / 0.1 = 288px`) so the border ports separate.
    expect(container.height).toBeCloseTo(288, 2);
    expect(portA.y + portA.height).toBeLessThanOrEqual(portB.y + 1e-6);
    // The border ports straddle the container's right edge and stay within its
    // vertical span; the interior member stays fully enclosed.
    for (const port of [portA, portB]) {
      expect(port.x + port.width / 2).toBeCloseTo(container.x + container.width, 2);
      expect(port.y).toBeGreaterThanOrEqual(container.y - 1e-6);
      expect(port.y + port.height).toBeLessThanOrEqual(container.y + container.height + 1e-6);
    }
    const inner = solved.regions.reg_node_inner!.bounds;
    expect(inner.x).toBeGreaterThanOrEqual(container.x - 1e-6);
    expect(inner.x + inner.width).toBeLessThanOrEqual(container.x + container.width + 1e-6);
    expect(inner.y).toBeGreaterThanOrEqual(container.y - 1e-6);
    expect(inner.y + inner.height).toBeLessThanOrEqual(container.y + container.height + 1e-6);
  });

  it("`component` decorative `12×6` tabs stay byte-identical (host unchanged)", () => {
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

    expect(withTabs.warnings).toEqual([]);

    // The `at: 0.22` / `0.40` tabs already clear the 4px spacing floor at the
    // intrinsic host height, so §3 reserves nothing: the host stays byte-identical
    // and the two decorative tabs keep their exact committed geometry.
    expect(withTabs.regions.reg_node_svc!.bounds).toEqual({
      x: 38,
      y: 32,
      width: 125.77,
      height: 69.6,
    });
    // The left-edge tabs protrude 6px so the field normalizes the host 6px right;
    // only the intrinsic size (not the absolute origin) must match the tab-less host.
    expect(withTabs.regions.reg_node_svc!.bounds.width).toBeCloseTo(
      withoutTabs.regions.reg_node_svc!.bounds.width,
      2
    );
    expect(withTabs.regions.reg_node_svc!.bounds.height).toBeCloseTo(
      withoutTabs.regions.reg_node_svc!.bounds.height,
      2
    );
    expect(withTabs.regions.reg_comp_tab_svc_0!.bounds).toEqual({
      x: 32,
      y: 44.31,
      width: 12,
      height: 6,
    });
    expect(withTabs.regions.reg_comp_tab_svc_1!.bounds).toEqual({
      x: 32,
      y: 56.84,
      width: 12,
      height: 6,
    });
    expect(overlaps(withTabs.regions.reg_comp_tab_svc_0!.bounds, withTabs.regions.reg_comp_tab_svc_1!.bounds)).toBe(false);

    // Byte-parity across repeated solves.
    const again = solve(compileDiagramInput(base));
    expect(JSON.stringify(again)).toBe(JSON.stringify(withTabs));
  });
});

// ============================================================================
// Milestone-22 §4 — Dagre Outward-Overhang Extent Padding
//
// `solveTopologicalField` sizes Dagre nodes from Pass-1 alone, so a mounted
// port's outward half (`mountSize/2`) is never reserved in the `ranksep` /
// `nodesep` gap. Finding 6: a labeled `bottom` port (`TemplateEngine.store_out`,
// `24.8px` tall) leaves `48 - 24.8/2 = 35.6px` and a bare `12×12` `LR` port
// (`ApiGateway.out`) leaves `48 - 12/2 = 42px` — both below the `48px`
// `SHORT_SEGMENT` minimum. §4 inflates each Dagre node's `setNode` footprint by
// its per-side outward overhang (`width + outLeft + outRight`,
// `height + outTop + outBottom`) and shifts the measured body back by
// `(outLeft - outRight) / 2` / `(outTop - outBottom) / 2` so the host border —
// and therefore each straddling port — stays put while Dagre keeps a full
// `48px` clear lane. `free` containers carry the inflated footprint too (their
// compound-cluster Dagre size is child-derived, so it is nominal for layout).
// ============================================================================

/** Finding 6 (TB): a labeled `bottom` port feeding the next rank. */
function finding6TbScene(): UniversalDiagramSceneGraph {
  return compileDiagramInput({
    macro: "structure",
    direction: "TB",
    nodes: [
      {
        id: "template_engine",
        kind: "component",
        label: "TemplateEngine",
        tabs: false,
        ports: [{ id: "store_out", label: "store_out", position: "bottom", at: 0.5 }],
      },
      { id: "template_db", kind: "artifact", label: "TemplateDB" },
    ],
    relationships: [
      {
        id: "rel_store",
        from: "template_engine.store_out",
        to: "template_db",
        kind: "dependency",
      },
    ],
  });
}

/** Finding 6 (LR): a bare `12×12` `right` port feeding the next rank. */
function finding6LrScene(): UniversalDiagramSceneGraph {
  return compileDiagramInput({
    macro: "structure",
    direction: "LR",
    nodes: [
      {
        id: "api",
        kind: "component",
        label: "ApiGateway",
        tabs: false,
        ports: [{ id: "out", position: "right", at: 0.5 }],
      },
      { id: "auth", kind: "component", label: "AuthService", tabs: false },
    ],
    relationships: [
      { id: "rel_call", from: "api.out", to: "auth", kind: "dependency" },
    ],
  });
}

/** A host with opposing `top` + `bottom` labeled ports feeding both ranks. */
function opposingPortsScene(): UniversalDiagramSceneGraph {
  return compileDiagramInput({
    macro: "structure",
    direction: "TB",
    nodes: [
      {
        id: "hub",
        kind: "component",
        label: "Hub",
        tabs: false,
        ports: [
          { id: "in_top", label: "in_top", position: "top", at: 0.5 },
          { id: "out_bottom", label: "out_bottom", position: "bottom", at: 0.5 },
        ],
      },
      { id: "above", kind: "node", label: "Above" },
      { id: "below", kind: "node", label: "Below" },
    ],
    relationships: [
      { id: "rel_in", from: "above", to: "hub.in_top", kind: "dependency" },
      { id: "rel_out", from: "hub.out_bottom", to: "below", kind: "dependency" },
    ],
  });
}

/** A `free` container whose right border carries a wide labeled port. */
function freeContainerOutwardScene(): UniversalDiagramSceneGraph {
  return compileDiagramInput({
    macro: "structure",
    direction: "LR",
    nodes: [
      {
        id: "fc",
        kind: "component",
        label: "FC",
        tabs: false,
        ports: [{ id: "o_0", label: "motor_out", position: "right", at: 0.5 }],
      },
      { id: "inner", kind: "part", parent: "fc", label: "Inner" },
      { id: "esc", kind: "node", label: "ESC" },
    ],
    relationships: [{ id: "r_0", from: "fc.o_0", to: "esc", kind: "dependency" }],
  });
}

/** No `SHORT_SEGMENT` for `pathId` and a routed length at/above the minimum. */
function expectClearSegment(solved: SolvedSceneGraph, pathId: EntityID): number {
  expect(solved.warnings.filter((w) => w.code === "SHORT_SEGMENT")).toHaveLength(0);
  const len = solved.paths[pathId]!.totalLength;
  expect(len).toBeGreaterThanOrEqual(48);
  return len;
}

describe("Milestone-22 §4 — Dagre outward-overhang extent padding (Pass 2)", () => {
  it("Finding 6 (TB): a labeled `bottom` port keeps `>= 48px` (`SHORT_SEGMENT`-free)", () => {
    const sg = finding6TbScene();
    const solved = solve(sg);

    expect(solved.warnings).toEqual([]);
    // Pre-fix this routed only `48 - 24.8/2 = 35.6px` (`SHORT_SEGMENT`).
    expect(expectClearSegment(solved, "path_rel_store")).toBeCloseTo(48, 2);

    // The port straddles the host's bottom edge and its outward half lands exactly
    // on the reserved `ranksep` lane to the next node's top face.
    const host = solved.regions.reg_node_template_engine!.bounds;
    const port = solved.regions.reg_port_template_engine_store_out!.bounds;
    const target = solved.regions.reg_node_template_db!.bounds;
    expect(port.y + port.height / 2).toBeCloseTo(host.y + host.height, 2);
    expect(target.y - (port.y + port.height)).toBeGreaterThanOrEqual(48 - 1e-6);
  });

  it("Finding 6 (LR): a bare `12×12` port keeps `>= 48px` (`SHORT_SEGMENT`-free)", () => {
    const sg = finding6LrScene();
    const solved = solve(sg);

    expect(solved.warnings).toEqual([]);
    // Pre-fix this routed only `48 - 12/2 = 42px` (`SHORT_SEGMENT`).
    expect(expectClearSegment(solved, "path_rel_call")).toBeCloseTo(48, 2);

    const host = solved.regions.reg_node_api!.bounds;
    const port = solved.regions.reg_port_api_out!.bounds;
    const target = solved.regions.reg_node_auth!.bounds;
    expect(port.x + port.width / 2).toBeCloseTo(host.x + host.width, 2);
    expect(target.x - (port.x + port.width)).toBeGreaterThanOrEqual(48 - 1e-6);
  });

  it("opposing `bottom` + `top` labeled ports keep `>= 48px` on both connectors", () => {
    const sg = opposingPortsScene();
    const solved = solve(sg);

    expect(solved.warnings).toEqual([]);
    // Both faces carry a `24.8px` port, so the host reserves `12.4px` top + bottom.
    expect(expectClearSegment(solved, "path_rel_in")).toBeCloseTo(48, 2);
    expect(expectClearSegment(solved, "path_rel_out")).toBeCloseTo(48, 2);

    const host = solved.regions.reg_node_hub!.bounds;
    const top = solved.regions.reg_port_hub_in_top!.bounds;
    const bottom = solved.regions.reg_port_hub_out_bottom!.bounds;
    expect(top.y + top.height / 2).toBeCloseTo(host.y, 2);
    expect(bottom.y + bottom.height / 2).toBeCloseTo(host.y + host.height, 2);

    const above = solved.regions.reg_node_above!.bounds;
    const below = solved.regions.reg_node_below!.bounds;
    expect(top.y - (above.y + above.height)).toBeGreaterThanOrEqual(48 - 1e-6);
    expect(below.y - (bottom.y + bottom.height)).toBeGreaterThanOrEqual(48 - 1e-6);
  });

  it("`free` container outward border port stays `>= 48px` (`SHORT_SEGMENT`-free)", () => {
    const sg = freeContainerOutwardScene();
    const solved = solve(sg);

    expect(solved.warnings).toEqual([]);
    expect(expectClearSegment(solved, "path_r_0")).toBeGreaterThanOrEqual(48);

    // The container's wide border port still straddles the right edge and clears
    // the external node with a full lane.
    const container = solved.regions.reg_node_fc!.bounds;
    const port = solved.regions.reg_port_fc_o_0!.bounds;
    const esc = solved.regions.reg_node_esc!.bounds;
    expect(port.x + port.width / 2).toBeCloseTo(container.x + container.width, 2);
    expect(esc.x - (port.x + port.width)).toBeGreaterThanOrEqual(48 - 1e-6);
  });

  it("Finding 6 / free-container outward padding is deterministic across re-solves", () => {
    for (const build of [
      finding6TbScene,
      finding6LrScene,
      opposingPortsScene,
      freeContainerOutwardScene,
    ]) {
      const sg = build();
      const first = solve(sg);
      const second = solve(structuredClone(sg));
      expect(JSON.stringify(second)).toBe(JSON.stringify(first));
    }
  });
});

// ============================================================================
// Milestone-22 §5 — Scoped `LABEL_OVERLAP`: mounted-port glyph vs. host glyph
//
// §1 reserves a mounted port's per-face inward footprint so a wide named port
// never overlaps the host's own header/name — but that defect class (Finding 6A)
// was previously **silent** (the `LABEL_OVERLAP` detector only inspected
// Path-anchored labels). §5 adds a scoped check comparing a mounted port's
// contained label Glyphs against the host's non-descendant contained/anchored
// Glyphs, so a footprint regression is now detected instead of rendering silently.
// ============================================================================

describe("Milestone-22 §5 — mounted-port glyph vs. host glyph (`LABEL_OVERLAP`)", () => {
  /** `glyphBounds` map (id -> box) as consumed by the detector. */
  const glyphBoundsMap = (solved: SolvedSceneGraph) =>
    new Map(
      Object.entries(solved.glyphs).map(([id, g]) => [id, { ...g.bounds }])
    );

  it("clean solves never emit a mounted-port `LABEL_OVERLAP`", () => {
    for (const sg of [finding6AScene(), finding9Scene()]) {
      const solved = solve(sg);
      expect(solved.warnings.filter((w) => w.code === "LABEL_OVERLAP")).toEqual([]);
    }
  });

  it("fires when a host label glyph is forced onto a mounted-port label glyph", () => {
    const sg = finding6AScene();
    const solved = solve(sg);

    // Baseline: no overlap.
    expect(detectMountedPortGlyphOverlaps(sg, glyphBoundsMap(solved))).toEqual([]);

    // Simulate the §1 regression: drag the host's name glyph onto the `events_out`
    // port's label glyph. The scoped check must now report `LABEL_OVERLAP`.
    const bounds = glyphBoundsMap(solved);
    const portGlyph = bounds.get("glyph_port_notifier_events_out")!;
    bounds.set("glyph_node_notifier", { ...portGlyph });

    const warnings = detectMountedPortGlyphOverlaps(sg, bounds);
    expect(warnings.length).toBeGreaterThan(0);
    expect(warnings.every((w) => w.code === "LABEL_OVERLAP")).toBe(true);
    expect(warnings[0]!.entityIds).toContain("glyph_node_notifier");
    expect(warnings[0]!.entityIds).toContain("glyph_port_notifier_events_out");
  });

  it("is deterministic and short-circuits scenes without mounts", () => {
    const sg = finding6AScene();
    const solved = solve(sg);
    const bounds = glyphBoundsMap(solved);
    bounds.set("glyph_node_notifier", { ...bounds.get("glyph_port_notifier_events_in")! });

    const first = detectMountedPortGlyphOverlaps(sg, bounds);
    const second = detectMountedPortGlyphOverlaps(sg, bounds);
    expect(JSON.stringify(second)).toBe(JSON.stringify(first));

    const noMounts = compileDiagramInput({
      macro: "structure",
      direction: "LR",
      nodes: [
        { id: "a", kind: "node", label: "A" },
        { id: "b", kind: "node", label: "B" },
      ],
      relationships: [{ id: "r", from: "a", to: "b", kind: "dependency" }],
    });
    expect(
      detectMountedPortGlyphOverlaps(noMounts, glyphBoundsMap(solved))
    ).toEqual([]);
  });
});
