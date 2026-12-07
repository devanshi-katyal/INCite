import "server-only";

const UNSUPPORTED_KEYWORDS = new Set([
  "$schema",
  "additionalProperties",
  "maxLength",
  "minLength",
]);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function sanitizeSchema(node: unknown): unknown {
  if (Array.isArray(node)) {
    return node.map((item) => sanitizeSchema(item));
  }

  if (!isPlainObject(node)) {
    return node;
  }

  const out: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(node)) {
    if (UNSUPPORTED_KEYWORDS.has(key)) {
      continue;
    }

    if (key === "const") {
      out.enum = [value];
      continue;
    }

    if (key === "type" && Array.isArray(value)) {
      const nonNull = value.filter((item) => item !== "null");
      if (value.includes("null") && nonNull.length === 1) {
        out.type = nonNull[0];
        out.nullable = true;
      } else {
        out.type = nonNull[0] ?? "string";
      }
      continue;
    }

    if (key === "anyOf" && Array.isArray(value)) {
      const nonNullBranches = value.filter(
        (branch) => !(isPlainObject(branch) && branch.type === "null"),
      );
      const hasNullBranch = nonNullBranches.length < value.length;

      if (hasNullBranch && nonNullBranches.length === 1) {
        const sanitizedBranch = sanitizeSchema(nonNullBranches[0]);
        if (isPlainObject(sanitizedBranch)) {
          Object.assign(out, sanitizedBranch);
        }
        out.nullable = true;
        continue;
      }

      out.anyOf = nonNullBranches.map((branch) => sanitizeSchema(branch));
      if (hasNullBranch) {
        out.nullable = true;
      }
      continue;
    }

    out[key] = sanitizeSchema(value);
  }

  return out;
}

