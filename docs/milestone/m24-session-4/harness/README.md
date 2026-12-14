# Clean-Room Harness (repo-only)

Repo-only tooling for the M24 clean-room evaluation. **Not shipped** — the
external-safe rubric lives at
`skills/universal-diagram/references/clean-room-eval.md`; this folder is the
runnable, repo-only counterpart (design here in S4, captures in S5).

## Files

| File | Role |
| :--- | :--- |
| `probes.mjs` | The tiered suite definition (Tier 1 family spine · Tier 2 mechanism/trap · Tier 3 quality bar · discoverability · the fixed regression anchor), keyed to `F·C` cells. Manual probes carry an `ask`; scripted probes carry a fixed `input` (+ optional `cleanup` patch). |
| `stage.mjs` | Extracts the **built** plugin bundle (`package.json`, `dist/`, `fonts/`, `skills/`) into an isolated `<tmp>/node_modules/opencode-plugin-udsg` layout (+ the `@resvg` native binding). Zero repo access at run time. |
| `run-battery.mjs` | Drives the scripted probes through the staged MCP server from an external workdir and records telemetry + artifacts. `--check` stages + spawns + lists tools only. |
| `verify.mjs` | Independently re-solves every captured `.udsg.json` against the built packages and asserts `warnings: []` + `.svg` byte-parity. |

## Usage

```bash
npm run build                                     # ensure the bundle is current
node harness/run-battery.mjs --check              # validate staging + tool surface (no probes)
node harness/run-battery.mjs --list               # list the prioritized slice
node harness/run-battery.mjs --out <dir>          # run the scripted probes, capture artifacts
node harness/verify.mjs --dir <dir>               # re-verify the captures in-repo
```

The **manual** clean-room probes (Tier 1 spine, discoverability, and the regression
anchor) are handed to a fresh external caller — tools + docs only — and recorded by
hand; the driver only lists them. The **scripted** probes are deterministic and give
objective mechanism evidence.

## Isolation contract

- The staged server runs from an external workdir with no `@udsg/*` or repo paths in
  its ancestry; only the bundled `dist/` + copied `fonts/`/`skills/` are present.
- Geometry is judged from `layout` telemetry + `warnings[]`, never by reading a `.svg`.

## Non-gating

This harness is **observational only**. It is never wired into `npm test`; the gating
suites (`npm test`, `test:schema`, `test:golden`) stay deterministic.
