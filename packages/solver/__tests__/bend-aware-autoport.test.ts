import { describe, expect, it } from "vitest";
import {
  assertValidSceneGraph,
  type Glyph,
  type Path,
  type Region,
  type SpatialConstraint,
  type UniversalDiagramSceneGraph,
} from "@udsg/schema";
import { DesignTokenResolver, loadThemeDictionary } from "@udsg/tokens";
import { solveSceneGraph, type SolvedSceneGraph } from "@udsg/solver";

// ============================================================================
// Milestone-21 §5 — analytic bend-aware auto-port & perpendicular host-facing
// preference (Work Items 2 & 4)
//
// `resolveEndpointPointAndPort` used to pick an auto face with a pure
// `|dx| / width` vs. `|dy| / height` tie-breaker. That systematically picked the
// wrong face for:
//   - wide/short `folded_corner` notes with a lateral host (a tiny height inflated
//     `|dy| / height`, so the note exited `bottom` instead of the host-facing
//     `right`/`left`), and
//   - wide/short anisotropic diagonal targets (a tiny height again favoured
//     `top`/`bottom` over a 1-bend lateral entry).
//
// §5 replaces the tie-breaker with a deterministic `O(1)` analytic face-pair bend
// estimator (`0` = clear opposing overlap, `1` = orthogonal L-quadrant match,
// `2` = detour). Candidate faces are scored against the opposite endpoint — using
// its already-locked port when available — so `right -> top` (1 bend) strictly
// beats `right -> left` (2 bends) on a below-right disjoint-`y` target. The pre-§5
// heuristic is retained as the equal-bend tie-breaker, so every port choice that is
// already minimal is preserved.
// ============================================================================

function createResolver(): DesignTokenResolver {
  return new DesignTokenResolver(loadThemeDictionary("blueprint-light"));
}

function rootField(): UniversalDiagramSceneGraph["entities"]["fields"] {
  return {
    field_root: {
      id: "field_root",
      kind: "field",
      zIndex: 0,
      semanticRole: "canvas.root",
      parentRegionId: null,
      mode: "cartesian",
      collisionPolicy: "permeable",
    },
  };
}

function paramRegion(
  id: string,
  width: number,
  height: number,
  shape: "rectangle" | "folded_corner" = "rectangle",
  semanticRole = "entity.primary",
  zIndex = 5
): Region {
  return {
    id,
    kind: "region",
    zIndex,
    semanticRole,
    fieldId: "field_root",
    definition: { mode: "parametric", shape, width, height },
    clipChildren: false,
  };
}

function orthogonalPath(
  id: string,
  from: string,
  to: string,
  startPort?: Path["start"]["port"],
  endPort?: Path["end"]["port"]
): Path {
  return {
    id,
    kind: "path",
    zIndex: 20,
    semanticRole: "connector.sync",
    fieldId: "field_root",
    curveType: "orthogonal",
    start: { targetIds: [from], ...(startPort ? { port: startPort } : {}) },
    end: { targetIds: [to], ...(endPort ? { port: endPort } : {}) },
    startMarker: "none",
    endMarker: "arrow_filled",
  };
}

function offset(
  id: string,
  entityId: string,
  referenceEntityId: string,
  dx: number,
  dy: number
): SpatialConstraint {
  return {
    id,
    type: "offset",
    entityId,
    referenceEntityId,
    delta: { dx, dy },
  } as SpatialConstraint;
}

function scene(
  regions: Record<string, Region>,
  paths: Record<string, Path>,
  constraints: SpatialConstraint[]
): UniversalDiagramSceneGraph {
  return {
    version: "1.0.0",
    rootFieldId: "field_root",
    themeId: "blueprint-light",
    entities: { fields: rootField(), regions, paths, glyphs: {} },
    operators: { booleans: [], constraints },
  };
}

function warningCodes(solved: SolvedSceneGraph): string[] {
  return solved.warnings.map((w) => w.code);
}

// ----------------------------------------------------------------------------
// 1. Wide/short `folded_corner` note, perpendicular host-facing lateral exit
// ----------------------------------------------------------------------------
//
// A 360×48 note with a lateral host overlapping its `y` span. Pre-§5 the note
// exited `bottom` (a 1-bend L toward the host) because `|dy| / 48` dominated
// `|dx| / 360`; §5 detects the perpendicular overlap and prefers the host-facing
// `right` face for a 0-bend straight lane.

function foldedNoteScene(): UniversalDiagramSceneGraph {
  return scene(
    {
      reg_note: paramRegion("reg_note", 360, 48, "folded_corner", "entity.secondary"),
      reg_host: paramRegion("reg_host", 90, 120),
    },
    { p_note: orthogonalPath("p_note", "reg_note", "reg_host") },
    [offset("o_host", "reg_host", "reg_note", 460, 10)]
  );
}

describe("Milestone-21 §5 — analytic bend-aware auto-port", () => {
  it("exits a wide/short folded_corner note laterally toward its perpendicular host (0 bends)", () => {
    const s = foldedNoteScene();
    assertValidSceneGraph(s);
    const solved = solveSceneGraph(s, createResolver());
    const note = solved.regions.reg_note!.bounds;
    const host = solved.regions.reg_host!.bounds;
    const path = solved.paths.p_note!;

    // The host overlaps the note's `y` span (perpendicular box overlap).
    const yOverlap =
      Math.min(note.y + note.height, host.y + host.height) - Math.max(note.y, host.y);
    expect(yOverlap).toBeGreaterThan(0);
    // The host sits to the note's right (lateral).
    expect(host.x).toBeGreaterThan(note.x + note.width);

    // Host-facing lateral exit → straight lane, not a bottom exit.
    expect(path.startPort).toBe("right");
    expect(path.endPort).toBe("left");
    expect(path.bendCount).toBe(0);
    expect(path.points).toHaveLength(2);
    expect(path.points[0]!.y).toBeCloseTo(path.points[1]!.y, 6);
    expect(warningCodes(solved)).toEqual([]);
    expect(solved.warnings).toEqual([]);
  });

  // --------------------------------------------------------------------------
  // 2. Wide/short anisotropic diagonal target → 1-bend lateral entry
  // --------------------------------------------------------------------------
  //
  // A wide/short 281×118 `PaymentGateway`-style target with a diagonal source.
  // Pre-§5 `|dy| / 118` dominated and picked a vertical entry (2 bends); §5 selects
  // the 1-bend L entry.

  function diagonalTargetScene(): UniversalDiagramSceneGraph {
    return scene(
      {
        reg_src: paramRegion("reg_src", 80, 40),
        reg_pay: paramRegion("reg_pay", 281, 118),
      },
      { p: orthogonalPath("p", "reg_src", "reg_pay") },
      [offset("o", "reg_pay", "reg_src", 300, 200)]
    );
  }

  it("enters a wide/short anisotropic diagonal target in a single bend", () => {
    const s = diagonalTargetScene();
    assertValidSceneGraph(s);
    const solved = solveSceneGraph(s, createResolver());
    const pay = solved.regions.reg_pay!.bounds;
    const src = solved.regions.reg_src!.bounds;
    const path = solved.paths.p!;

    // Wide/short (anisotropic) target, diagonal from the source.
    expect(pay.width / pay.height).toBeGreaterThan(1.5);
    expect(pay.x).toBeGreaterThan(src.x + src.width);
    expect(pay.y).toBeGreaterThan(src.y + src.height);

    expect(path.bendCount).toBe(1);
    expect(path.points).toHaveLength(3);
    expect(warningCodes(solved)).toEqual([]);
    expect(solved.warnings).toEqual([]);
  });

  // --------------------------------------------------------------------------
  // 3. Explicit opposite port regression (`class-model` path_rel_implements)
  // --------------------------------------------------------------------------
  //
  // `fromPort: "right"` into a wide/short below-right disjoint-`y` target. The
  // estimator must score `right -> top` (1 bend) strictly better than
  // `right -> left` (2 bends) — a 1 → 2 bend regression guard.

  function explicitOppositeScene(): UniversalDiagramSceneGraph {
    return scene(
      {
        reg_client: paramRegion("reg_client", 251.23, 180),
        reg_auth: paramRegion("reg_auth", 288.79, 118.4),
      },
      { p_rel: orthogonalPath("p_rel", "reg_client", "reg_auth", "right") },
      [offset("o_auth", "reg_auth", "reg_client", 379.23, 368.8)]
    );
  }

  it("keeps right -> top (1 bend) over right -> left (2 bends) on a below-right disjoint-y target", () => {
    const s = explicitOppositeScene();
    assertValidSceneGraph(s);
    const solved = solveSceneGraph(s, createResolver());
    const client = solved.regions.reg_client!.bounds;
    const auth = solved.regions.reg_auth!.bounds;
    const path = solved.paths.p_rel!;

    // The locked `right` face and the target are disjoint on `y` (no opposing overlap).
    expect(path.startPort).toBe("right");
    const clientY = [client.y, client.y + client.height];
    const authY = [auth.y, auth.y + auth.height];
    expect(Math.min(clientY[1]!, authY[1]!) - Math.max(clientY[0]!, authY[0]!)).toBeLessThan(0);

    expect(path.endPort).toBe("top");
    expect(path.bendCount).toBe(1);
    expect(path.points).toHaveLength(3);
    expect(warningCodes(solved)).toEqual([]);
    expect(solved.warnings).toEqual([]);
  });

  // --------------------------------------------------------------------------
  // 4. Precedence: explicit `endpoint.port` locks the face
  // --------------------------------------------------------------------------

  it("preserves an explicit endpoint.port over the analytic estimator", () => {
    const s = scene(
      {
        reg_note: paramRegion("reg_note", 360, 48, "folded_corner", "entity.secondary"),
        reg_host: paramRegion("reg_host", 90, 120),
      },
      // The estimator would pick `right`; the explicit `bottom` lock must win.
      { p_note: orthogonalPath("p_note", "reg_note", "reg_host", "bottom") },
      [offset("o_host", "reg_host", "reg_note", 460, 10)]
    );
    assertValidSceneGraph(s);
    const solved = solveSceneGraph(s, createResolver());
    const path = solved.paths.p_note!;

    expect(path.startPort).toBe("bottom");
    const start = path.points[0]!;
    const note = solved.regions.reg_note!.bounds;
    expect(start.y).toBeCloseTo(note.y + note.height, 6);
    expect(warningCodes(solved)).toEqual([]);
  });

  // --------------------------------------------------------------------------
  // 5. Precedence: Pass-2 `axial` lock (`track` field)
  // --------------------------------------------------------------------------
  //
  // A path placed in a `y`-axis track records a Pass-2 `pathAxialCoords.y` lock, so
  // both endpoints attach on the lateral (`left`/`right`) faces at the track's `y`
  // — before the analytic estimator can run.

  function axialLockScene(): UniversalDiagramSceneGraph {
    return {
      version: "1.0.0",
      rootFieldId: "field_root",
      themeId: "blueprint-light",
      entities: {
        fields: {
          field_root: {
            id: "field_root",
            kind: "field",
            zIndex: 0,
            semanticRole: "canvas.root",
            parentRegionId: null,
            mode: "track",
            collisionPolicy: "permeable",
            tracks: [
              { id: "t_x0", index: 0, axis: "x", size: "auto" },
              { id: "t_x1", index: 1, axis: "x", size: "auto" },
              { id: "t_y0", index: 0, axis: "y", size: "auto" },
            ],
          },
        },
        regions: {
          reg_a: paramRegion("reg_a", 100, 50),
          reg_b: paramRegion("reg_b", 100, 50),
        },
        paths: { p_ab: orthogonalPath("p_ab", "reg_a", "reg_b") },
        glyphs: {},
      },
      operators: {
        booleans: [],
        constraints: [
          { id: "t_ax", type: "track", entityId: "reg_a", fieldId: "field_root", trackId: "t_x0", alignInTrack: "center" },
          { id: "t_ay", type: "track", entityId: "reg_a", fieldId: "field_root", trackId: "t_y0", alignInTrack: "center" },
          { id: "t_bx", type: "track", entityId: "reg_b", fieldId: "field_root", trackId: "t_x1", alignInTrack: "center" },
          { id: "t_by", type: "track", entityId: "reg_b", fieldId: "field_root", trackId: "t_y0", alignInTrack: "center" },
          { id: "t_py", type: "track", entityId: "p_ab", fieldId: "field_root", trackId: "t_y0", alignInTrack: "center" },
          { id: "d_x", type: "distribute", entityIds: ["reg_a", "reg_b"], axis: "x", monotonic: true, gapToken: "space.xxl" },
        ],
      },
    };
  }

  it("preserves a Pass-2 axial lock (lateral faces at the locked y) over the estimator", () => {
    const s = axialLockScene();
    assertValidSceneGraph(s);
    const solved = solveSceneGraph(s, createResolver());
    const path = solved.paths.p_ab!;

    expect(path.startPort).toBe("right");
    expect(path.endPort).toBe("left");
    expect(path.bendCount).toBe(0);
    // Both endpoints share the locked track `y` (horizontal straight lane).
    expect(path.points[0]!.y).toBeCloseTo(path.points[1]!.y, 6);
    expect(warningCodes(solved)).toEqual([]);
    expect(solved.warnings).toEqual([]);
  });

  // --------------------------------------------------------------------------
  // 6. Precedence: polar `arc` outward-tangent selection
  // --------------------------------------------------------------------------
  //
  // A polar ring's `arc` connectors select their outward-tangent faces
  // (`selectOutwardArcPort`) before the estimator. For `arc_1` (`reg_n1` → `reg_n2`)
  // the center-to-center estimator would pick `bottom` (`reg_n1` is above
  // `reg_n2`), but the outward tangent keeps `right`.

  function polarRingScene(): UniversalDiagramSceneGraph {
    const widths = [110, 125, 140, 160, 180];
    const ids = widths.map((_, i) => `reg_n${i}`);
    const regions: Record<string, Region> = {};
    const paths: Record<string, Path> = {};
    ids.forEach((id, i) => {
      regions[id] = {
        id,
        kind: "region",
        zIndex: 5,
        semanticRole: "entity.primary",
        fieldId: "field_polar",
        definition: { mode: "parametric", shape: "rectangle", width: widths[i]!, height: 40 },
        clipChildren: false,
      };
      const to = ids[(i + 1) % ids.length]!;
      paths[`arc_${i}`] = {
        id: `arc_${i}`,
        kind: "path",
        zIndex: 3,
        semanticRole: "connector.sync",
        fieldId: "field_polar",
        curveType: "arc",
        start: { targetIds: [id] },
        end: { targetIds: [to] },
        startMarker: "none",
        endMarker: "arrow_filled",
      };
    });
    return {
      version: "1.0.0",
      rootFieldId: "field_polar",
      themeId: "blueprint-light",
      entities: {
        fields: {
          field_polar: {
            id: "field_polar",
            kind: "field",
            zIndex: 0,
            semanticRole: "canvas.root",
            parentRegionId: null,
            mode: "polar",
            polarConfig: { startAngleDeg: -90, endAngleDeg: 270, innerRadiusRatio: 0 },
            collisionPolicy: "permeable",
          },
        },
        regions,
        paths,
        glyphs: {},
      },
      operators: {
        booleans: [],
        constraints: [
          { id: "c_ring", type: "distribute", entityIds: ids, axis: "angular", monotonic: true, gapToken: "space.lg" },
        ],
      },
    };
  }

  it("preserves polar arc outward-tangent port selection over the estimator", () => {
    const s = polarRingScene();
    assertValidSceneGraph(s);
    const solved = solveSceneGraph(s, createResolver());

    // `arc_1` (upper-right → lower-middle) would be `bottom` under a center-to-center
    // estimator, but the outward tangent keeps `right`.
    const arc1 = solved.paths.arc_1!;
    expect(arc1.startPort).toBe("right");
    expect(arc1.endPort).toBe("right");

    // Every ring arc attaches on a cardinal face and stays warning-free.
    for (const id of Object.keys(solved.paths)) {
      const p = solved.paths[id]!;
      expect(["top", "bottom", "left", "right"]).toContain(p.startPort);
      expect(["top", "bottom", "left", "right"]).toContain(p.endPort);
    }
    expect(warningCodes(solved)).toEqual([]);
    expect(solved.warnings).toEqual([]);
  });

  // --------------------------------------------------------------------------
  // 7. Precedence: `MountConstraint` outward bias
  // --------------------------------------------------------------------------
  //
  // A right-mounted port with two external diagonal targets. `resolveMountPortBias`
  // forces the outward `right` face before the estimator (which would otherwise pick
  // `top`/`bottom` for the two targets).

  function mountedPortScene(): UniversalDiagramSceneGraph {
    const s = scene(
      {
        reg_host: { ...paramRegion("reg_host", 220, 120, "rectangle", "zone.boundary", 5) },
        reg_port: paramRegion("reg_port", 12, 12, "rectangle", "entity.primary", 11),
        reg_queue: paramRegion("reg_queue", 120, 120, "rectangle", "entity.primary", 10),
        reg_render: paramRegion("reg_render", 120, 120, "rectangle", "entity.primary", 10),
      },
      {
        path_rel_queue: orthogonalPath("path_rel_queue", "reg_queue", "reg_port"),
        path_rel_render: orthogonalPath("path_rel_render", "reg_render", "reg_port"),
      },
      [
        {
          id: "c_host_title",
          type: "contain",
          parentRegionId: "reg_host",
          childIds: ["g_host_title"],
          layout: "stack_v",
          align: "center",
          paddingToken: "space.md",
        } as SpatialConstraint,
        {
          id: "m_port",
          type: "mount",
          entityId: "reg_port",
          parentRegionId: "reg_host",
          position: "right",
          at: 0.5,
        } as SpatialConstraint,
        offset("off_queue", "reg_queue", "reg_host", -60, -120),
        offset("off_render", "reg_render", "reg_host", -60, 120),
      ]
    );
    const glyph: Glyph = {
      id: "g_host_title",
      kind: "glyph",
      zIndex: 12,
      semanticRole: "glyph.label.node",
      fieldId: "field_root",
      content: { contentType: "text", text: "NotificationService", maxWidth: 200, align: "center" },
    };
    s.entities.glyphs.g_host_title = glyph;
    return s;
  }

  it("preserves MountConstraint outward bias over the estimator", () => {
    const s = mountedPortScene();
    assertValidSceneGraph(s);
    const solved = solveSceneGraph(s, createResolver());
    const host = solved.regions.reg_host!.bounds;
    const port = solved.regions.reg_port!.bounds;

    expect(port.x + port.width / 2).toBeCloseTo(host.x + host.width, 2);
    for (const id of ["path_rel_queue", "path_rel_render"]) {
      const path = solved.paths[id]!;
      expect(path.endPort).toBe("right");
      const end = path.points[path.points.length - 1]!;
      expect(end.x).toBeCloseTo(port.x + port.width, 2);
      expect(end.x).toBeGreaterThan(host.x + host.width);
    }
    expect(solved.warnings).toEqual([]);
  });

  // --------------------------------------------------------------------------
  // 8. Determinism
  // --------------------------------------------------------------------------

  it("is byte-identical across repeated solves of every canonical scene", () => {
    for (const build of [
      foldedNoteScene,
      diagonalTargetScene,
      explicitOppositeScene,
      axialLockScene,
      polarRingScene,
      mountedPortScene,
    ]) {
      const first = solveSceneGraph(build(), createResolver());
      const second = solveSceneGraph(build(), createResolver());
      expect(JSON.stringify(second)).toBe(JSON.stringify(first));
    }
  });
});
