import { roundCoord } from "@udsg/solver";

function fmt(value: number): string {
  return String(roundCoord(value));
}

function escapeAttr(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/**
 * Curated 24x24 stroke-based vector icon paths (Lucide-compatible geometry).
 */
const ICON_BODY_MAP: Record<string, string> = {
  server:
    '<rect x="2" y="3" width="20" height="7" rx="2" ry="2"/><rect x="2" y="14" width="20" height="7" rx="2" ry="2"/><circle cx="6" cy="6.5" r="1"/><circle cx="6" cy="17.5" r="1"/>',
  database:
    '<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5v14c0 1.66 4.03 3 9 3s9-1.34 9-3V5"/><path d="M3 12c0 1.66 4.03 3 9 3s9-1.34 9-3"/>',
  user:
    '<circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 3.58-7 8-7s8 3 8 7"/>',
  users:
    '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.3 2.9-6 6.5-6s6.5 2.7 6.5 6"/><circle cx="17" cy="8.5" r="2.5"/><path d="M16.5 14.2c2.8.4 5 2.6 5 5.8"/>',
  cpu:
    '<rect x="5" y="5" width="14" height="14" rx="2" ry="2"/><rect x="9" y="9" width="6" height="6"/><line x1="9" y1="2" x2="9" y2="5"/><line x1="15" y1="2" x2="15" y2="5"/><line x1="9" y1="19" x2="9" y2="22"/><line x1="15" y1="19" x2="15" y2="22"/><line x1="2" y1="9" x2="5" y2="9"/><line x1="2" y1="15" x2="5" y2="15"/><line x1="19" y1="9" x2="22" y2="9"/><line x1="19" y1="15" x2="22" y2="15"/>',
  globe:
    '<circle cx="12" cy="12" r="9.5"/><line x1="2.5" y1="12" x2="21.5" y2="12"/><path d="M12 2.5c2.6 2.6 4 5.9 4 9.5s-1.4 6.9-4 9.5c-2.6-2.6-4-5.9-4-9.5s1.4-6.9 4-9.5z"/>',
  cloud:
    '<path d="M17.5 19H7a4.5 4.5 0 0 1-.4-8.98A6 6 0 0 1 18.3 8.5a4 4 0 0 1-.8 10.5z"/>',
  lock:
    '<rect x="4" y="11" width="16" height="10" rx="2" ry="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  shield:
    '<path d="M12 2.5l7.5 3.2v5.3c0 5-3.2 9.3-7.5 10.5-4.3-1.2-7.5-5.5-7.5-10.5V5.7L12 2.5z"/>',
  key:
    '<circle cx="7.5" cy="15.5" r="4.5"/><path d="M10.7 12.3L21 2"/><path d="M17 6l3 3"/><path d="M14 9l2.5 2.5"/>',
  code:
    '<polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/>',
  box:
    '<path d="M21 8l-9-5-9 5v8l9 5 9-5V8z"/><polyline points="3.3 7.8 12 12.5 20.7 7.8"/><line x1="12" y1="21" x2="12" y2="12.5"/>',
  layers:
    '<polygon points="12 3 2 8 12 13 22 8 12 3"/><polyline points="2 13 12 18 22 13"/><polyline points="2 17.5 12 22.5 22 17.5"/>',
  zap:
    '<polygon points="13 2 4 14 11.5 14 10.5 22 20 10 12.5 10 13 2"/>',
  mail:
    '<rect x="2.5" y="4.5" width="19" height="15" rx="2" ry="2"/><polyline points="3 6 12 13 21 6"/>',
  bell:
    '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>',
  search:
    '<circle cx="11" cy="11" r="7.5"/><line x1="16.5" y1="16.5" x2="21.5" y2="21.5"/>',
  settings:
    '<circle cx="12" cy="12" r="3.2"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.6 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.6a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9c.2.62.8 1.04 1.51 1H21a2 2 0 1 1 0 4h-.09c-.71.04-1.31.46-1.51 1z"/>',
  check:
    '<circle cx="12" cy="12" r="9.5"/><polyline points="8 12.5 10.8 15.3 16.5 9.2"/>',
  cross:
    '<line x1="5" y1="5" x2="19" y2="19"/><line x1="19" y1="5" x2="5" y2="19"/>',
  dot: '<circle cx="12" cy="12" r="10"/>',
  alert:
    '<path d="M10.3 3.9L1.8 18.5a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><line x1="12" y1="9" x2="12" y2="13.5"/><circle cx="12" cy="17.2" r="0.8"/>',
  info:
    '<circle cx="12" cy="12" r="9.5"/><line x1="12" y1="11" x2="12" y2="16.5"/><circle cx="12" cy="7.8" r="0.8"/>',
  file:
    '<path d="M14 2.5H6a2 2 0 0 0-2 2v15a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8.5L14 2.5z"/><polyline points="14 2.5 14 8.5 20 8.5"/>',
  folder:
    '<path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2v11z"/>',
  terminal:
    '<rect x="2" y="3.5" width="20" height="17" rx="2" ry="2"/><polyline points="6.5 9.5 10.5 12.5 6.5 15.5"/><line x1="12.5" y1="15.5" x2="17.5" y2="15.5"/>',
  activity:
    '<polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/>',
  clock:
    '<circle cx="12" cy="12" r="9.5"/><polyline points="12 6.5 12 12 16 14.2"/>',
  "hard-drive":
    '<line x1="2.5" y1="12" x2="21.5" y2="12"/><path d="M5.45 5.11L2.5 12v6a2 2 0 0 0 2 2h15a2 2 0 0 0 2-2v-6l-2.95-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/><circle cx="6.5" cy="16" r="1"/><circle cx="10.5" cy="16" r="1"/>',
  wifi:
    '<path d="M5 12.55a11 11 0 0 1 14.08 0"/><path d="M1.42 9a16 16 0 0 1 21.16 0"/><path d="M8.53 16.11a6 6 0 0 1 6.95 0"/><circle cx="12" cy="20" r="1"/>',
  smartphone:
    '<rect x="6" y="2.5" width="12" height="19" rx="2" ry="2"/><circle cx="12" cy="18" r="0.9"/>',
  monitor:
    '<rect x="2.5" y="3.5" width="19" height="13" rx="2" ry="2"/><line x1="8" y1="20.5" x2="16" y2="20.5"/><line x1="12" y1="16.5" x2="12" y2="20.5"/>',
  person:
    '<circle cx="12" cy="4.5" r="2.5"/><line x1="12" y1="7" x2="12" y2="15"/><line x1="5" y1="10" x2="19" y2="10"/><line x1="12" y1="15" x2="7.5" y2="21.5"/><line x1="12" y1="15" x2="16.5" y2="21.5"/>',
};

const ICON_ALIASES: Record<string, string> = {
  db: "database",
  postgres: "database",
  storage: "hard-drive",
  disk: "hard-drive",
  api: "server",
  service: "server",
  gateway: "globe",
  web: "globe",
  browser: "globe",
  auth: "shield",
  security: "shield",
  cache: "zap",
  redis: "zap",
  queue: "layers",
  client: "monitor",
  mobile: "smartphone",
  actor: "person",
  warning: "alert",
  error: "alert",
};

const FALLBACK_ICON_BODY =
  '<rect x="3" y="3" width="18" height="18" rx="4" ry="4"/><polygon points="12 7 17 12 12 17 7 12 12 7"/>';

export function resolveIconBody(iconKey: string): string {
  const normalized = iconKey.trim().toLowerCase().replace(/_/g, "-");
  const canonical = ICON_ALIASES[normalized] ?? normalized;
  return ICON_BODY_MAP[canonical] ?? FALLBACK_ICON_BODY;
}

export function renderVectorIconGroup(params: {
  id: string;
  iconKey: string;
  x: number;
  y: number;
  width: number;
  height: number;
  stroke: string;
  fill: string;
  strokeWidth: number;
  rotation?: { deg: number; cx: number; cy: number };
}): string {
  const {
    id,
    iconKey,
    x,
    y,
    width,
    height,
    stroke,
    fill,
    strokeWidth,
    rotation,
  } = params;
  const sx = width / 24;
  const sy = height / 24;
  const minScale = Math.max(0.1, Math.min(sx, sy));
  const scaledStrokeWidth = Math.max(1, strokeWidth / minScale);
  const body = resolveIconBody(iconKey);
  const rotatePrefix = rotation
    ? `rotate(${fmt(rotation.deg)} ${fmt(rotation.cx)} ${fmt(rotation.cy)}) `
    : "";

  return `<g id="${escapeAttr(id)}" data-icon-key="${escapeAttr(iconKey)}" transform="${rotatePrefix}translate(${fmt(x)} ${fmt(y)}) scale(${fmt(sx)} ${fmt(sy)})" fill="${escapeAttr(fill || "none")}" stroke="${escapeAttr(stroke)}" stroke-width="${fmt(scaledStrokeWidth)}" stroke-linecap="round" stroke-linejoin="round">${body}</g>`;
}
