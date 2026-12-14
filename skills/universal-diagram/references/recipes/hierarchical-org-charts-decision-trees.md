# Hierarchical Org Charts & Decision Trees (`tree` macro)

**Why:** A hierarchy is a recursive centering problem: each parent is centered over its own subtree (which is what keeps the connector to a middle child straight), and sibling subtrees pack tightly against each other. A multi-child fan-out is drawn as one shared trunk with a single crossbar rather than one stem per edge, which is why a balanced tree stays readable as it widens.

The `tree` macro composes a **balanced hierarchy** in one call: each parent is centered by a bottom-up `HierarchyConstraint` (over the **middle child** for an odd fan-out, so its center connector is a straight run; over the children block midpoint for an even fan-out) while sibling subtrees pack with `gapToken` spacing, optional `tiers[]` become `zone.lane` depth bands with margin badges, and every multi-child fan-out automatically routes as a **unified shared trunk** (one stem + one crossbar) instead of split per-edge stems. Per-branch styling (`branchSemanticRole` / `branchTokenOverrides`) is inherited by every descendant, and `orientation: "LR"` flips the whole layout left-to-right.

```json
{
  "macro": "tree",
  "themeId": "blueprint-light",
  "orientation": "TB",
  "tiers": [
    { "id": "lead", "label": "Leadership", "size": "auto" },
    { "id": "managers", "label": "Managers" },
    { "id": "ic", "label": "Individual Contributors" }
  ],
  "root": {
    "id": "cto",
    "label": "CTO",
    "semanticRole": "entity.accent",
    "branchSemanticRole": "entity.primary",
    "branchTokenOverrides": { "stroke": "{primitives.color.blue.500}" },
    "children": [
      {
        "id": "eng_mgr",
        "label": "Engineering Manager",
        "children": [
          { "id": "be_dev", "label": "Backend Engineer" },
          { "id": "fe_dev", "label": "Frontend Engineer" }
        ]
      },
      {
        "id": "ops_mgr",
        "label": "Operations Manager",
        "children": [
          { "id": "sre", "label": "Site Reliability Engineer" },
          { "id": "sec", "label": "Security Engineer" }
        ]
      }
    ]
  }
}
```

> **Notes:** Omit `tiers` to place depths by the per-edge depth `DistributeConstraint` alone (no lane bands/badges). `branchTokenOverrides` on a node restyle that node's **outgoing connectors and all descendant regions** (own `tokenOverrides` apply to the node's own region only). A node may set `tier` (0-based band index `>=` its tree depth) for **skip-level reports** — e.g. a lead reporting directly to the root while sitting on a deeper band. See `references/macros-catalog.md` for the full `tree` schema and generated IDs.
