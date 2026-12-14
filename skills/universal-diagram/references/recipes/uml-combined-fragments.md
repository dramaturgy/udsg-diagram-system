# UML Combined Fragments (`sequence` macro)

**Why:** A combined fragment is a *time range* bound to the messages it wraps, not a box with coordinates: the frame is laid out around those messages. Because a fragment is a range, it can only span contiguous lifelines, and a message that skips the lifeline in between crosses it — which is why connections are kept between adjacent participants. A `ref` is different: it is a slot on the timeline, not a range, so it never contains messages.

Lead with the `sequence` macro's `fragments[]` for `alt` / `opt` / `loop` / `par` / `critical` / `break` / `ref` frames. Fragments emit a `zone.frame` box with a `cut_corner` pentagon tab (bottom-right cut, no crease), dashed operand dividers with guard labels, and an opaque centered `ref` label — all with deterministic IDs and **zero manual coordinates**. Connect **adjacent** participants only (a message that skips an intermediate lifeline emits `PATH_CROSSING`).

```json
{
  "macro": "sequence",
  "themeId": "blueprint-light",
  "participants": [
    { "id": "client", "label": "SPA Client" },
    { "id": "api", "label": "API Gateway" },
    { "id": "db", "label": "User Store" }
  ],
  "messages": [
    { "id": "m1_post", "from": "client", "to": "api", "label": "POST /oauth/token" },
    { "id": "m2_select", "from": "api", "to": "db", "label": "SELECT user" },
    { "id": "m3_row", "from": "db", "to": "api", "label": "user record", "kind": "return" },
    { "id": "m4_ok", "from": "api", "to": "client", "label": "200 OK", "kind": "return" },
    { "id": "m5_audit", "from": "api", "to": "db", "label": "INSERT audit_log" },
    { "id": "m6_ack", "from": "db", "to": "api", "label": "1 row written", "kind": "return" }
  ],
  "fragments": [
    {
      "id": "alt_auth",
      "kind": "alt",
      "over": ["client", "api", "db"],
      "fromMessageId": "m1_post",
      "toMessageId": "m4_ok",
      "operands": [
        { "condition": "[invalid token]", "fromMessageId": "m1_post", "toMessageId": "m2_select" },
        { "condition": "[valid]", "fromMessageId": "m3_row", "toMessageId": "m4_ok" }
      ]
    },
    {
      "id": "opt_cache",
      "kind": "opt",
      "over": ["api"],
      "fromMessageId": "m4_ok",
      "toMessageId": "m4_ok",
      "condition": "[cache miss]"
    },
    {
      "id": "ref_verify",
      "kind": "ref",
      "over": ["client", "api", "db"],
      "afterMessageId": "m4_ok",
      "ref": "Verify Token"
    }
  ]
}
```

> **`ref` is a black-box placeholder.** Unlike `alt`/`opt`, a `ref` is not a range container: it occupies a timeline slot (placed after `"afterMessageId"`) and **never contains enclosing-interaction messages** — it is an opaque box with a centered interaction name. Messages before/after it stay outside its borders.
>
> **Nesting.** Fragments compose by containment (an `opt` on a sub-range inside an `alt`); a partially overlapping pair is rejected. A single-participant container fragment (`"over": ["api"]`) still gets a bordered frame; a single-ref `interval` with `paddingToken` expands symmetrically around the lifeline, and an `enclose` constraint grows the narrow frame to fit its cut-corner tab.
