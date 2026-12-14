// M24 §5 — repo-only clean-room battery execution driver.
//
// Runs the prioritized slice (from the S4 harness `probes.mjs`) against the FROZEN
// `v1.3.7` dist, staged in isolation by the S4 `stage.mjs`. Each probe is driven
// through the bundled MCP server from an external workdir with ZERO repo access;
// per-probe artifacts (`.udsg.json` / `.svg` / `.png`) and a verbatim
// `<id>-session-log-excerpt.md` are captured under
// `docs/milestone/m24-session-5/stress-test-v1.4.0/diagrams/`.
//
// Manual probes (natural-language asks) are executed here by the session executor
// as a clean-room caller: each is an authored declarative `create_diagram` /
// `patch_diagram` / `switch_theme` sequence derived from the ask. The frozen
// artifact is the evidence; `verify.mjs` re-solves it in-repo afterwards.
//
// NOT shipped; observational only (never wired into `npm test`).
//
// Usage:  node run-slice.mjs            # run every probe that has an authored input
//         node run-slice.mjs --only id  # run a single probe id

import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { prioritizedSlice, PROBES } from "../../m24-session-4/harness/probes.mjs";
import { stagePlugin, REPO_ROOT } from "../../m24-session-4/harness/stage.mjs";

const HERE = resolve(fileURLToPath(import.meta.url), "..");
const S5 = resolve(HERE, "..");
const OUT = join(S5, "stress-test-v1.4.0");
const DIAGRAMS = join(OUT, "diagrams");
const CORPUS = join(REPO_ROOT, "skills/universal-diagram/references/corpus");
const RECIPES = join(REPO_ROOT, "skills/universal-diagram/references/recipes");
const M23 = join(REPO_ROOT, "docs/milestone/m23-session-5/stress-test-v1.3.7/diagrams");

// ---------------------------------------------------------------------------
// Authored inputs — one declarative clean-room build per prioritized probe.
// `$corpus` / `$recipe` / `$m23` resolve to a canonical scene graph; a plain
// object is a macro input (or a raw scene graph) authored from the probe ask.
// ---------------------------------------------------------------------------

const flow3 = {
  macro: "flowchart",
  themeId: "blueprint-light",
  direction: "TB",
  nodes: [
    { id: "n1", label: "Start" },
    { id: "n2", label: "Log" },
    { id: "n3", label: "Cache" },
  ],
  edges: [
    { from: "n1", to: "n2" },
    { from: "n1", to: "n3" },
  ],
};

const structurePorts = {
  macro: "structure",
  themeId: "blueprint-light",
  nodes: [
    { id: "api", kind: "component", label: "API", ports: [{ id: "left", label: "in", position: "left" }] },
    { id: "web", kind: "component", label: "Web", ports: [{ id: "right", label: "out", position: "right" }] },
  ],
  relationships: [{ from: "api", to: "web", kind: "dependency" }],
};

const structureWidePorts = {
  macro: "structure",
  themeId: "blueprint-light",
  nodes: [
    { id: "u", kind: "component", label: "Upstream", ports: [{ id: "left", label: "request", position: "left" }] },
    { id: "v", kind: "component", label: "Downstream", ports: [{ id: "right", label: "response", position: "right" }] },
  ],
  relationships: [{ from: "u", to: "v", kind: "dependency" }],
};

const collinearFlow = {
  macro: "flowchart",
  themeId: "blueprint-light",
  direction: "LR",
  nodes: [
    { id: "a1", label: "Enqueue A" },
    { id: "a2", label: "Enqueue B" },
    { id: "a3", label: "Enqueue C" },
    { id: "b1", label: "Process A" },
    { id: "b2", label: "Process B" },
    { id: "b3", label: "Process C" },
  ],
  edges: [
    { from: "a1", to: "b1" },
    { from: "a2", to: "b2" },
    { from: "a3", to: "b3" },
  ],
};

const rankingFlow = {
  macro: "flowchart",
  themeId: "blueprint-light",
  direction: "LR",
  nodes: [
    { id: "order_in", label: "Order In" },
    { id: "fraud", label: "Fraud Check" },
    { id: "manual", label: "Manual Review" },
    { id: "pay", label: "Take Payment" },
    { id: "stock", label: "Check Stock" },
    { id: "backorder", label: "Backorder" },
    { id: "notify", label: "Notify Customer" },
    { id: "restock", label: "Restock" },
    { id: "pick", label: "Pick Items" },
    { id: "pack", label: "Pack" },
    { id: "ship", label: "Ship" },
    { id: "ship_ok", label: "Shipment Confirmed" },
    { id: "done", label: "Order Fulfilled" },
  ],
  edges: [
    { from: "order_in", to: "fraud" },
    { from: "fraud", to: "manual" },
    { from: "fraud", to: "pay" },
    { from: "pay", to: "order_in" },
    { from: "pay", to: "stock" },
    { from: "stock", to: "backorder" },
    { from: "backorder", to: "notify" },
    { from: "notify", to: "restock" },
    { from: "restock", to: "pick" },
    { from: "stock", to: "pick" },
    { from: "pick", to: "pack" },
    { from: "pack", to: "ship" },
    { from: "ship", to: "ship_ok" },
    { from: "ship_ok", to: "done" },
    { from: "ship_ok", to: "pack" },
  ],
};

const arrowVertexFlow = {
  macro: "flowchart",
  themeId: "blueprint-light",
  direction: "TB",
  nodes: [
    { id: "start", label: "Receive Request" },
    { id: "check", label: "Authorized?", shape: "diamond" },
    { id: "grant", label: "Grant" },
    { id: "deny", label: "Deny" },
  ],
  edges: [
    { from: "start", to: "check" },
    { from: "check", to: "grant", label: "yes" },
    { from: "check", to: "deny", label: "no" },
  ],
};

/** A dense `rows`×`cols` grid of small labelled cards (label-density probe). */
function denseMatrix(rows, cols) {
  const regions = {};
  const glyphs = {};
  const constraints = [];
  const xTracks = [];
  const yTracks = [];
  for (let c = 0; c < cols; c += 1) xTracks.push({ id: `col_${c}`, index: c, axis: "x", size: "auto" });
  for (let r = 0; r < rows; r += 1) yTracks.push({ id: `row_${r}`, index: r, axis: "y", size: "auto" });
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const id = `reg_c${r}_${c}`;
      regions[id] = {
        id,
        kind: "region",
        zIndex: 10,
        semanticRole: "entity.primary",
        fieldId: "field_grid",
        clipChildren: false,
        definition: { mode: "parametric", shape: "rectangle" },
      };
      glyphs[`g_c${r}_${c}`] = {
        id: `g_c${r}_${c}`,
        kind: "glyph",
        zIndex: 11,
        semanticRole: "glyph.label.node",
        fieldId: "field_grid",
        content: { contentType: "text", text: `Cell ${r + 1}.${c + 1}`, align: "center", maxWidth: 72 },
      };
      constraints.push({
        id: `c_c${r}_${c}`,
        type: "contain",
        parentRegionId: id,
        childIds: [`g_c${r}_${c}`],
        layout: "stack_v",
        align: "center",
        paddingToken: "space.xs",
      });
      constraints.push({
        id: `t_c${r}_${c}_x`,
        type: "track",
        entityId: id,
        fieldId: "field_grid",
        trackId: `col_${c}`,
        alignInTrack: "center",
      });
      constraints.push({
        id: `t_c${r}_${c}_y`,
        type: "track",
        entityId: id,
        fieldId: "field_grid",
        trackId: `row_${r}`,
        alignInTrack: "center",
      });
    }
  }
  return {
    version: "1.0.0",
    rootFieldId: "field_grid",
    themeId: "blueprint-light",
    entities: {
      fields: {
        field_grid: {
          id: "field_grid",
          kind: "field",
          zIndex: 0,
          semanticRole: "canvas.root",
          parentRegionId: null,
          mode: "track",
          tracks: [...xTracks, ...yTracks],
          collisionPolicy: "permeable",
        },
      },
      regions,
      paths: {},
      glyphs,
    },
    operators: { booleans: [], constraints },
  };
}

/** A raw atomic composition: a container holding three labelled cards + connectors. */
const atomicComposition = {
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
        mode: "cartesian",
        collisionPolicy: "permeable",
      },
    },
    regions: {
      reg_pipeline: {
        id: "reg_pipeline",
        kind: "region",
        zIndex: 1,
        semanticRole: "entity.secondary",
        fieldId: "field_root",
        clipChildren: false,
        definition: { mode: "parametric", shape: "rectangle" },
      },
      reg_step_a: {
        id: "reg_step_a",
        kind: "region",
        zIndex: 10,
        semanticRole: "entity.primary",
        fieldId: "field_root",
        clipChildren: false,
        definition: { mode: "parametric", shape: "rectangle" },
      },
      reg_step_b: {
        id: "reg_step_b",
        kind: "region",
        zIndex: 10,
        semanticRole: "entity.primary",
        fieldId: "field_root",
        clipChildren: false,
        definition: { mode: "parametric", shape: "rectangle" },
      },
      reg_step_c: {
        id: "reg_step_c",
        kind: "region",
        zIndex: 10,
        semanticRole: "entity.primary",
        fieldId: "field_root",
        clipChildren: false,
        definition: { mode: "parametric", shape: "rectangle" },
      },
    },
    paths: {
      path_a_b: {
        id: "path_a_b",
        kind: "path",
        zIndex: 5,
        semanticRole: "connector.sync",
        fieldId: "field_root",
        curveType: "orthogonal",
        start: { targetIds: ["reg_step_a"] },
        end: { targetIds: ["reg_step_b"] },
        startMarker: "none",
        endMarker: "arrow_filled",
      },
      path_b_c: {
        id: "path_b_c",
        kind: "path",
        zIndex: 5,
        semanticRole: "connector.sync",
        fieldId: "field_root",
        curveType: "orthogonal",
        start: { targetIds: ["reg_step_b"] },
        end: { targetIds: ["reg_step_c"] },
        startMarker: "none",
        endMarker: "arrow_filled",
      },
    },
    glyphs: {
      g_step_a: { id: "g_step_a", kind: "glyph", zIndex: 11, semanticRole: "glyph.label.node", fieldId: "field_root", content: { contentType: "text", text: "Extract", align: "center" } },
      g_step_b: { id: "g_step_b", kind: "glyph", zIndex: 11, semanticRole: "glyph.label.node", fieldId: "field_root", content: { contentType: "text", text: "Transform", align: "center" } },
      g_step_c: { id: "g_step_c", kind: "glyph", zIndex: 11, semanticRole: "glyph.label.node", fieldId: "field_root", content: { contentType: "text", text: "Load", align: "center" } },
    },
  },
  operators: {
    booleans: [],
    constraints: [
      { id: "c_pipeline", type: "contain", parentRegionId: "reg_pipeline", childIds: ["reg_step_a", "reg_step_b", "reg_step_c"], layout: "stack_h", align: "center", paddingToken: "space.lg", gapToken: "space.xxl" },
      { id: "c_step_a", type: "contain", parentRegionId: "reg_step_a", childIds: ["g_step_a"], layout: "stack_v", align: "center", paddingToken: "space.sm" },
      { id: "c_step_b", type: "contain", parentRegionId: "reg_step_b", childIds: ["g_step_b"], layout: "stack_v", align: "center", paddingToken: "space.sm" },
      { id: "c_step_c", type: "contain", parentRegionId: "reg_step_c", childIds: ["g_step_c"], layout: "stack_v", align: "center", paddingToken: "space.sm" },
    ],
  },
};

// ---------------------------------------------------------------------------
// The slice: probe id → authored clean-room build (steps).
//   create  : input (macro/scene or $corpus/$recipe/$m23 marker)
//   patch   : RFC 6902 ops array
//   switch  : { themeId }
//   expectError : the step is expected to be rejected (recorded as evidence)
// ---------------------------------------------------------------------------
const SLICE = {
  // --- Tier 1 — Family spine (canonical reference builds) ---
  "T1-F1-flow": { provenance: "corpus:flowchart (F1)", steps: [{ create: { $corpus: "flowchart" } }] },
  "T1-F1-swimlane": { provenance: "corpus:swimlane (F1)", steps: [{ create: { $corpus: "swimlane" } }] },
  "T1-F2-sequence": { provenance: "corpus:auth-sequence (F2)", steps: [{ create: { $corpus: "auth-sequence" } }] },
  "T1-F3-class": { provenance: "corpus:class-model (F3)", steps: [{ create: { $corpus: "class-model" } }] },
  "T1-F3-component": { provenance: "corpus:component-model (F3)", steps: [{ create: { $corpus: "component-model" } }] },
  "T1-F4-usecase": { provenance: "corpus:uml-usecase (F4)", steps: [{ create: { $corpus: "uml-usecase" } }] },
  "T1-F4-activity": { provenance: "corpus:uml-activity (F4)", steps: [{ create: { $corpus: "uml-activity" } }] },
  "T1-F4-state": { provenance: "corpus:uml-state (F4)", steps: [{ create: { $corpus: "uml-state" } }] },
  "T1-F5-communication": { provenance: "corpus:uml-communication (F5)", steps: [{ create: { $corpus: "uml-communication" } }] },
  "T1-F5-timing": { provenance: "corpus:uml-timing (F5)", steps: [{ create: { $corpus: "uml-timing" } }] },
  "T1-F6-tree": { provenance: "corpus:org-chart (F6)", steps: [{ create: { $corpus: "org-chart" } }] },
  "T1-F7-ring": { provenance: "corpus:ring (F7)", steps: [{ create: { $corpus: "ring" } }] },
  "T1-F7-radar": { provenance: "corpus:radar (F7)", steps: [{ create: { $corpus: "radar" } }] },
  "T1-F8-matrix": { provenance: "recipe:flush-track-swimlanes-matrices (F8)", steps: [{ create: { $recipe: "flush-track-swimlanes-matrices" } }] },
  "T1-F8-pyramid": { provenance: "recipe:cartesian-pyramids-trapezoid-tiers (F8)", steps: [{ create: { $recipe: "cartesian-pyramids-trapezoid-tiers" } }] },
  "T1-F9-atomic": { provenance: "authored raw composition (F9)", steps: [{ create: atomicComposition }] },

  // --- Tier 2 — Mechanism & trap matrix (authored) ---
  "T2-distribute-topological": {
    provenance: "flowchart (topological) + distribute constraint",
    steps: [
      { create: flow3 },
      {
        patch: [
          { op: "add", path: "/operators/constraints/-", value: { id: "cst_dist", type: "distribute", entityIds: ["reg_n2", "reg_n3"], axis: "x", monotonic: false, gapToken: "space.lg" } },
        ],
      },
    ],
  },
  "T2-align-polar": {
    provenance: "ring (polar) + align constraint",
    steps: [
      { create: { $corpus: "ring" } },
      { patch: [{ op: "add", path: "/operators/constraints/-", value: { id: "cst_align", type: "align", entityIds: ["reg_node_plan", "reg_node_build"], axis: "x", mode: "center" } }] },
    ],
  },
  "T2-track-outside": {
    provenance: "pyramid (cartesian) + declared track + track constraint (silent no-op)",
    steps: [
      { create: { $recipe: "cartesian-pyramids-trapezoid-tiers" } },
      { patch: [{ op: "add", path: "/entities/fields/field_pyramid/tracks", value: [{ id: "t1", index: 0, axis: "x", size: "auto" }] }] },
      { patch: [{ op: "add", path: "/operators/constraints/-", value: { id: "cst_track", type: "track", entityId: "reg_tier_top", fieldId: "field_pyramid", trackId: "t1", alignInTrack: "center" } }] },
    ],
  },
  "T2-offset-order": {
    provenance: "flowchart + offset then align",
    steps: [
      { create: flow3 },
      { patch: [{ op: "add", path: "/operators/constraints/-", value: { id: "cst_offset", type: "offset", entityId: "reg_n3", referenceEntityId: "reg_n2", delta: { dx: 26, dy: 0 } } }] },
      { patch: [{ op: "add", path: "/operators/constraints/-", value: { id: "cst_align", type: "align", entityIds: ["reg_n1", "reg_n2"], axis: "x", mode: "center" } }] },
    ],
  },
  "T2-align-same-field": {
    provenance: "uml-state + cross-field align (expected rejection)",
    steps: [
      { create: { $corpus: "uml-state" } },
      { expectError: true, patch: [{ op: "add", path: "/operators/constraints/-", value: { id: "cst_align_xfield", type: "align", entityIds: ["reg_state_idle", "reg_state_validate"], axis: "x", mode: "center" } }] },
    ],
  },
  "T2-port-width": {
    provenance: "structure components + port-width patch",
    steps: [
      { create: structureWidePorts },
      { patch: [{ op: "add", path: "/entities/regions/reg_port_u_left/definition/width", value: 160 }] },
    ],
  },
  "T2-multiturn-refine": {
    provenance: "flowchart + relabel & highlight patches",
    steps: [
      { create: flow3 },
      {
        patch: [
          { op: "replace", path: "/entities/glyphs/glyph_n2/content/text", value: "Audit Log" },
          { op: "add", path: "/entities/regions/reg_n2/tokenOverrides", value: { fill: "{primitives.color.rose.50}" } },
        ],
      },
    ],
  },
  "T2-theme-swap": {
    provenance: "flowchart + switch_theme",
    steps: [
      { create: flow3 },
      { switch: { themeId: "blueprint-dark" } },
    ],
  },

  // --- Tier 3 — Quality bar (authored) ---
  "T3-collinear": { provenance: "flowchart LR — three parallel connectors", steps: [{ create: collinearFlow }] },
  "T3-ranking": { provenance: "flowchart LR — 13 nodes, two rework loops", steps: [{ create: rankingFlow }] },
  "T3-arrow-vertex": { provenance: "flowchart TB — box → diamond → outcomes", steps: [{ create: arrowVertexFlow }] },
  "T3-label-density": { provenance: "authored 3×4 track grid of small labelled cards", steps: [{ create: denseMatrix(3, 4) }] },

  // --- Regression anchor (frozen M23 `v1.3.7` scenes) ---
  "A-P1": { provenance: "M23 P1-flowchart (v1.3.7)", steps: [{ create: { $m23: "P1-flowchart" } }] },
  "A-P2": { provenance: "M23 P2-package (v1.3.7)", steps: [{ create: { $m23: "P2-package" } }] },
  "A-P3": { provenance: "M23 P3-component (v1.3.7)", steps: [{ create: { $m23: "P3-component" } }] },
  "A-P4": { provenance: "M23 P4-flowchart (v1.3.7)", steps: [{ create: { $m23: "P4-flowchart" } }] },
  "A-P5": {
    provenance: "M23 P5-state (v1.3.7) + cross-field align (expected rejection)",
    steps: [
      { create: { $m23: "P5-state" } },
      { expectError: true, patch: [{ op: "add", path: "/operators/constraints/-", value: { id: "cst_align_xfield", type: "align", entityIds: ["reg_state_idle", "reg_state_validate"], axis: "x", mode: "center" } }] },
    ],
  },
  "A-P6": { provenance: "M23 P6-flowchart (v1.3.7)", steps: [{ create: { $m23: "P6-flowchart" } }] },
  "A-P7": { provenance: "M23 P7-flowchart (v1.3.7)", steps: [{ create: { $m23: "P7-flowchart" } }] },

  // --- Scripted determinism probes (S4 fixed inputs) ---
  // NOTE: the S4 scripted `T2-scripted-structure-ports` input originally passed a
  // top-level `kind` (no per-node `kind`), which the `structure` macro rejects. S5
  // worked around it here; S6 fixed the root input in
  // `m24-session-4/harness/probes.mjs`, so this corrected equivalent is now the
  // canonical form (`structurePorts`, kept as an explicit fixed input).
  "T2-scripted-swimlane": { provenance: "S4 scripted: flowchart swimlane + tokenOverrides patch", steps: [{ create: { $scripted: "T2-scripted-swimlane" } }, { patch: { $scriptedPatch: "T2-scripted-swimlane" } }] },
  "T2-scripted-structure-ports": { provenance: "S4 scripted (S6-fixed): structure components + ports", steps: [{ create: structurePorts }] },
};

// ---------------------------------------------------------------------------
// Input resolution
// ---------------------------------------------------------------------------
function firstJsonBlock(file) {
  const md = readFileSync(file, "utf8");
  const m = md.match(/```json\r?\n([\s\S]*?)```/);
  if (!m) throw new Error(`No json block in ${file}`);
  return JSON.parse(m[1]);
}

function resolveInput(spec, scripted) {
  if (spec && typeof spec === "object" && !Array.isArray(spec)) {
    if ("$corpus" in spec) return JSON.parse(readFileSync(join(CORPUS, `${spec.$corpus}.udsg.json`), "utf8"));
    if ("$recipe" in spec) return firstJsonBlock(join(RECIPES, `${spec.$recipe}.md`));
    if ("$m23" in spec) return JSON.parse(readFileSync(join(M23, `${spec.$m23}.udsg.json`), "utf8"));
    if ("$scripted" in spec) {
      const probe = scripted.get(spec.$scripted);
      if (!probe) throw new Error(`Unknown scripted probe ${spec.$scripted}`);
      return probe.input;
    }
    if ("$scriptedPatch" in spec) {
      const probe = scripted.get(spec.$scriptedPatch);
      if (!probe) throw new Error(`Unknown scripted probe ${spec.$scriptedPatch}`);
      return probe.cleanup;
    }
  }
  return spec;
}

// ---------------------------------------------------------------------------
// MCP driving
// ---------------------------------------------------------------------------
function extractArtifacts(result) {
  if (result.isError) throw new Error(`MCP tool error: ${JSON.stringify(result.content)}`);
  const textBlock = result.content.find((b) => b.type === "text");
  return JSON.parse(textBlock.text);
}

async function connect(staged) {
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [staged.mcpServer],
    cwd: staged.workdir,
    stderr: "pipe",
  });
  const client = new Client({ name: "m24-s5-battery", version: "1.0.0" });
  await client.connect(transport);
  return client;
}

function summarizeLayout(meta) {
  const paths = Object.entries(meta.layout.paths)
    .map(([id, p]) => `${id} (${p.startPort}→${p.endPort}, bends ${p.bendCount})`)
    .join("; ");
  return {
    canvas: `${meta.canvasBounds.width}×${meta.canvasBounds.height}`,
    entities: `fields ${meta.entityCounts.fields} · regions ${meta.entityCounts.regions} · paths ${meta.entityCounts.paths} · glyphs ${meta.entityCounts.glyphs}`,
    paths: paths || "(none)",
    warnings: JSON.stringify(meta.warnings),
  };
}

function toolArgsForDisplay(tool, args) {
  const clone = { ...args };
  if (clone.input && typeof clone.input === "object" && "entities" in clone.input) {
    clone.input = "<< raw scene graph — see <id>.udsg.json >>";
  }
  return JSON.stringify(clone, null, 2);
}

function sessionLog(probe, entry, stepRecords) {
  const lines = [];
  lines.push(`# ${probe.ask ?? probe.id}`);
  lines.push("");
  lines.push(`**Probe:** \`${probe.id}\` · **Cell:** \`${probe.cell}\` · **Tier:** ${probe.tier} · **Provenance:** ${entry.provenance}`);
  lines.push("");
  lines.push("---");
  lines.push("");
  lines.push("## User");
  lines.push("");
  lines.push(probe.ask ?? "(fixed scripted input)");
  lines.push("");
  lines.push("---");
  lines.push("");
  lines.push("## Clean-room run (staged plugin · external workdir · zero repo access)");
  lines.push("");
  for (const rec of stepRecords) {
    lines.push(`**Step ${rec.index} — \`${rec.tool}\`**`);
    lines.push("");
    lines.push("```json");
    lines.push(rec.display);
    lines.push("```");
    lines.push("");
    if (rec.error) {
      lines.push(`→ **rejected**: \`${rec.error}\``);
    } else {
      lines.push(`→ warnings \`${rec.summary.warnings}\` · canvas \`${rec.summary.canvas}\` · ${rec.summary.entities}`);
      lines.push(`→ paths: ${rec.summary.paths}`);
    }
    lines.push("");
  }
  lines.push("---");
  lines.push("");
  lines.push("## Assistant");
  lines.push("");
  lines.push(entry.conclusion);
  lines.push("");
  lines.push("---");
  lines.push("");
  lines.push("## In-repo re-verification");
  lines.push("");
  lines.push(entry.verification);
  lines.push("");
  return lines.join("\n");
}

// ---------------------------------------------------------------------------
// Run
// ---------------------------------------------------------------------------
async function main() {
  const only = (() => {
    const i = process.argv.indexOf("--only");
    return i >= 0 ? process.argv[i + 1] : undefined;
  })();

  const all = prioritizedSlice();
  // Extend the S4 prioritized slice with the authored high-value Tier-2 mechanism
  // probes (the S4 slice keeps only `T2-scripted*`; the manual Tier-2 mechanism
  // probes are the highest-value trap evidence and are run here).
  const probeById = new Map(PROBES.map((p) => [p.id, p]));
  for (const id of Object.keys(SLICE)) {
    if (!all.some((p) => p.id === id)) {
      const p = probeById.get(id);
      if (p) all.push(p);
    }
  }
  const scripted = new Map(
    PROBES.filter((p) => !p.manual).map((p) => [p.id, p])
  );

  mkdirSync(DIAGRAMS, { recursive: true });
  const staged = stagePlugin();
  const client = await connect(staged);
  const results = [];
  try {
    for (const probe of all) {
      if (only && probe.id !== only) continue;
      const entry = SLICE[probe.id];
      if (!entry) {
        results.push({ id: probe.id, cell: probe.cell, tier: probe.tier, status: "deferred" });
        continue;
      }
      const stepRecords = [];
      let failed = false;
      for (let i = 0; i < entry.steps.length; i += 1) {
        const step = entry.steps[i];
        try {
          if (step.create !== undefined) {
            const input = resolveInput(step.create, scripted);
            const args = { input, outputPath: probe.id, formats: ["svg", "png"] };
            const meta = extractArtifacts(await client.callTool({ name: "create_diagram", arguments: args }));
            stepRecords.push({ index: i + 1, tool: "create_diagram", display: toolArgsForDisplay("create_diagram", args), summary: summarizeLayout(meta), meta });
          } else if (step.patch !== undefined) {
            const patch = resolveInput(step.patch, scripted);
            const args = { udsgPath: resolve(staged.workdir, `${probe.id}.udsg.json`), patch, formats: ["svg", "png"] };
            const res = await client.callTool({ name: "patch_diagram", arguments: args });
            if (res.isError) {
              if (!step.expectError) throw new Error(JSON.stringify(res.content));
              stepRecords.push({ index: i + 1, tool: "patch_diagram", display: toolArgsForDisplay("patch_diagram", args), error: res.content.find((b) => b.type === "text")?.text ?? "rejected" });
            } else {
              const meta = extractArtifacts(res);
              stepRecords.push({ index: i + 1, tool: "patch_diagram", display: toolArgsForDisplay("patch_diagram", args), summary: summarizeLayout(meta), meta });
            }
          } else if (step.switch !== undefined) {
            const args = { udsgPath: resolve(staged.workdir, `${probe.id}.udsg.json`), themeId: step.switch.themeId, formats: ["svg", "png"] };
            const meta = extractArtifacts(await client.callTool({ name: "switch_theme", arguments: args }));
            stepRecords.push({ index: i + 1, tool: "switch_theme", display: toolArgsForDisplay("switch_theme", args), summary: summarizeLayout(meta), meta });
          }
        } catch (err) {
          if (step.expectError) {
            stepRecords.push({ index: i + 1, tool: step.patch ? "patch_diagram" : "?", display: "(rejected)", error: err.message });
          } else {
            failed = true;
            stepRecords.push({ index: i + 1, tool: step.patch ? "patch_diagram" : "create_diagram", display: "(error)", error: err.message });
            break;
          }
        }
      }

      // Copy captured artifacts into the diagrams dir.
      const copied = [];
      for (const name of readdirSync(staged.workdir)) {
        if (name.startsWith(`${probe.id}.`)) {
          cpSync(join(staged.workdir, name), join(DIAGRAMS, name));
          copied.push(name);
        }
      }

      const final = [...stepRecords].reverse().find((r) => r.summary);
      const conclusion = final
        ? `Clean-room build complete. Final telemetry — warnings \`${final.summary.warnings}\`, canvas \`${final.summary.canvas}\`, ${final.summary.entities}. Paths: ${final.summary.paths}.`
        : "No rendered telemetry captured (probe recorded a rejection or errored).";
      const verification = "Pending — filled by `verify.mjs` (in-repo re-solve).";
      const entryRecord = { provenance: entry.provenance, conclusion, verification };

      writeFileSync(join(DIAGRAMS, `${probe.id}-session-log-excerpt.md`), sessionLog(probe, entryRecord, stepRecords));

      results.push({
        id: probe.id,
        cell: probe.cell,
        tier: probe.tier,
        status: failed ? "error" : "ran",
        provenance: entry.provenance,
        steps: stepRecords.map((r) => ({
          tool: r.tool,
          error: r.error ?? null,
          warnings: r.summary ? r.summary.warnings : null,
          canvas: r.summary ? r.summary.canvas : null,
          entities: r.summary ? r.summary.entities : null,
          paths: r.summary ? r.summary.paths : null,
        })),
        artifacts: copied.sort(),
      });
      console.log(`${failed ? "ERR " : "ok  "}${probe.id} (${probe.cell}) -> ${final ? final.summary.warnings : "n/a"}`);
    }
  } finally {
    await client.close();
    rmSync(staged.stageRoot, { recursive: true, force: true });
  }

  writeFileSync(join(OUT, "slice-results.json"), JSON.stringify(results, null, 2));
  const ran = results.filter((r) => r.status === "ran").length;
  const err = results.filter((r) => r.status === "error").length;
  const deferred = results.filter((r) => r.status === "deferred").length;
  console.log(`\nran ${ran} · error ${err} · deferred ${deferred} -> ${join(OUT, "slice-results.json")}`);
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
