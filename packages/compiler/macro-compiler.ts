import {
  assertValidSceneGraph,
  type UniversalDiagramSceneGraph,
} from "@udsg/schema";
import {
  compileFlowchartMacro,
  type FlowchartMacroInput,
} from "./macros/flowchart.macro.js";
import {
  compileSequenceMacro,
  type SequenceMacroInput,
} from "./macros/sequence.macro.js";
import {
  compileRingMacro,
  type RingMacroInput,
} from "./macros/ring.macro.js";
import {
  compileTreeMacro,
  type TreeMacroInput,
} from "./macros/tree.macro.js";
import {
  compileStructureMacro,
  type StructureMacroInput,
} from "./macros/structure.macro.js";
import {
  compileUseCaseMacro,
  type UseCaseMacroInput,
} from "./macros/usecase.macro.js";
import {
  compileActivityMacro,
  type ActivityMacroInput,
} from "./macros/activity.macro.js";
import {
  compileStateMacro,
  type StateMacroInput,
} from "./macros/state.macro.js";
import {
  compileCommunicationMacro,
  type CommunicationMacroInput,
} from "./macros/communication.macro.js";
import {
  compileTimingMacro,
  type TimingMacroInput,
} from "./macros/timing.macro.js";
import { assertReferentialIntegrity } from "./patch-engine.js";

export type MacroInput =
  | FlowchartMacroInput
  | SequenceMacroInput
  | RingMacroInput
  | TreeMacroInput
  | StructureMacroInput
  | UseCaseMacroInput
  | ActivityMacroInput
  | StateMacroInput
  | CommunicationMacroInput
  | TimingMacroInput;

/**
 * Type guard checking whether an input payload is a high-level UDSG Macro.
 */
export function isMacroInput(value: unknown): value is MacroInput {
  if (typeof value !== "object" || value === null) return false;
  const macro = (value as { macro?: unknown }).macro;
  return (
    macro === "flowchart" ||
    macro === "sequence" ||
    macro === "ring" ||
    macro === "tree" ||
    macro === "structure" ||
    macro === "usecase" ||
    macro === "activity" ||
    macro === "state" ||
    macro === "communication" ||
    macro === "timing"
  );
}

/**
 * Compiles a high-level domain Macro (`flowchart`, `sequence`, `ring`, `tree`,
 * `structure`, `usecase`, `activity`, `state`, `communication`, or `timing`) into a normalized
 * `UniversalDiagramSceneGraph`, gating output through both Draft 2020-12 JSON Schema
 * validation (`udsg.schema.json`) and exhaustive `EntityID` referential integrity.
 */
export function compileMacro(input: MacroInput): UniversalDiagramSceneGraph {
  let graph: UniversalDiagramSceneGraph;

  switch (input.macro) {
    case "flowchart": {
      graph = compileFlowchartMacro(input);
      break;
    }
    case "sequence": {
      graph = compileSequenceMacro(input);
      break;
    }
    case "ring": {
      graph = compileRingMacro(input);
      break;
    }
    case "tree": {
      graph = compileTreeMacro(input);
      break;
    }
    case "structure": {
      graph = compileStructureMacro(input);
      break;
    }
    case "usecase": {
      graph = compileUseCaseMacro(input);
      break;
    }
    case "activity": {
      graph = compileActivityMacro(input);
      break;
    }
    case "state": {
      graph = compileStateMacro(input);
      break;
    }
    case "communication": {
      graph = compileCommunicationMacro(input);
      break;
    }
    case "timing": {
      graph = compileTimingMacro(input);
      break;
    }
    default: {
      const unknownMacro = (input as { macro?: unknown }).macro;
      throw new Error(
        `[UDSG MacroCompiler] Unsupported macro type "${String(unknownMacro)}".`
      );
    }
  }

  assertValidSceneGraph(graph);
  assertReferentialIntegrity(graph);
  return graph;
}

/**
 * Accepts either a high-level `MacroInput` or a raw `UniversalDiagramSceneGraph`,
 * returning a validated, referentially intact `UniversalDiagramSceneGraph`.
 */
export function compileDiagramInput(
  input: MacroInput | UniversalDiagramSceneGraph
): UniversalDiagramSceneGraph {
  if (isMacroInput(input)) {
    return compileMacro(input);
  }
  const cloned = structuredClone(input);
  assertValidSceneGraph(cloned);
  assertReferentialIntegrity(cloned);
  return cloned;
}
