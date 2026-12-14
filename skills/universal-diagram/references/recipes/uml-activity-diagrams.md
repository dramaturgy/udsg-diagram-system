# UML Activity Diagrams & Interaction Overviews (`activity` macro)

**Why:** An activity is control flow over a graph, so it is described with flow nodes — a decision fans out, a merge rejoins, and a fork/join stays balanced. When a bar's ports are left unset the router is free to spread its fan-out across the bar, so the bar reads as one departure point rather than a bundle collapsed onto a single spot; locking a port is a request that is *honored* rather than weighed against the router's own preference for fewer bends.

Lead with the `activity` macro for UML **activity** diagrams. It emits rounded `action`s, `decision` / `merge` diamonds, thin `fork` / `join` bars, an ink `initial` circle, a bullseye `final` and a crossed `finalFlow`, and opaque `ref` frames — a `ref` frame is the **Interaction Overview** node. Omit `start.port` / `end.port` on bar connectors so Pass 4 spreads them across the bar.

```json
{
  "macro": "activity",
  "themeId": "blueprint-light",
  "direction": "TB",
  "nodes": [
    { "id": "start", "kind": "initial" },
    { "id": "receive", "kind": "action", "label": "Receive Order" },
    { "id": "check", "kind": "decision", "label": "In Stock?" },
    { "id": "ship", "kind": "action", "label": "Ship Order" },
    { "id": "fork1", "kind": "fork" },
    { "id": "invoice", "kind": "action", "label": "Send Invoice" },
    { "id": "notify", "kind": "action", "label": "Notify Customer" },
    { "id": "join1", "kind": "join" },
    { "id": "confirm", "kind": "ref", "ref": "Confirm Payment" },
    { "id": "done", "kind": "final" },
    { "id": "aborted", "kind": "finalFlow" }
  ],
  "flows": [
    { "from": "start", "to": "receive" },
    { "from": "receive", "to": "check" },
    { "from": "check", "to": "ship", "label": "[yes]", "fromPort": "bottom" },
    { "from": "ship", "to": "fork1" },
    { "from": "fork1", "to": "invoice" },
    { "from": "fork1", "to": "notify" },
    { "from": "invoice", "to": "join1" },
    { "from": "notify", "to": "join1" },
    { "from": "join1", "to": "confirm" },
    { "from": "confirm", "to": "done" }
  ]
}
```

> **Notes:** `label` is optional for pseudostates, bars, and unlabeled diamonds. A bar requires `>= 1` incoming **and** outgoing flow. Add `partitions[]` (with a `partitionId` on every node) to switch to `track` swimlanes. See `references/macros-catalog.md` for the full `activity` schema, all 9 kinds, and deterministic IDs.
