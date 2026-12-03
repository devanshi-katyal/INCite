import { createHash } from "node:crypto";

export function sha256(input: string): string {
  return createHash("sha256").update(input, "utf8").digest("hex");
}

function normalizeForJson(value: unknown): unknown {
  if (value === null || typeof value !== "object") {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => normalizeForJson(item));
  }
  const sorted: Record<string, unknown> = {};
  const entries = Object.entries(value as Record<string, unknown>).sort(
    ([a], [b]) => (a < b ? -1 : a > b ? 1 : 0),
  );
  for (const [k, v] of entries) {
    if (v !== undefined) {
      sorted[k] = normalizeForJson(v);
    }
  }
  return sorted;
}

export function stableStringify(value: unknown): string {
  return JSON.stringify(normalizeForJson(value));
}

