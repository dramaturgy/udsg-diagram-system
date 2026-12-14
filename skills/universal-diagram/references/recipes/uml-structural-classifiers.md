# UML Structural Classifiers (`structure` macro)

**Why:** A classifier is a hierarchy of boxes: compartments are flush bands inside one border, nested nodes are held by their parent, and ports are mounted on the border. The relationship kind owns the visual grammar (a hollow triangle for inheritance, a filled diamond for composition), so the diagram is described by its semantics rather than by drawing each marker by hand.

Lead with the `structure` macro for UML **structure** diagrams — the *class / interface / enum / object / package / component / deployment / profile / composite-structure* superfamily (`class` is the default `kind` and the routing alias for "class diagram"). Leaf classifiers become sharp compartmented boxes; `parent` nests node children inside a `package` / `component` / composite `class` / `node`; `ports[]` mount connectable sub-regions on a host border; `notes[]` attach folded-corner callouts. The ten relationship presets cover all UML structural links (`inheritance` → end `triangle_hollow`, `composition` → start `diamond`, `aggregation` → start `diamond_hollow`, `realization` / `dependency` / `deploy` → dashed), with optional multiplicities anchored at `t = 0.15` / `0.85`.

```json
{
  "macro": "structure",
  "themeId": "blueprint-light",
  "direction": "TB",
  "nodes": [
    {
      "id": "oauth_client",
      "kind": "class",
      "label": "OAuthClient",
      "parent": "auth",
      "compartments": [
        { "items": ["- clientId: string", "- redirectUri: URI"] },
        { "items": ["+ authorize(scopes): Redirect", "+ refresh(): Token"] }
      ]
    },
    {
      "id": "token_store",
      "kind": "class",
      "label": "TokenStore",
      "parent": "auth",
      "compartments": [
        { "items": ["- cache: Map<String, Token>"] },
        { "items": ["+ get(key): Token", "+ put(key, token): void"] }
      ]
    },
    {
      "id": "authenticator",
      "kind": "interface",
      "label": "Authenticator",
      "compartments": [
        { "items": ["+ authenticate(credentials): Token"] }
      ]
    },
    { "id": "auth", "kind": "package", "label": "auth" }
  ],
  "relationships": [
    {
      "id": "rel_implements",
      "from": "oauth_client",
      "to": "authenticator",
      "kind": "inheritance",
      "label": "implements",
      "fromPort": "right"
    },
    {
      "id": "rel_owns",
      "from": "oauth_client",
      "to": "token_store",
      "kind": "composition",
      "fromMultiplicity": "1",
      "toMultiplicity": "0..*"
    }
  ],
  "notes": [
    {
      "id": "note_pkce",
      "text": "PKCE required for public clients",
      "attachTo": "oauth_client",
      "side": "left"
    }
  ]
}
```

> **Notes:** `compartments[]` entries are flush `stack_v` bands under a transparent `reg_node_<id>` frame that paints the crisp outer border on top; omit `compartments` for a single name compartment. `stereotype` overrides the auto `‹kind›` line (`""` suppresses it), and an `icon` + stereotype compose an icon+name header row. A node may not declare both `compartments` and `parent` children. Use `fromPort` / `toPort` to steer relationship faces (e.g. exit a right face when the target ranks laterally). See `references/macros-catalog.md` for the full `structure` schema, all 11 kinds, all 10 relationship presets, `ports[]`, `tabs`, `notes[]`, and deterministic IDs.
