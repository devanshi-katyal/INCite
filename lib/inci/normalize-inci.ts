import { distance } from "fastest-levenshtein";

import { classifyIngredient } from "@/lib/inci/classify-ingredient";
import type { RawToken } from "@/lib/inci/parse-inci";
import type { InciLookup } from "@/lib/inci/synonyms";
import type { ParsedIngredient } from "@/lib/schemas";
import { slugify } from "@/lib/text/slug";

function toTitleCase(input: string): string {
  return input
    .toLowerCase()
    .replace(/(^|[\s/-])([a-z])/g, (match, sep: string, char: string) => {
      void match;
      return `${sep}${char.toUpperCase()}`;
    });
}

function normalizeKey(raw: string): string {
  return raw
    .toLowerCase()
    .trim()
    .replace(/\s+/g, " ")
    .replace(/\(\s+/g, "(")
    .replace(/\s+\)/g, ")");
}

function resolveKey(
  key: string,
  lookup: InciLookup,
): { canonical: string; matched: boolean } {
  const exact = lookup.keyToCanonical.get(key);
  if (exact !== undefined) {
    return { canonical: exact, matched: true };
  }

  if (key.includes("/")) {
    const parts = key
      .split("/")
      .map((part) => part.trim())
      .filter(Boolean);
    for (const part of parts) {
      const hit = lookup.keyToCanonical.get(part);
      if (hit !== undefined) {
        return { canonical: hit, matched: true };
      }
    }
  }

  if (key.includes("(") && key.includes(")")) {
    const outside = key
      .replace(/\([^)]*\)/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (outside) {
      const outsideHit = lookup.keyToCanonical.get(outside);
      if (outsideHit !== undefined) {
        return { canonical: outsideHit, matched: true };
      }
    }

    const insideMatches = key.matchAll(/\(([^)]*)\)/g);
    for (const match of insideMatches) {
      const inside = match[1]?.trim();
      if (inside) {
        const insideHit = lookup.keyToCanonical.get(inside);
        if (insideHit !== undefined) {
          return { canonical: insideHit, matched: true };
        }
      }
    }
  }

  if (key.length >= 8) {
    let bestKey: string | null = null;
    let bestDist = 3;

    for (const candidate of lookup.allKeys) {
      if (Math.abs(candidate.length - key.length) > 2) {
        continue;
      }
      const dist = distance(key, candidate);
      if (dist <= 2 && dist < bestDist) {
        bestDist = dist;
        bestKey = candidate;
      }
    }

    if (bestKey !== null) {
      const canonical = lookup.keyToCanonical.get(bestKey);
      if (canonical !== undefined) {
        return { canonical, matched: true };
      }
    }
  }

  return { canonical: key, matched: false };
}

export function normalizeInci(
  tokens: RawToken[],
  lookup: InciLookup,
  cosingByCanonical?: Map<string, string[]>,
): ParsedIngredient[] {
  const seenCanonicals = new Set<string>();
  const results: ParsedIngredient[] = [];

  for (const token of tokens) {
    const key = normalizeKey(token.raw);
    if (!key) continue;

    const { canonical, matched } = resolveKey(key, lookup);
    if (seenCanonicals.has(canonical)) {
      continue;
    }
    seenCanonicals.add(canonical);

    const displayName =
      lookup.canonicalToDisplayName.get(canonical) ?? toTitleCase(token.raw);
    const classification = classifyIngredient(canonical, {
      cosingFunctions: cosingByCanonical?.get(canonical),
    });

    results.push({
      position: token.position,
      raw: token.raw,
      canonical,
      displayName,
      slug: slugify(canonical),
      role: classification.role,
      activeClass: classification.activeClass,
      isCuratedActive: classification.isCuratedActive,
      isFlagged: classification.isFlagged,
      matched,
      notes: token.notes,
    });
  }

  return results;
}
