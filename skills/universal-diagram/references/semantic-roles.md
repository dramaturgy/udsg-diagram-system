# UDSG Design Tokens, Semantic Roles & Icon Registry (`v1.3.3`)

Every entity in a UDSG diagram binds to a `semanticRole` resolved by `DesignTokenResolver` (`@udsg/tokens`). Never hardcode raw hex colors or pixel sizes unless the user explicitly asks to restyle a specific item via `tokenOverrides`.

---

## 1. Built-In Theme Catalog

| `themeId` | Canvas & Palette | Typography |
| :--- | :--- | :--- |
| `blueprint-light` *(default)* | Crisp `#F8FAFC` slate canvas, white cards, blue/emerald/amber/rose status accents | `Inter` + `JetBrains Mono` |
| `blueprint-dark` | Deep `#0F172A` slate canvas, `#1E293B` cards, luminous strokes & high-contrast `#F8FAFC` text | `Inter` + `JetBrains Mono` |
| `monochrome-print` | Pure white/black ink-saving grayscale with distinct stroke weights & dash patterns | `Geist` + `Geist Mono` |
| `sketch-whiteboard` | Warm `#FAF7F0` paper canvas, organic stroke weights, indigo/teal/amber/rose markers | `Geist` + `Geist Mono` |

---

## 2. Canonical `semanticRole` Dictionary

Sub-roles inherit unset properties from their namespace root (`entity.*` $\rightarrow$ `entity.primary`, `zone.*` $\rightarrow$ `zone.boundary`, `connector.*` $\rightarrow$ `connector.sync`).

### Canvas & Zones
- `canvas.root` — Root `Field` background fill and outer canvas padding (`padding: {primitives.space.xl}`).
- `zone.boundary` — VPC/subnet groups and composite state containers (muted fill, dashed border, rounded `radius.lg`, generous `space.lg` padding).
- `zone.lane` — Zero-gap flush swimlane & matrix bands inheriting from `zone.boundary` with sharp corners (`cornerRadius: {primitives.radius.none}`), solid stroke (`strokeDash: []`), and hairline border (`strokeWidth: {primitives.border.width.hairline}`).
- `zone.frame` — UML fragment/frame overlays and annotation frames (transparent fill, neutral hairline solid border, sharp corners, `space.sm` padding). A **grouping** zone: labels anchored inside a `zone.*` region are exempt from `LABEL_OVERLAP` and a zone-over-non-zone overlap is exempt from `REGION_OVERLAP`.
- `zone.overlap.venn_a` — Primary translucent set region (`fillOpacity: 0.12`).
- `zone.overlap.venn_b` — Secondary translucent set region (`fillOpacity: 0.12`).
- `zone.overlap.intersection` — Highlighted `BooleanGeometry` overlap surface (`fillOpacity: 0.25`, bold label weight).

### Entities (Nodes, Participants, States, Stores)
- `entity.primary` — **Neutral surface card:** a clean white/slate surface with a neutral border and standard text. Use for ordinary services, process steps, participant headers, and active states. Prefer this as the default node role.
- `entity.secondary` — Supporting component, passive store, queue, or outer UML activation bar (muted surface).
- `entity.accent` — **Theme highlight color:** applies the active theme's accent fill, border, and text to make a node focal. Use for entry points, decision diamonds, highlighted steps, and nested self-call activation bars.
- `entity.status.success` — Healthy/approved/completed state (emerald palette).
- `entity.status.warning` — Degraded/retry/pending/queue alert state (amber palette).
- `entity.status.danger` — Error/rejected/critical/circuit-open state (rose palette).

> **Choosing between `entity.primary` and `entity.accent`:** `entity.primary` is deliberately neutral (no color emphasis), while `entity.accent` pulls the theme's highlight color. Reach for `entity.accent` only to draw the eye to one or two focal nodes; keep the rest `entity.primary` so the highlight stays meaningful across all 4 themes.

### Connectors (`Path`s)
- `connector.sync` — Synchronous request, primary control flow, or solid state transition.
- `connector.async` — Asynchronous event, webhook, pub/sub stream, or UML return message (dashed stroke).
- `connector.lifeline` — Thin dashed vertical UML sequence lifeline (`markerSize: 0`).

### Glyphs (Labels & Icons)
- `glyph.label.node` — Primary sans-serif text label inside a `Region` or zone header. Set `content.decoration: "underline"` on the text payload to underline an *object* name (rendered as explicit per-line `<line>` strokes).
- `glyph.label.edge` — Compact monospace pill label anchored along a `Path`.
- `glyph.icon.default` — Stroke-rendered 24×24 vector icon (`size: 20`).

---

## 3. Token Reference Paths (for Constraints & `tokenOverrides`)

### Spacing Tokens (`paddingToken` / `gapToken`)
Constraints accept either shorthand (`"space.md"`) or braced (`"{primitives.space.md}"`) forms:
- `space.none` (`0`), `space.xs` (`4`), `space.sm` (`8`), `space.md` (`16`), `space.lg` (`24`), `space.xl` (`32`), `space.xxl` (`48`)

### Primitive Token Paths (for `tokenOverrides`)
- **Colors:**
  - `{primitives.color.neutral.0}` | `.50` | `.100` | `.200` | `.400` | `.700` | `.900`
  - `{primitives.color.blue.50}` | `.200` | `.500` | `.700`
  - `{primitives.color.emerald.50}` | `.500` | `.700`
  - `{primitives.color.amber.50}` | `.500` | `.700`
  - `{primitives.color.rose.50}` | `.500` | `.700`
  - `{primitives.color.violet.50}` | `.500`
- **Radii:** `{primitives.radius.none}` | `.sm` | `.md` | `.lg` | `.full`
- **Borders:** `{primitives.border.width.none}` | `.hairline` | `.thin` | `.medium` | `.thick`
- **Opacity:** `{primitives.opacity.transparent}` | `.tint` | `.muted` | `.solid`
- **Typography:** `{primitives.font.size.xs}` | `.sm` | `.md` | `.lg` | `.xl`; `{primitives.font.weight.regular}` | `.medium` | `.semibold` | `.bold`

Example `tokenOverrides` on an entity:
```json
{
  "fill": "{primitives.color.rose.50}",
  "stroke": "{primitives.color.rose.500}",
  "strokeWidth": "{primitives.border.width.medium}",
  "textColor": "{primitives.color.rose.700}"
}
```

---

## 4. Built-In Vector Icon Registry (`icon` / `iconKey`)

`@udsg/renderer` ships 33 stroke-based vector icons plus common domain aliases:

- **Canonical `iconKey`s:**
  `activity`, `alert`, `bell`, `box`, `check`, `clock`, `cloud`, `code`, `cpu`, `cross`, `database`, `dot`, `file`, `folder`, `globe`, `hard-drive`, `info`, `key`, `layers`, `lock`, `mail`, `monitor`, `person`, `search`, `server`, `settings`, `shield`, `smartphone`, `terminal`, `user`, `users`, `wifi`, `zap`
- **Supported Aliases:**
  `api` $\rightarrow$ `server`, `service` $\rightarrow$ `server`, `db` $\rightarrow$ `database`, `postgres` $\rightarrow$ `database`, `storage` $\rightarrow$ `hard-drive`, `disk` $\rightarrow$ `hard-drive`, `gateway` $\rightarrow$ `globe`, `web` $\rightarrow$ `globe`, `browser` $\rightarrow$ `globe`, `auth` $\rightarrow$ `shield`, `security` $\rightarrow$ `shield`, `cache` $\rightarrow$ `zap`, `redis` $\rightarrow$ `zap`, `queue` $\rightarrow$ `layers`, `client` $\rightarrow$ `monitor`, `mobile` $\rightarrow$ `smartphone`, `actor` $\rightarrow$ `person`, `warning` $\rightarrow$ `alert`, `error` $\rightarrow$ `alert`
