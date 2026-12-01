import blueprintDarkJson from "./themes/blueprint-dark.json" with { type: "json" };
import blueprintLightJson from "./themes/blueprint-light.json" with { type: "json" };
import monochromePrintJson from "./themes/monochrome-print.json" with { type: "json" };
import sketchWhiteboardJson from "./themes/sketch-whiteboard.json" with { type: "json" };
import type { TokenDictionary } from "./token-resolver.js";

export type BuiltInThemeId =
  | "blueprint-light"
  | "blueprint-dark"
  | "monochrome-print"
  | "sketch-whiteboard";

const BUILT_IN_THEME_REGISTRY: Record<BuiltInThemeId, TokenDictionary> = {
  "blueprint-light": blueprintLightJson as unknown as TokenDictionary,
  "blueprint-dark": blueprintDarkJson as unknown as TokenDictionary,
  "monochrome-print": monochromePrintJson as unknown as TokenDictionary,
  "sketch-whiteboard": sketchWhiteboardJson as unknown as TokenDictionary,
};

const AVAILABLE_THEME_IDS: readonly BuiltInThemeId[] = [
  "blueprint-light",
  "blueprint-dark",
  "monochrome-print",
  "sketch-whiteboard",
];

/**
 * Returns the canonical list of built-in UDSG theme identifiers.
 */
export function listAvailableThemes(): BuiltInThemeId[] {
  return [...AVAILABLE_THEME_IDS];
}

/**
 * Loads a cloned `TokenDictionary` by its `themeId` from the built-in catalog.
 * Throws a descriptive error if `themeId` is not registered.
 */
export function loadThemeDictionary(themeId: string): TokenDictionary {
  if (!Object.prototype.hasOwnProperty.call(BUILT_IN_THEME_REGISTRY, themeId)) {
    throw new Error(
      `[UDSG Tokens] Unknown themeId "${themeId}". Available themes: ${AVAILABLE_THEME_IDS.join(", ")}`
    );
  }
  const entry = BUILT_IN_THEME_REGISTRY[themeId as BuiltInThemeId];
  return structuredClone(entry);
}
