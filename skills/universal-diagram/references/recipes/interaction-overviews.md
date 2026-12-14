# Interaction Overviews (`activity` macro with multiple `ref` frames)

**Why:** An interaction overview is an activity whose actions are references to other interactions. Reusing the activity graph is deliberate: the framework is control flow, so the same decision/merge/fork/join vocabulary applies, and the `ref` frames only mark which steps are detailed elsewhere.

An **Interaction Overview** is an `activity` graph whose action nodes are `ref` frames. Orchestrate the referenced interactions with `initial` / `final` pseudostates, `decision` / `merge` diamonds, and `fork` / `join` bars — label the `decision` outflows with branch guards. This reuses the `activity` macro (there is no separate macro).

```json
{
  "macro": "activity",
  "themeId": "blueprint-light",
  "direction": "TB",
  "nodes": [
    { "id": "start", "kind": "initial" },
    { "id": "route", "kind": "decision", "label": "Auth Method?" },
    { "id": "ref_password", "kind": "ref", "ref": "Password Login" },
    { "id": "ref_sso", "kind": "ref", "ref": "SSO Handshake" },
    { "id": "merge_auth", "kind": "merge" },
    { "id": "ref_mfa", "kind": "ref", "ref": "Verify MFA" },
    { "id": "done", "kind": "final" }
  ],
  "flows": [
    { "from": "start", "to": "route" },
    { "from": "route", "to": "ref_password", "label": "[local]", "fromPort": "bottom" },
    { "from": "route", "to": "ref_sso", "label": "[federated]", "fromPort": "right" },
    { "from": "ref_password", "to": "merge_auth" },
    { "from": "ref_sso", "to": "merge_auth" },
    { "from": "merge_auth", "to": "ref_mfa" },
    { "from": "ref_mfa", "to": "done" }
  ]
}
```

> **Notes:** each `{ "kind": "ref", "ref": "<Interaction Name>" }` node is an opaque Interaction Overview reference (its `ref` string is the body label). Use `fromPort` to steer `decision` branches and let `merge` recombine them. See `references/macros-catalog.md` §7 for the full `activity` schema and the Interaction Overview callout.
