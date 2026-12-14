# UML Use Case Diagrams (`usecase` macro)

**Why:** A use case diagram is defined by its system boundary: use cases live inside it and actors sit outside it, which is what ranks an actor to a side of the boundary. An empty boundary is rejected because a frame with nothing inside it is not a diagram.

Lead with the `usecase` macro for UML **use case** diagrams. Actors render as transparent icon stacks (a `person` icon over a name), use cases as labelled `shape: "ellipse"` regions inside a dashed `zone.boundary` system frame, and relationships as orthogonal paths. Default direction is `"LR"` (actor-left / system-center / actor-right). A `side: "right"` actor is ranked to the right via an `usecase -> actor` edge.

```json
{
  "macro": "usecase",
  "themeId": "blueprint-light",
  "system": { "id": "shop", "label": "Online Shopping System" },
  "direction": "LR",
  "actors": [
    { "id": "customer", "label": "Customer", "icon": "person" },
    { "id": "payment_gateway", "label": "Payment Gateway", "side": "right", "icon": "globe" }
  ],
  "usecases": [
    { "id": "browse", "label": "Browse Catalog" },
    { "id": "checkout", "label": "Checkout" },
    { "id": "pay", "label": "Pay" },
    { "id": "express_checkout", "label": "Express Checkout" }
  ],
  "relationships": [
    { "from": "customer", "to": "browse", "kind": "association" },
    { "from": "customer", "to": "checkout", "kind": "association" },
    { "from": "customer", "to": "express_checkout", "kind": "association" },
    { "from": "checkout", "to": "pay", "kind": "include" },
    { "from": "pay", "to": "payment_gateway", "kind": "association" },
    { "from": "checkout", "to": "browse", "kind": "extend" },
    { "from": "express_checkout", "to": "checkout", "kind": "generalization", "toPort": "top" }
  ]
}
```

> **Notes:** `include` / `extend` are dashed `arrow_open` with default `‹include›` / `‹extend›` labels; `generalization` is a solid `triangle_hollow`. A system boundary with no use cases is rejected — omit `system` to place use cases at the root field. See `references/macros-catalog.md` for the full `usecase` schema and deterministic IDs.
