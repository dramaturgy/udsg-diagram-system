import Ajv2020, { type ErrorObject, type ValidateFunction } from "ajv/dist/2020";
import addFormats from "ajv-formats";
import udsgSchema from "./udsg.schema.json";
import type { UniversalDiagramSceneGraph } from "./udsg.types";

export type SceneGraphValidationResult =
  | {
      valid: true;
      data: UniversalDiagramSceneGraph;
    }
  | {
      valid: false;
      errors: ErrorObject[];
      message: string;
    };

/**
 * Creates a standalone Draft 2020-12 Ajv validator compiled against `udsg.schema.json`.
 */
export function createSceneGraphValidator(): ValidateFunction<UniversalDiagramSceneGraph> {
  const ajv = new Ajv2020({
    strict: true,
    allowUnionTypes: true,
    allErrors: true,
  });
  addFormats(ajv);
  return ajv.compile<UniversalDiagramSceneGraph>(udsgSchema);
}

const defaultValidator = createSceneGraphValidator();

/**
 * Formats Ajv validation errors into a deterministic human- and agent-readable summary.
 */
export function formatValidationErrors(errors: ErrorObject[] | null | undefined): string {
  if (!errors || errors.length === 0) {
    return "Unknown schema validation error.";
  }
  return errors
    .map((err) => {
      const location = err.instancePath || "/";
      return `${location}: ${err.message ?? "invalid value"}`;
    })
    .join("; ");
}

/**
 * Type guard verifying whether an arbitrary payload conforms to `UniversalDiagramSceneGraph`.
 */
export function isValidSceneGraph(data: unknown): data is UniversalDiagramSceneGraph {
  return defaultValidator(data);
}

/**
 * Validates an unknown payload against `udsg.schema.json` and returns structured diagnostics.
 */
export function validateSceneGraph(data: unknown): SceneGraphValidationResult {
  if (defaultValidator(data)) {
    return { valid: true, data };
  }
  const errors = defaultValidator.errors ? [...defaultValidator.errors] : [];
  return {
    valid: false,
    errors,
    message: formatValidationErrors(errors),
  };
}

/**
 * Asserts that `data` conforms to `UniversalDiagramSceneGraph`, throwing an Error otherwise.
 */
export function assertValidSceneGraph(
  data: unknown
): asserts data is UniversalDiagramSceneGraph {
  const result = validateSceneGraph(data);
  if (!result.valid) {
    throw new Error(`[UDSG Schema] Invalid scene graph: ${result.message}`);
  }
}
