# UML State Machine Diagrams (`state` macro)

**Why:** A statechart's power is hierarchy: a composite state is a nested diagram in its own right, shown behind a reserved header, and a transition resolves to the nearest shared parent so it can cross between levels without leaving the hierarchy. The same state shape is reused for pseudostates, with the `kind` carrying the difference.

Lead with the `state` macro for UML **statecharts**. `state` nodes render rounded rects with `entry` / `exit` / `do` action lines; `initial` / `final` / `choice` / `history` (`H` / `H*`) are pseudostates; `composite` states nest a `permeable` `topological` child field behind a reserved header band. A self-transition defaults a right-face loop.

```json
{
  "macro": "state",
  "themeId": "blueprint-light",
  "direction": "TB",
  "nodes": [
    { "id": "start", "kind": "initial" },
    { "id": "idle", "kind": "state", "label": "Idle", "entry": "initialize", "exit": "teardown", "do": ["poll", "ping"] },
    { "id": "check", "kind": "choice" },
    { "id": "resume", "kind": "history" },
    {
      "id": "processing",
      "kind": "composite",
      "label": "Processing",
      "entry": "acquire lock",
      "children": [
        { "id": "validate", "kind": "state", "label": "Validate" },
        { "id": "commit", "kind": "state", "label": "Commit", "do": "write" }
      ]
    },
    { "id": "done", "kind": "final" }
  ],
  "transitions": [
    { "from": "start", "to": "idle" },
    { "from": "idle", "to": "check", "label": "ready" },
    { "from": "check", "to": "processing", "label": "[valid]", "fromPort": "bottom" },
    { "from": "check", "to": "resume", "label": "[resume]", "fromPort": "right" },
    { "from": "processing", "to": "done" },
    { "from": "validate", "to": "commit" },
    { "from": "commit", "to": "validate", "label": "retry" },
    { "from": "idle", "to": "idle", "label": "timeout" }
  ]
}
```

> **Notes:** `entry` / `exit` / `do` accept `string | string[]` and are valid on `state` / `composite` only. Cross-hierarchy transitions (root ↔ nested child) resolve their `Path.fieldId` to the lowest common ancestor field. **Deferred:** orthogonal composite-state regions (a nested `track` field) are not supported — a composite hosts a single nested `topological` field. See `references/macros-catalog.md` for the full `state` schema and deterministic IDs.
