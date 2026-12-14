# UML Timing Diagrams (`timing` macro)

**Why:** A timing diagram is a state-over-time grid: a horizontal track lays out the ticks, and a stack of flush level bands gives each state a lane; a state is then a pulse bar spanning its tick interval at its level. The bands are flush because they *are* the y-axis — one grouped surface rather than cards that need space between them.

Lead with the `timing` macro for UML **timing** diagrams. Each lifeline's `levels` stack as flush `zone.lane` bands; `states` render as rounded pulse bars spanning their `timeSteps[]` interval at the chosen level, vertical transitions join consecutive states, dotted tick gridlines span the lanes, and inter-lifeline `messages[]` arrow between the active pulses.

```json
{
  "macro": "timing",
  "themeId": "blueprint-light",
  "timeSteps": [
    { "id": "t0", "label": "0ms" },
    { "id": "t1", "label": "10ms" },
    { "id": "t2", "label": "25ms" },
    { "id": "t3", "label": "40ms" },
    { "id": "t4", "label": "60ms" },
    { "id": "t5", "label": "80ms" }
  ],
  "lifelines": [
    {
      "id": "client",
      "label": "HTTP Client",
      "levels": ["Connected", "Idle"],
      "states": [
        { "from": "t0", "to": "t1", "level": "Idle", "label": "Standby" },
        { "from": "t1", "to": "t3", "level": "Connected", "label": "Active", "semanticRole": "entity.status.success" },
        { "from": "t3", "to": "t5", "level": "Idle", "label": "Closed" }
      ]
    },
    {
      "id": "gateway",
      "label": "API Gateway",
      "levels": ["Processing", "Ready"],
      "states": [
        { "from": "t0", "to": "t1", "level": "Ready", "label": "Listen" },
        { "from": "t1", "to": "t3", "level": "Processing", "label": "Verify Token", "semanticRole": "entity.accent" },
        { "from": "t3", "to": "t5", "level": "Ready", "label": "Idle" }
      ]
    }
  ],
  "messages": [
    { "id": "req", "fromLifeline": "client", "toLifeline": "gateway", "atTime": "t1", "label": "CONNECT" }
  ]
}
```

> **Notes:** `from` must precede `to`, `level` must exist on the owning lifeline, and states must be ordered and non-overlapping. A vertical transition is emitted only between consecutive states where `prev.to === next.from && prev.level !== next.level` (same-level adjacency emits no zero-length path). Waveform fidelity is **bar-based** (rounded level bars + vertical transitions). See `references/macros-catalog.md` for the full `timing` schema and deterministic IDs.
