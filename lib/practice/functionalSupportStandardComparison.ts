import { createHash } from "node:crypto";

const historicalDigests = new Set([
  "99beb6f833c61aab9792fc4dfebd93b21a5a37bd0bcad7f0daa5245a6b1b2d24",
  "58be8c553ea9d9984bdfc672daa1e19feab7c86daf73515f68fc5476b9ba6181",
]);

type PackageBlock = { id: string; title: string; block_type: string; definition: unknown };

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

const referenceKeys = new Set(["id", "questionId", "questionIds", "targetId", "prerequisiteQuestionIds"]);
const generatedQuestionId = /^practice_question_[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;

function canonicalize(value: unknown, ids: ReadonlyMap<string, string>, key = ""): unknown {
  if (Array.isArray(value)) return value.map((item) => canonicalize(item, ids, key));
  if (isRecord(value)) return Object.fromEntries(Object.keys(value).sort().map((name) =>
    [name, canonicalize(value[name], ids, name)]));
  if (typeof value === "string" && referenceKeys.has(key)) {
    return ids.get(value) ?? (value.startsWith("__primary_") ? `unmapped:${value}` : value);
  }
  return value;
}

export function digestFunctionalSupportUpdateState(value: unknown): string {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

export function functionalSupportPackageDigest(blocks: readonly PackageBlock[], practiceId: string): string | null {
  const prefix = `standard_functional-support_${practiceId}_`;
  const ids = new Map<string, string>();
  const rows = blocks.map(({ id, title, block_type, definition }) => ({ id, title, block_type, definition }))
    .sort((left, right) => left.id < right.id ? -1 : left.id > right.id ? 1 : 0);
  for (const [index, { id, definition }] of rows.entries()) {
    if (!id.startsWith(prefix) || !isRecord(definition) || !isRecord(definition.block) || definition.block.id !== id ||
      !Array.isArray(definition.questions)) return null;
    const primary = definition.questions[0];
    if (!isRecord(primary) || typeof primary.id !== "string" || !generatedQuestionId.test(primary.id) || ids.has(primary.id)) return null;
    ids.set(primary.id, `__primary_${index}`);
    ids.set(id, `standard_functional-support_reference_${id.slice(prefix.length)}`);
  }
  return digestFunctionalSupportUpdateState(canonicalize(rows, ids));
}

export function isHistoricalFunctionalSupportPackage(digest: string | null): boolean {
  return digest !== null && historicalDigests.has(digest);
}