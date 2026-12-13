import {
  validateSceneGraph,
  type EntityID,
  type UniversalDiagramSceneGraph,
} from "@udsg/schema";

// ============================================================================
// 1. RFC 6902 JSON PATCH & INTEGRITY TYPES
// ============================================================================

export type JsonPatchOperation =
  | { op: "add"; path: string; value: unknown }
  | { op: "remove"; path: string }
  | { op: "replace"; path: string; value: unknown }
  | { op: "move"; from: string; path: string }
  | { op: "copy"; from: string; path: string }
  | { op: "test"; path: string; value: unknown };

export interface ReferentialIntegrityIssue {
  /** JSON Pointer-like location where the broken reference was found */
  location: string;
  /** The missing, mismatched, or cyclic EntityID / trackId */
  referencedId: string;
  /** Human-readable explanation of the violation */
  reason: string;
}

export type ReferentialIntegrityResult =
  | { valid: true; issues: [] }
  | { valid: false; issues: ReferentialIntegrityIssue[]; message: string };

export class JsonPatchError extends Error {
  public readonly operationIndex: number;

  constructor(message: string, operationIndex: number) {
    super(`[UDSG PatchEngine] Operation #${operationIndex}: ${message}`);
    this.name = "JsonPatchError";
    this.operationIndex = operationIndex;
  }
}

export class ReferentialIntegrityError extends Error {
  public readonly issues: ReferentialIntegrityIssue[];

  constructor(issues: ReferentialIntegrityIssue[]) {
    const summary = issues
      .map((i) => `${i.location} -> "${i.referencedId}" (${i.reason})`)
      .join("; ");
    super(`[UDSG ReferentialIntegrity] ${summary}`);
    this.name = "ReferentialIntegrityError";
    this.issues = issues;
  }
}

// ============================================================================
// 2. REFERENTIAL INTEGRITY VALIDATOR
// ============================================================================

/**
 * Verifies that all EntityID registries, cross-entity references, derived
 * operator links, and track bindings inside a `UniversalDiagramSceneGraph`
 * are complete, acyclic, and free of dangling references.
 */
export function validateReferentialIntegrity(
  graph: UniversalDiagramSceneGraph
): ReferentialIntegrityResult {
  const issues: ReferentialIntegrityIssue[] = [];

  const { fields, regions, paths, glyphs } = graph.entities;
  const { booleans, constraints } = graph.operators;

  // 1. Registry key === entity.id sync & global ID uniqueness
  const globalIds = new Map<EntityID, string>();
  const registerId = (id: EntityID, location: string): void => {
    const existingLocation = globalIds.get(id);
    if (existingLocation) {
      issues.push({
        location,
        referencedId: id,
        reason: `Duplicate EntityID already registered at ${existingLocation}`,
      });
    } else {
      globalIds.set(id, location);
    }
  };

  for (const [key, field] of Object.entries(fields)) {
    const loc = `/entities/fields/${key}`;
    if (key !== field.id) {
      issues.push({
        location: `${loc}/id`,
        referencedId: field.id,
        reason: `Entity id "${field.id}" does not match registry key "${key}"`,
      });
    }
    registerId(key, loc);
  }

  for (const [key, region] of Object.entries(regions)) {
    const loc = `/entities/regions/${key}`;
    if (key !== region.id) {
      issues.push({
        location: `${loc}/id`,
        referencedId: region.id,
        reason: `Entity id "${region.id}" does not match registry key "${key}"`,
      });
    }
    registerId(key, loc);
  }

  for (const [key, path] of Object.entries(paths)) {
    const loc = `/entities/paths/${key}`;
    if (key !== path.id) {
      issues.push({
        location: `${loc}/id`,
        referencedId: path.id,
        reason: `Entity id "${path.id}" does not match registry key "${key}"`,
      });
    }
    registerId(key, loc);
  }

  for (const [key, glyph] of Object.entries(glyphs)) {
    const loc = `/entities/glyphs/${key}`;
    if (key !== glyph.id) {
      issues.push({
        location: `${loc}/id`,
        referencedId: glyph.id,
        reason: `Entity id "${glyph.id}" does not match registry key "${key}"`,
      });
    }
    registerId(key, loc);
  }

  booleans.forEach((boolOp, idx) => {
    registerId(boolOp.id, `/operators/booleans/${idx}`);
  });

  constraints.forEach((constraint, idx) => {
    if (constraint.id !== undefined) {
      registerId(constraint.id, `/operators/constraints/${idx}`);
    }
  });

  const isRenderableEntity = (id: EntityID): boolean =>
    id in regions || id in paths || id in glyphs;

  // 2. Root Field check
  const rootField = fields[graph.rootFieldId];
  if (!rootField) {
    issues.push({
      location: "/rootFieldId",
      referencedId: graph.rootFieldId,
      reason: "rootFieldId does not exist in entities.fields",
    });
  } else if (rootField.parentRegionId !== null) {
    issues.push({
      location: `/entities/fields/${graph.rootFieldId}/parentRegionId`,
      referencedId: rootField.parentRegionId,
      reason: "Root Field must have parentRegionId === null",
    });
  }

  // 3. Field references, track uniqueness & Field-Region hierarchy cycle detection
  for (const [fieldKey, field] of Object.entries(fields)) {
    const loc = `/entities/fields/${fieldKey}`;
    if (field.parentRegionId !== null && !(field.parentRegionId in regions)) {
      issues.push({
        location: `${loc}/parentRegionId`,
        referencedId: field.parentRegionId,
        reason: "Dangling parentRegionId (not found in entities.regions)",
      });
    }

    if (field.tracks) {
      const seenTracks = new Set<string>();
      field.tracks.forEach((track, idx) => {
        if (seenTracks.has(track.id)) {
          issues.push({
            location: `${loc}/tracks/${idx}/id`,
            referencedId: track.id,
            reason: `Duplicate track id "${track.id}" in Field "${fieldKey}"`,
          });
        }
        seenTracks.add(track.id);
      });
    }

    // Check Field -> parentRegion -> fieldId -> ... cycle
    const visitedFields = new Set<EntityID>([fieldKey]);
    let cursorParentRegionId = field.parentRegionId;
    while (cursorParentRegionId !== null) {
      const parentRegion = regions[cursorParentRegionId];
      if (!parentRegion) break;
      const ancestorFieldId = parentRegion.fieldId;
      if (visitedFields.has(ancestorFieldId)) {
        issues.push({
          location: `${loc}/parentRegionId`,
          referencedId: ancestorFieldId,
          reason: "Cyclic Field-Region containment hierarchy detected",
        });
        break;
      }
      visitedFields.add(ancestorFieldId);
      const ancestorField = fields[ancestorFieldId];
      if (!ancestorField) break;
      cursorParentRegionId = ancestorField.parentRegionId;
    }
  }

  // Index derived operators for O(1) lookup by Region(mode: "derived")
  const booleanById = new Map(booleans.map((b) => [b.id, b]));
  const intervalById = new Map(
    constraints
      .filter((c): c is Extract<typeof c, { type: "interval" }> => c.type === "interval")
      .map((c) => [c.id, c])
  );

  // 4. Region references
  for (const [regKey, region] of Object.entries(regions)) {
    const loc = `/entities/regions/${regKey}`;
    if (!(region.fieldId in fields)) {
      issues.push({
        location: `${loc}/fieldId`,
        referencedId: region.fieldId,
        reason: "Dangling fieldId (not found in entities.fields)",
      });
    }

    if (region.definition.mode === "boundary_driven") {
      region.definition.boundaryPathIds.forEach((pathId, idx) => {
        if (!(pathId in paths)) {
          issues.push({
            location: `${loc}/definition/boundaryPathIds/${idx}`,
            referencedId: pathId,
            reason: "Dangling boundaryPathId (not found in entities.paths)",
          });
        }
      });
    } else if (region.definition.mode === "derived") {
      const srcId = region.definition.sourceOperatorId;
      const boolOp = booleanById.get(srcId);
      const intervalOp = intervalById.get(srcId);

      if (!boolOp && !intervalOp) {
        issues.push({
          location: `${loc}/definition/sourceOperatorId`,
          referencedId: srcId,
          reason:
            "Derived Region sourceOperatorId does not match any BooleanGeometry or IntervalConstraint",
        });
      } else if (boolOp && boolOp.outputRegionId !== region.id) {
        issues.push({
          location: `${loc}/definition/sourceOperatorId`,
          referencedId: srcId,
          reason: `BooleanGeometry "${srcId}" targets "${boolOp.outputRegionId}", not "${region.id}"`,
        });
      } else if (intervalOp && intervalOp.targetRegionId !== region.id) {
        issues.push({
          location: `${loc}/definition/sourceOperatorId`,
          referencedId: srcId,
          reason: `IntervalConstraint "${srcId}" targets "${intervalOp.targetRegionId}", not "${region.id}"`,
        });
      }
    }
  }

  // 5. Path references
  for (const [pathKey, path] of Object.entries(paths)) {
    const loc = `/entities/paths/${pathKey}`;
    if (!(path.fieldId in fields)) {
      issues.push({
        location: `${loc}/fieldId`,
        referencedId: path.fieldId,
        reason: "Dangling fieldId (not found in entities.fields)",
      });
    }

    path.start.targetIds.forEach((targetId, idx) => {
      if (!isRenderableEntity(targetId)) {
        issues.push({
          location: `${loc}/start/targetIds/${idx}`,
          referencedId: targetId,
          reason: "Dangling Path start targetId (not found in regions, paths, or glyphs)",
        });
      }
    });

    path.end.targetIds.forEach((targetId, idx) => {
      if (!isRenderableEntity(targetId)) {
        issues.push({
          location: `${loc}/end/targetIds/${idx}`,
          referencedId: targetId,
          reason: "Dangling Path end targetId (not found in regions, paths, or glyphs)",
        });
      }
    });
  }

  // 6. Glyph references
  for (const [glyphKey, glyph] of Object.entries(glyphs)) {
    const loc = `/entities/glyphs/${glyphKey}`;
    if (!(glyph.fieldId in fields)) {
      issues.push({
        location: `${loc}/fieldId`,
        referencedId: glyph.fieldId,
        reason: "Dangling fieldId (not found in entities.fields)",
      });
    }
  }

  // 7. BooleanGeometry operator references
  booleans.forEach((boolOp, idx) => {
    const loc = `/operators/booleans/${idx}`;
    boolOp.operandRegionIds.forEach((opId, opIdx) => {
      if (!(opId in regions)) {
        issues.push({
          location: `${loc}/operandRegionIds/${opIdx}`,
          referencedId: opId,
          reason: "Dangling BooleanGeometry operandRegionId (not found in entities.regions)",
        });
      }
    });

    if (!(boolOp.outputRegionId in regions)) {
      issues.push({
        location: `${loc}/outputRegionId`,
        referencedId: boolOp.outputRegionId,
        reason: "Dangling BooleanGeometry outputRegionId (not found in entities.regions)",
      });
    }
  });

  // 8. SpatialConstraint operator references
  // Pre-collect every ContainConstraint childId and the mount adjacency so the
  // `mount` checks below are order-independent (a mount declared before the
  // contain constraint that claims the same Region must still be rejected).
  const containChildIds = new Set<EntityID>();
  const mountParentOf = new Map<EntityID, EntityID>();
  for (const cst of constraints) {
    if (cst.type === "contain") {
      for (const childId of cst.childIds) containChildIds.add(childId);
    } else if (cst.type === "mount" && !mountParentOf.has(cst.entityId)) {
      mountParentOf.set(cst.entityId, cst.parentRegionId);
    }
  }
  const seenMountEntities = new Set<EntityID>();

  constraints.forEach((constraint, idx) => {
    const loc = `/operators/constraints/${idx}`;
    switch (constraint.type) {
      case "contain": {
        if (!(constraint.parentRegionId in regions)) {
          issues.push({
            location: `${loc}/parentRegionId`,
            referencedId: constraint.parentRegionId,
            reason: "Dangling ContainConstraint parentRegionId (not found in entities.regions)",
          });
        }
        constraint.childIds.forEach((childId, childIdx) => {
          if (!isRenderableEntity(childId)) {
            issues.push({
              location: `${loc}/childIds/${childIdx}`,
              referencedId: childId,
              reason:
                "Dangling ContainConstraint childId (not found in regions, paths, or glyphs)",
            });
          } else if (childId === constraint.parentRegionId) {
            issues.push({
              location: `${loc}/childIds/${childIdx}`,
              referencedId: childId,
              reason: "ContainConstraint parentRegionId cannot contain itself",
            });
          }
        });
        break;
      }

      case "track": {
        if (!isRenderableEntity(constraint.entityId)) {
          issues.push({
            location: `${loc}/entityId`,
            referencedId: constraint.entityId,
            reason: "Dangling TrackConstraint entityId (not found in regions, paths, or glyphs)",
          });
        }
        const targetField = fields[constraint.fieldId];
        if (!targetField) {
          issues.push({
            location: `${loc}/fieldId`,
            referencedId: constraint.fieldId,
            reason: "Dangling TrackConstraint fieldId (not found in entities.fields)",
          });
        } else {
          const hasMatchingTrack = targetField.tracks?.some(
            (t) => t.id === constraint.trackId
          );
          if (!hasMatchingTrack) {
            issues.push({
              location: `${loc}/trackId`,
              referencedId: constraint.trackId,
              reason: `Track "${constraint.trackId}" does not exist on Field "${constraint.fieldId}"`,
            });
          }
        }
        break;
      }

      case "anchor": {
        if (!isRenderableEntity(constraint.entityId)) {
          issues.push({
            location: `${loc}/entityId`,
            referencedId: constraint.entityId,
            reason: "Dangling AnchorConstraint entityId (not found in regions, paths, or glyphs)",
          });
        }
        if (!(constraint.targetId in regions) && !(constraint.targetId in paths)) {
          issues.push({
            location: `${loc}/targetId`,
            referencedId: constraint.targetId,
            reason: "Dangling AnchorConstraint targetId (not found in entities.regions or entities.paths)",
          });
        }
        break;
      }

      case "interval": {
        if (!(constraint.targetRegionId in regions)) {
          issues.push({
            location: `${loc}/targetRegionId`,
            referencedId: constraint.targetRegionId,
            reason: "Dangling IntervalConstraint targetRegionId (not found in entities.regions)",
          });
        }
        if (!isRenderableEntity(constraint.startRefId)) {
          issues.push({
            location: `${loc}/startRefId`,
            referencedId: constraint.startRefId,
            reason: "Dangling IntervalConstraint startRefId (not found in regions, paths, or glyphs)",
          });
        }
        if (!isRenderableEntity(constraint.endRefId)) {
          issues.push({
            location: `${loc}/endRefId`,
            referencedId: constraint.endRefId,
            reason: "Dangling IntervalConstraint endRefId (not found in regions, paths, or glyphs)",
          });
        }
        break;
      }

      case "offset": {
        if (!isRenderableEntity(constraint.entityId)) {
          issues.push({
            location: `${loc}/entityId`,
            referencedId: constraint.entityId,
            reason: "Dangling OffsetConstraint entityId (not found in regions, paths, or glyphs)",
          });
        }
        if (!isRenderableEntity(constraint.referenceEntityId)) {
          issues.push({
            location: `${loc}/referenceEntityId`,
            referencedId: constraint.referenceEntityId,
            reason:
              "Dangling OffsetConstraint referenceEntityId (not found in regions, paths, or glyphs)",
          });
        }
        if (constraint.entityId === constraint.referenceEntityId) {
          issues.push({
            location: `${loc}/referenceEntityId`,
            referencedId: constraint.referenceEntityId,
            reason: "OffsetConstraint entityId cannot reference itself",
          });
        }
        break;
      }

      case "distribute": {
        constraint.entityIds.forEach((entId, entIdx) => {
          if (!isRenderableEntity(entId)) {
            issues.push({
              location: `${loc}/entityIds/${entIdx}`,
              referencedId: entId,
              reason:
                "Dangling DistributeConstraint entityId (not found in regions, paths, or glyphs)",
            });
          }
        });
        break;
      }

      case "align": {
        // `entityIds[0]` is the alignment anchor: every aligned Region must live
        // in the same Field as the anchor (mirrors the MountConstraint fieldId
        // check). A dangling anchor leaves `expectedFieldId` undefined, so the
        // dangling-entity diagnostics below carry the constraint alone.
        const expectedFieldId = regions[constraint.entityIds[0]]?.fieldId;
        constraint.entityIds.forEach((entId, entIdx) => {
          if (!(entId in regions)) {
            issues.push({
              location: `${loc}/entityIds/${entIdx}`,
              referencedId: entId,
              reason: isRenderableEntity(entId)
                ? "AlignConstraint entityId must reference a Region (Glyphs and Paths are positioned in Pass 4)"
                : "Dangling AlignConstraint entityId (not found in entities.regions)",
            });
            return;
          }
          if (entIdx > 0 && expectedFieldId !== undefined) {
            const regionFieldId = regions[entId].fieldId;
            if (regionFieldId !== expectedFieldId) {
              issues.push({
                location: `${loc}/entityIds/${entIdx}`,
                referencedId: entId,
                reason: `AlignConstraint entityId fieldId "${regionFieldId}" does not match anchor entityId "${constraint.entityIds[0]}" fieldId "${expectedFieldId}"`,
              });
            }
          }
        });
        break;
      }

      case "hierarchy": {
        if (!(constraint.parentId in regions)) {
          issues.push({
            location: `${loc}/parentId`,
            referencedId: constraint.parentId,
            reason: isRenderableEntity(constraint.parentId)
              ? "HierarchyConstraint parentId must reference a Region (Glyphs and Paths are positioned in Pass 4)"
              : "Dangling HierarchyConstraint parentId (not found in entities.regions)",
          });
        }
        const seenChildren = new Set<EntityID>();
        constraint.childIds.forEach((childId, childIdx) => {
          if (!(childId in regions)) {
            issues.push({
              location: `${loc}/childIds/${childIdx}`,
              referencedId: childId,
              reason: isRenderableEntity(childId)
                ? "HierarchyConstraint childId must reference a Region (Glyphs and Paths are positioned in Pass 4)"
                : "Dangling HierarchyConstraint childId (not found in entities.regions)",
            });
          }
          if (childId === constraint.parentId) {
            issues.push({
              location: `${loc}/childIds/${childIdx}`,
              referencedId: childId,
              reason: "HierarchyConstraint parentId cannot be its own child",
            });
          }
          if (seenChildren.has(childId)) {
            issues.push({
              location: `${loc}/childIds/${childIdx}`,
              referencedId: childId,
              reason: "HierarchyConstraint childIds contains a duplicate entry",
            });
          }
          seenChildren.add(childId);
        });
        break;
      }

      case "mount": {
        const mountedRegion = regions[constraint.entityId];
        const hostRegion = regions[constraint.parentRegionId];
        if (!mountedRegion) {
          issues.push({
            location: `${loc}/entityId`,
            referencedId: constraint.entityId,
            reason: isRenderableEntity(constraint.entityId)
              ? "MountConstraint entityId must reference a Region (Glyphs and Paths are positioned in Pass 4)"
              : "Dangling MountConstraint entityId (not found in entities.regions)",
          });
        }
        if (!hostRegion) {
          issues.push({
            location: `${loc}/parentRegionId`,
            referencedId: constraint.parentRegionId,
            reason: "Dangling MountConstraint parentRegionId (not found in entities.regions)",
          });
        }
        if (constraint.entityId === constraint.parentRegionId) {
          issues.push({
            location: `${loc}/parentRegionId`,
            referencedId: constraint.parentRegionId,
            reason: "MountConstraint entityId cannot mount onto itself",
          });
        }
        if (containChildIds.has(constraint.entityId)) {
          issues.push({
            location: `${loc}/entityId`,
            referencedId: constraint.entityId,
            reason:
              "MountConstraint entityId is already claimed by a ContainConstraint childIds entry",
          });
        }
        if (seenMountEntities.has(constraint.entityId)) {
          issues.push({
            location: `${loc}/entityId`,
            referencedId: constraint.entityId,
            reason: "Duplicate MountConstraint entityId (a Region may be mounted at most once)",
          });
        }
        seenMountEntities.add(constraint.entityId);
        if (
          mountedRegion &&
          hostRegion &&
          mountedRegion.fieldId !== hostRegion.fieldId
        ) {
          issues.push({
            location: `${loc}/parentRegionId`,
            referencedId: constraint.parentRegionId,
            reason: `MountConstraint parentRegionId fieldId "${hostRegion.fieldId}" does not match mounted entity fieldId "${mountedRegion.fieldId}"`,
          });
        }
        // Reject mount cycles (A -> B -> A): walk the mount-parent chain.
        {
          const seen = new Set<EntityID>();
          let cursor: EntityID | undefined = constraint.parentRegionId;
          while (cursor !== undefined && !seen.has(cursor)) {
            if (cursor === constraint.entityId) {
              issues.push({
                location: `${loc}/parentRegionId`,
                referencedId: constraint.parentRegionId,
                reason: "MountConstraint forms a mount cycle",
              });
              break;
            }
            seen.add(cursor);
            cursor = mountParentOf.get(cursor);
          }
        }
        break;
      }

      case "enclose": {
        if (!(constraint.entityId in regions)) {
          issues.push({
            location: `${loc}/entityId`,
            referencedId: constraint.entityId,
            reason: isRenderableEntity(constraint.entityId)
              ? "EncloseConstraint entityId must reference a Region (Glyphs and Paths are positioned in Pass 4)"
              : "Dangling EncloseConstraint entityId (not found in entities.regions)",
          });
        }
        if (!(constraint.targetId in regions)) {
          issues.push({
            location: `${loc}/targetId`,
            referencedId: constraint.targetId,
            reason: isRenderableEntity(constraint.targetId)
              ? "EncloseConstraint targetId must reference a Region (Glyphs and Paths are positioned in Pass 4)"
              : "Dangling EncloseConstraint targetId (not found in entities.regions)",
          });
        }
        if (constraint.entityId === constraint.targetId) {
          issues.push({
            location: `${loc}/targetId`,
            referencedId: constraint.targetId,
            reason: "EncloseConstraint entityId cannot target itself",
          });
        }
        break;
      }
    }
  });

  if (issues.length === 0) {
    return { valid: true, issues: [] };
  }

  const message = issues
    .map((i) => `${i.location} -> "${i.referencedId}" (${i.reason})`)
    .join("; ");
  return { valid: false, issues, message };
}

/**
 * Throws a `ReferentialIntegrityError` if any dangling or inconsistent EntityID references exist.
 */
export function assertReferentialIntegrity(graph: UniversalDiagramSceneGraph): void {
  const result = validateReferentialIntegrity(graph);
  if (!result.valid) {
    throw new ReferentialIntegrityError(result.issues);
  }
}

// ============================================================================
// 3. RFC 6901 JSON POINTER & RFC 6902 PATCH ENGINE
// ============================================================================

function parseJsonPointer(pointer: string, opIndex: number): string[] {
  if (pointer === "") return [];
  if (!pointer.startsWith("/")) {
    throw new JsonPatchError(
      `Invalid JSON Pointer "${pointer}" (must be empty or start with "/")`,
      opIndex
    );
  }
  return pointer
    .slice(1)
    .split("/")
    .map((segment) => segment.replace(/~1/g, "/").replace(/~0/g, "~"));
}

function parseArrayIndex(
  segment: string,
  length: number,
  allowEndToken: boolean,
  opIndex: number
): number {
  if (allowEndToken && segment === "-") {
    return length;
  }
  if (!/^(0|[1-9][0-9]*)$/.test(segment)) {
    throw new JsonPatchError(`Invalid array index "${segment}"`, opIndex);
  }
  const index = Number(segment);
  const maxAllowed = allowEndToken ? length : length - 1;
  if (index > maxAllowed) {
    throw new JsonPatchError(
      `Array index ${index} out of bounds for length ${length}`,
      opIndex
    );
  }
  return index;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function deepEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false;
    return a.every((item, idx) => deepEqual(item, b[idx]));
  }
  if (isPlainObject(a) && isPlainObject(b)) {
    const keysA = Object.keys(a);
    const keysB = Object.keys(b);
    if (keysA.length !== keysB.length) return false;
    return keysA.every(
      (key) => Object.prototype.hasOwnProperty.call(b, key) && deepEqual(a[key], b[key])
    );
  }
  return false;
}

function resolveParentContainer(
  root: unknown,
  tokens: string[],
  opIndex: number
): { parent: Record<string, unknown> | unknown[]; lastToken: string } {
  let cursor: unknown = root;
  for (let i = 0; i < tokens.length - 1; i++) {
    const token = tokens[i]!;
    if (Array.isArray(cursor)) {
      const idx = parseArrayIndex(token, cursor.length, false, opIndex);
      cursor = cursor[idx];
    } else if (isPlainObject(cursor)) {
      if (!Object.prototype.hasOwnProperty.call(cursor, token)) {
        throw new JsonPatchError(
          `Path segment "${token}" does not exist`,
          opIndex
        );
      }
      cursor = cursor[token];
    } else {
      throw new JsonPatchError(
        `Cannot traverse through primitive value at segment "${token}"`,
        opIndex
      );
    }
  }

  if (!Array.isArray(cursor) && !isPlainObject(cursor)) {
    throw new JsonPatchError("Target parent container is not an object or array", opIndex);
  }

  return { parent: cursor, lastToken: tokens[tokens.length - 1]! };
}

function getValueAtPointer(root: unknown, pointer: string, opIndex: number): unknown {
  const tokens = parseJsonPointer(pointer, opIndex);
  if (tokens.length === 0) return root;

  const { parent, lastToken } = resolveParentContainer(root, tokens, opIndex);
  if (Array.isArray(parent)) {
    const idx = parseArrayIndex(lastToken, parent.length, false, opIndex);
    return parent[idx];
  }
  if (!Object.prototype.hasOwnProperty.call(parent, lastToken)) {
    throw new JsonPatchError(`Target property "${lastToken}" does not exist`, opIndex);
  }
  return parent[lastToken];
}

function addValueAtPointer(
  root: unknown,
  pointer: string,
  value: unknown,
  opIndex: number
): unknown {
  const clonedValue = structuredClone(value);
  const tokens = parseJsonPointer(pointer, opIndex);
  if (tokens.length === 0) {
    return clonedValue;
  }

  const { parent, lastToken } = resolveParentContainer(root, tokens, opIndex);
  if (Array.isArray(parent)) {
    const idx = parseArrayIndex(lastToken, parent.length, true, opIndex);
    parent.splice(idx, 0, clonedValue);
  } else {
    if (lastToken === "__proto__" || lastToken === "constructor" || lastToken === "prototype") {
      throw new JsonPatchError(`Unsafe property key "${lastToken}"`, opIndex);
    }
    parent[lastToken] = clonedValue;
  }
  return root;
}

function removeValueAtPointer(root: unknown, pointer: string, opIndex: number): unknown {
  const tokens = parseJsonPointer(pointer, opIndex);
  if (tokens.length === 0) {
    throw new JsonPatchError("Cannot remove the root scene graph document", opIndex);
  }

  const { parent, lastToken } = resolveParentContainer(root, tokens, opIndex);
  if (Array.isArray(parent)) {
    const idx = parseArrayIndex(lastToken, parent.length, false, opIndex);
    const [removed] = parent.splice(idx, 1);
    return removed;
  }

  if (!Object.prototype.hasOwnProperty.call(parent, lastToken)) {
    throw new JsonPatchError(
      `Cannot remove nonexistent property "${lastToken}"`,
      opIndex
    );
  }
  const removed = parent[lastToken];
  delete parent[lastToken];
  return removed;
}

function replaceValueAtPointer(
  root: unknown,
  pointer: string,
  value: unknown,
  opIndex: number
): unknown {
  const clonedValue = structuredClone(value);
  const tokens = parseJsonPointer(pointer, opIndex);
  if (tokens.length === 0) {
    return clonedValue;
  }

  const { parent, lastToken } = resolveParentContainer(root, tokens, opIndex);
  if (Array.isArray(parent)) {
    const idx = parseArrayIndex(lastToken, parent.length, false, opIndex);
    parent[idx] = clonedValue;
    return root;
  }

  if (!Object.prototype.hasOwnProperty.call(parent, lastToken)) {
    throw new JsonPatchError(
      `Cannot replace nonexistent property "${lastToken}"`,
      opIndex
    );
  }
  parent[lastToken] = clonedValue;
  return root;
}

/**
 * Pure, atomic RFC 6902 JSON Patch engine for `UniversalDiagramSceneGraph`.
 *
 * Clones the input scene graph, applies all operations sequentially, and validates
 * the resulting document against both `udsg.schema.json` (Ajv Draft 2020-12) and
 * full `EntityID` referential integrity. If any operation, schema rule, or reference
 * check fails, throws an error and leaves the input `sceneGraph` completely untouched.
 */
export function applySceneGraphPatch(
  sceneGraph: UniversalDiagramSceneGraph,
  patch: readonly JsonPatchOperation[]
): UniversalDiagramSceneGraph {
  let doc: unknown = structuredClone(sceneGraph);

  patch.forEach((operation, index) => {
    switch (operation.op) {
      case "add": {
        doc = addValueAtPointer(doc, operation.path, operation.value, index);
        break;
      }
      case "remove": {
        removeValueAtPointer(doc, operation.path, index);
        break;
      }
      case "replace": {
        doc = replaceValueAtPointer(doc, operation.path, operation.value, index);
        break;
      }
      case "move": {
        if (operation.from === operation.path) {
          getValueAtPointer(doc, operation.from, index);
          break;
        }
        if (
          operation.from !== "" &&
          operation.path.startsWith(`${operation.from}/`)
        ) {
          throw new JsonPatchError(
            `Cannot move "${operation.from}" into a child of itself ("${operation.path}")`,
            index
          );
        }
        const movedValue = removeValueAtPointer(doc, operation.from, index);
        doc = addValueAtPointer(doc, operation.path, movedValue, index);
        break;
      }
      case "copy": {
        const copiedValue = getValueAtPointer(doc, operation.from, index);
        doc = addValueAtPointer(doc, operation.path, copiedValue, index);
        break;
      }
      case "test": {
        const currentValue = getValueAtPointer(doc, operation.path, index);
        if (!deepEqual(currentValue, operation.value)) {
          throw new JsonPatchError(
            `Test operation failed at path "${operation.path}"`,
            index
          );
        }
        break;
      }
      default: {
        const unknownOp = (operation as { op?: unknown }).op;
        throw new JsonPatchError(`Unsupported JSON Patch op "${String(unknownOp)}"`, index);
      }
    }
  });

  // 1. Validate against udsg.schema.json
  const schemaValidation = validateSceneGraph(doc);
  if (!schemaValidation.valid) {
    throw new Error(
      `[UDSG PatchEngine] Patched scene graph failed schema validation: ${schemaValidation.message}`
    );
  }

  // 2. Validate full EntityID referential integrity
  assertReferentialIntegrity(schemaValidation.data);

  return schemaValidation.data;
}
