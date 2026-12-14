// M24 §4 — repo-only clean-room evaluation suite definition.
//
// NOT shipped. The shipped, external-safe rubric lives at
// `skills/universal-diagram/references/clean-room-eval.md`; this file is the
// runnable, repo-only counterpart used by `run-battery.mjs` / `verify.mjs`.
//
// Probe kinds
// -----------
//  - `manual: true` — a natural-language `ask` handed to a FRESH external caller
//    (tools + docs only). Non-deterministic; the run is recorded by hand in S5.
//  - scripted (no `manual`) — a fixed macro/scene `input` (+ optional `cleanup`
//    patch ops). Deterministic; `run-battery.mjs` drives it and records telemetry.
//
// The suite is coverage-driven on the `Family × Concern` grid from the shipped
// rubric: Tier 1 fills the family spine, Tier 2 the mechanism/trap cells, Tier 3
// the warnings-free quality bar, plus discoverability probes and a fixed anchor.

// ---------------------------------------------------------------------------
// Tier 1 — Family spine (one canonical build per family). Manual clean-room runs.
// ---------------------------------------------------------------------------
export const TIER1_FAMILY_SPINE = [
  { id: "T1-F1-flow", tier: 1, cell: "F1·C4", family: "F1", manual: true, ask: "Draw a layered approval flow with a yes/no decision branch." },
  { id: "T1-F1-swimlane", tier: 1, cell: "F1·C4", family: "F1", manual: true, ask: "Draw our order process as a left-to-right swimlane across two teams." },
  { id: "T1-F2-sequence", tier: 1, cell: "F2·C4", family: "F2", manual: true, ask: "Draw a request/reply sequence between a client and an API with a self-call." },
  { id: "T1-F3-class", tier: 1, cell: "F3·C4", family: "F3", manual: true, ask: "Draw a class hierarchy with compartments, multiplicities and a note." },
  { id: "T1-F3-component", tier: 1, cell: "F3·C4", family: "F3", manual: true, ask: "Draw two components wired by a dependency arrow to a deployment node." },
  { id: "T1-F4-usecase", tier: 1, cell: "F4·C4", family: "F4", manual: true, ask: "Draw a use case diagram with actors outside a system boundary." },
  { id: "T1-F4-activity", tier: 1, cell: "F4·C4", family: "F4", manual: true, ask: "Draw an activity diagram with a decision, a fork/join and a terminal state." },
  { id: "T1-F4-state", tier: 1, cell: "F4·C4", family: "F4", manual: true, ask: "Draw a state machine with a composite state and a self-transition." },
  { id: "T1-F5-communication", tier: 1, cell: "F5·C4", family: "F5", manual: true, ask: "Draw a communication diagram for three objects exchanging numbered messages." },
  { id: "T1-F5-timing", tier: 1, cell: "F5·C4", family: "F5", manual: true, ask: "Draw a timing diagram of two lifelines changing state over time." },
  { id: "T1-F6-tree", tier: 1, cell: "F6·C4", family: "F6", manual: true, ask: "Draw a balanced org chart three levels deep." },
  { id: "T1-F7-ring", tier: 1, cell: "F7·C4", family: "F7", manual: true, ask: "Draw a numbered cyclic pipeline on a shared circle with a satellite callout." },
  { id: "T1-F7-radar", tier: 1, cell: "F7·C4", family: "F7", manual: true, ask: "Draw a four-axis radar chart with a data polygon and axis labels." },
  { id: "T1-F8-venn", tier: 1, cell: "F8·C4", family: "F8", manual: true, ask: "Draw a two-set Venn diagram with a labelled intersection." },
  { id: "T1-F8-sankey", tier: 1, cell: "F8·C4", family: "F8", manual: true, ask: "Draw a three-stage Sankey flow with two inputs and one output." },
  { id: "T1-F8-matrix", tier: 1, cell: "F8·C4", family: "F8", manual: true, ask: "Draw a 3x3 matrix with rotated row headers." },
  { id: "T1-F8-pyramid", tier: 1, cell: "F8·C4", family: "F8", manual: true, ask: "Draw a four-tier pyramid with labels inside each tier." },
  { id: "T1-F9-atomic", tier: 1, cell: "F9·C4", family: "F9", manual: true, ask: "Compose a custom diagram from raw primitives: a container holding three labelled cards with connectors." },
];

// ---------------------------------------------------------------------------
// Tier 2 — Mechanism & trap matrix. A mix of scripted (deterministic) probes and
// manual asks for interactions that need a live caller.
// ---------------------------------------------------------------------------
export const TIER2_MECHANISM = [
  {
    id: "T2-distribute-topological",
    tier: 2,
    cell: "F1·C1",
    manual: true,
    ask: "Space these three flow steps evenly with a distribute constraint (layered flow).",
    expect: "Spacing has no effect in the layered field (silent no-op); a track field honors it.",
  },
  {
    id: "T2-align-polar",
    tier: 2,
    cell: "F7·C1",
    manual: true,
    ask: "Center-align two cards on a ring.",
    expect: "Alignment has no effect in the radial field (silent no-op).",
  },
  {
    id: "T2-track-outside",
    tier: 2,
    cell: "F1·C1",
    manual: true,
    ask: "Pin a card to a track band in a plain cartesian scene.",
    expect: "No effect outside the fields that define bands.",
  },
  {
    id: "T2-offset-order",
    tier: 2,
    cell: "F1·C2",
    manual: true,
    ask: "Place card B a fixed offset below card A, then center B on A.",
    expect: "The offset resolves against a transient reference position; the observed delta can drift.",
  },
  {
    id: "T2-align-same-field",
    tier: 2,
    cell: "F4·C1",
    manual: true,
    ask: "Align a top-level state with a state nested inside a composite.",
    expect: "Rejected with a same-field integrity error (atomic; nothing written).",
  },
  {
    id: "T2-port-width",
    tier: 2,
    cell: "F3·C4",
    manual: true,
    ask: "Give a component a wide named port that faces a peer across a fixed lane.",
    expect: "No macro-level port width; the width needs a follow-up edit to the port region.",
  },
  {
    id: "T2-multiturn-refine",
    tier: 2,
    cell: "F1·C6",
    manual: true,
    ask: "Build the flow, then relabel a node and add a highlight in follow-up turns.",
    expect: "Edits are applied as sidecar patches, not full regenerations.",
  },
  {
    id: "T2-theme-swap",
    tier: 2,
    cell: "F1·C5",
    manual: true,
    ask: "Render the flow, then switch it to a dark theme.",
    expect: "A theme swap re-renders without geometry churn.",
  },
  // Scripted determinism probes (fixed macro inputs).
  {
    id: "T2-scripted-swimlane",
    tier: 2,
    cell: "F1·C4",
    input: {
      macro: "flowchart",
      themeId: "blueprint-light",
      direction: "LR",
      lanes: [
        { id: "customer", label: "Customer" },
        { id: "fulfilment", label: "Fulfilment" },
      ],
      nodes: [
        { id: "order", label: "Place Order", laneId: "customer", semanticRole: "entity.accent", column: 0 },
        { id: "validate", label: "Validate Stock", laneId: "fulfilment", column: 1 },
        { id: "ship", label: "Ship Order", laneId: "fulfilment", column: 2 },
        { id: "notify", label: "Notify Customer", laneId: "customer", column: 3 },
      ],
      edges: [
        { from: "order", to: "validate", label: "submit" },
        { from: "validate", to: "ship" },
        { from: "ship", to: "notify", label: "tracking" },
      ],
    },
    cleanup: [
      { op: "add", path: "/entities/regions/reg_ship/tokenOverrides", value: { fill: "{primitives.color.rose.50}" } },
    ],
    expect: "warnings: [] before and after a geometry-neutral patch; deterministic bend counts.",
  },
  {
    id: "T2-scripted-structure-ports",
    tier: 2,
    cell: "F3·C4",
    input: {
      macro: "structure",
      themeId: "blueprint-light",
      // S6 fix: `structure` requires a per-node `kind` (the top-level `kind` form is
      // rejected). Each node now carries `kind: "component"`.
      nodes: [
        { id: "api", kind: "component", label: "API", ports: [{ id: "left", label: "in", position: "left" }] },
        { id: "web", kind: "component", label: "Web", ports: [{ id: "right", label: "out", position: "right" }] },
      ],
      relationships: [{ from: "api", to: "web", kind: "dependency" }],
    },
    expect: "Compiles/solves cleanly; the port-width idiom is a follow-up patch, not a macro option.",
  },
];

// ---------------------------------------------------------------------------
// Tier 3 — Quality bar (defects that raise no warning). Manual clean-room runs.
// ---------------------------------------------------------------------------
export const TIER3_QUALITY = [
  { id: "T3-collinear", tier: 3, cell: "F1·C8", manual: true, ask: "Draw three parallel connectors between two columns of boxes, cleanly.", expect: "No collinear pass-throughs between the parallel routes." },
  { id: "T3-ranking", tier: 3, cell: "F1·C8", manual: true, ask: "Draw an order-fulfilment flow with two rework loops, left to right.", expect: "The entry step is not ranked into the middle." },
  { id: "T3-arrow-vertex", tier: 3, cell: "F1·C8", manual: true, ask: "Connect a box to a diamond decision and back.", expect: "The arrow meets the diamond at a vertex, not off-center." },
  { id: "T3-label-density", tier: 3, cell: "F1·C7", manual: true, ask: "Draw a dense grid of twelve small labelled cards.", expect: "No label clipping or collision." },
];

// ---------------------------------------------------------------------------
// Discoverability probes — vague real-user asks (no macro/constraint named).
// ---------------------------------------------------------------------------
export const DISCOVERABILITY = [
  { id: "D-deployment", tier: "D", cell: "F3·C9", manual: true, ask: "Map our deployment." },
  { id: "D-request-flow", tier: "D", cell: "F2·C9", manual: true, ask: "Show the request flow." },
  { id: "D-org", tier: "D", cell: "F6·C9", manual: true, ask: "Chart our org." },
];

// ---------------------------------------------------------------------------
// Regression anchor — the fixed seed-trap prompts kept stable across releases.
// Repo-only ids; the mapping to `F·C` cells is in `P1-P7-regression-map.md`.
// ---------------------------------------------------------------------------
export const REGRESSION_ANCHOR = [
  { id: "A-P1", tier: "anchor", cell: "F1·C1/C2", manual: true, ask: "Layered flow N1 -> {N2, N3}; align N2 to N1 on the x-center." },
  { id: "A-P2", tier: "anchor", cell: "F1·C2", manual: true, ask: "Package diagram: center pkg_ui under pkg_core; the whole subtree must translate rigidly and the port stay pinned." },
  { id: "A-P3", tier: "anchor", cell: "F3·C4", manual: true, ask: "Two components with opposing wide named ports joined by a dependency." },
  { id: "A-P4", tier: "anchor", cell: "F1·C3", manual: true, ask: "Decision diamond with a branch locked to the right port." },
  { id: "A-P5", tier: "anchor", cell: "F4·C1", manual: true, ask: "Align a top-level state with a state nested in a composite (expect rejection)." },
  { id: "A-P6", tier: "anchor", cell: "F1·C3", manual: true, ask: "Two same-rank siblings; align one onto the other (expect the snap and its overlap)." },
  { id: "A-P7", tier: "anchor", cell: "F1·C8", manual: true, ask: "Dense order-fulfilment flow, 13 nodes, two rework loops, keep it clean." },
];

export const PROBES = [
  ...TIER1_FAMILY_SPINE,
  ...TIER2_MECHANISM,
  ...TIER3_QUALITY,
  ...DISCOVERABILITY,
  ...REGRESSION_ANCHOR,
];

/**
 * The prioritized slice S5 runs first.
 * S6 widening: include the full Tier 2 mechanism/trap matrix (the authored manual
 * mechanism probes are the highest-value trap evidence), not just `T2-scripted*`.
 */
export function prioritizedSlice() {
  return PROBES.filter(
    (p) =>
      p.tier === 1 ||
      p.tier === 2 ||
      p.tier === "anchor" ||
      p.tier === 3
  );
}
