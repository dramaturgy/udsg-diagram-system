# UDSG Atomic Layout Recipes (`v1.3.7` — Non-Macro Snippets)

Use these compact, schema-valid `UniversalDiagramSceneGraph` (`version: "1.0.0"`) templates whenever a diagram falls outside the built-in `"flowchart"`, `"structure"`, `"sequence"`, `"ring"`, `"tree"`, `"usecase"`, `"activity"`, `"state"`, `"communication"`, and `"timing"` macros. Every snippet uses **zero manual `(x, y)` math**, **zero title/footer chrome**, and passes `Ajv2020` + referential integrity validation directly in `create_diagram`.

Each recipe is a **self-contained file** under `references/recipes/`, so you can open only the one you need. Pick the row that matches your diagram, then open its file and copy the JSON (the reusable conventions live entirely inside each snippet). New recipes are added as new files here.

| Recipe | Why it exists |
| :--- | :--- |
| [Polar Rings, Radial Mindmaps & Cyclic Pipelines](recipes/polar-rings-radial-mindmaps.md) | A cyclic process is an angular distribution on a radial axis, so port-less connectors can ride the shared circle's tangent. |
| [Flush `track` Swimlanes & 2D Matrices](recipes/flush-track-swimlanes-matrices.md) | A matrix is a two-axis `track` field; the `zone.lane` role groups bands so the inter-card gap is dropped. |
| [`cartesian` Pyramids & Sloped `trapezoid` Tiers](recipes/cartesian-pyramids-trapezoid-tiers.md) | A ratio taper plus one centering axis is what keeps the sloped sides collinear. |
| [Nested `contain` Containers (Composite Architecture Cards)](recipes/nested-contain-containers.md) | A container's size is derived from its contents, and its title is a reserved header band rather than a child. |
| [Declarative Center Alignment (`AlignConstraint`)](recipes/declarative-center-alignment.md) | Alignment is single-axis, so order first (`distribute` / `offset`) then center; `entityIds[0]` anchors. |
| [Hierarchical Org Charts & Decision Trees (`tree` macro)](recipes/hierarchical-org-charts-decision-trees.md) | Recursive parent-over-subtree centering, with multi-child fan-outs sharing one trunk. |
| [Compartment Boxes with Divider `Path`s](recipes/compartment-boxes-divider-paths.md) | One opaque region with divider paths on its own faces — not a stack of sub-regions. |
| [Border-Mounted Ports & Tabs (`mount`)](recipes/border-mounted-ports-tabs.md) | A border-straddling port needs a declared straddle; it reserves its footprint and stays connectable. |
| [Padded `zone.frame` Overlays](recipes/padded-zone-frame-overlays.md) | A frame is derived from its contents, so its padding must clear the frame's own stroke. |
| [UML Combined Fragments (`sequence` macro)](recipes/uml-combined-fragments.md) | A fragment is a time range bound to its messages; a `ref` is a slot, not a range. |
| [UML Structural Classifiers (`structure` macro)](recipes/uml-structural-classifiers.md) | A classifier hierarchy where the relationship kind owns the marker grammar. |
| [UML Use Case Diagrams (`usecase` macro)](recipes/uml-use-case-diagrams.md) | Defined by the system boundary — use cases inside, actors outside. |
| [UML Activity Diagrams & Interaction Overviews (`activity` macro)](recipes/uml-activity-diagrams.md) | Control flow over a graph; unset bar ports spread, locked ports are honored. |
| [UML State Machine Diagrams (`state` macro)](recipes/uml-state-machine-diagrams.md) | Nested composite diagrams, with transitions resolving to the nearest shared parent. |
| [UML Communication Diagrams (`communication` macro)](recipes/uml-communication-diagrams.md) | A graph, not a timeline — order lives in the sequence numbers, one link per pair. |
| [UML Timing Diagrams (`timing` macro)](recipes/uml-timing-diagrams.md) | A state-over-time grid; the flush level bands are the y-axis, not spaced cards. |
| [Interaction Overviews (`activity` macro with multiple `ref` frames)](recipes/interaction-overviews.md) | An activity whose actions are references to other interactions. |
