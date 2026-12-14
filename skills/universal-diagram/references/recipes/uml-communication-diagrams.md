# UML Communication Diagrams (`communication` macro)

**Why:** A communication diagram is a graph, not a timeline: ordering comes from the numbered sequence labels, not from position, so every message on one unordered pair collapses into a single link's stacked label. The two directions of a request/reply pair therefore render as one link, not two.

Lead with the `communication` macro for UML **communication** diagrams. Participants render as transparent `actor` stick-figures or sharp underlined object rectangles (`‹stereotype›` + icon header rows), and every message on an unordered participant pair stacks into one link's multi-line label. Bidirectional request/reply pairs collapse to a single undirected link with `→` / `←` directional prefixes; a self-message stacks onto one right-face self-link.

```json
{
  "macro": "communication",
  "themeId": "blueprint-light",
  "direction": "LR",
  "participants": [
    { "id": "client", "label": ":Client", "kind": "actor" },
    { "id": "gateway", "label": "gw: ApiGateway", "kind": "object", "stereotype": "boundary", "icon": "globe" },
    { "id": "auth", "label": "auth: AuthService", "kind": "rect", "semanticRole": "entity.accent" }
  ],
  "messages": [
    { "from": "client", "to": "gateway", "label": "login(creds)", "seq": "1" },
    { "from": "gateway", "to": "auth", "label": "verifyToken()", "seq": "2" },
    { "from": "auth", "to": "auth", "label": "decodeJwt()", "seq": "2.1" },
    { "from": "auth", "to": "gateway", "label": "claims", "seq": "3", "kind": "reply" },
    { "from": "gateway", "to": "client", "label": "200 OK", "seq": "4", "kind": "reply" }
  ]
}
```

> **Notes:** `seq` defaults to the message index and `guard` auto-brackets; an all-`async` / `reply` link renders dashed `arrow_open`, while a mixed-direction pair renders one undirected link. See `references/macros-catalog.md` for the full `communication` schema and deterministic IDs.
