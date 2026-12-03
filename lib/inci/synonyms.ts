import baseSynonymsJson from "@/lib/data/base-synonyms.json";
import curatedActivesJson from "@/lib/data/curated-actives.json";
import flaggedIngredientsJson from "@/lib/data/flagged-ingredients.json";

export interface ExtraIngredientName {
  canonical: string;
  synonyms: string[];
}

export interface InciLookup {
  keyToCanonical: Map<string, string>;
  canonicalToDisplayName: Map<string, string>;
  allKeys: string[];
}

/**
 * Build an INCI lookup map from the static data files plus optional extra names.
 *
 * Usage note (Milestone 8+): pass rows from `getAllIngredientNames()` in `lib/db/queries.ts`
 * as `extraNames` so CosIng and dynamically researched ingredient names are normalized too.
 * Keep this module free of `lib/db` imports so client/unit-test consumers stay pure.
 */
export function buildLookup(
  extraNames: ExtraIngredientName[] = [],
): InciLookup {
  const keyToCanonical = new Map<string, string>();
  const canonicalToDisplayName = new Map<string, string>();

  for (const item of curatedActivesJson) {
    const canonical = item.canonical.toLowerCase();
    canonicalToDisplayName.set(canonical, item.displayName);
    keyToCanonical.set(canonical, canonical);
    for (const syn of item.synonyms) {
      const key = syn.toLowerCase();
      if (!keyToCanonical.has(key)) {
        keyToCanonical.set(key, canonical);
      }
    }
  }

  for (const item of flaggedIngredientsJson) {
    const canonical = item.canonical.toLowerCase();
    canonicalToDisplayName.set(canonical, item.displayName);
    if (!keyToCanonical.has(canonical)) {
      keyToCanonical.set(canonical, canonical);
    }
    for (const syn of item.synonyms) {
      const key = syn.toLowerCase();
      if (!keyToCanonical.has(key)) {
        keyToCanonical.set(key, canonical);
      }
    }
  }

  for (const [variant, entry] of Object.entries(baseSynonymsJson)) {
    const key = variant.toLowerCase();
    const canonical = entry.canonical.toLowerCase();
    if (!keyToCanonical.has(key)) {
      keyToCanonical.set(key, canonical);
    }
    if (!keyToCanonical.has(canonical)) {
      keyToCanonical.set(canonical, canonical);
    }
  }

  for (const extra of extraNames) {
    const canonical = extra.canonical.toLowerCase().trim();
    if (!canonical) continue;
    if (!keyToCanonical.has(canonical)) {
      keyToCanonical.set(canonical, canonical);
    }
    for (const syn of extra.synonyms) {
      const key = syn.toLowerCase().trim();
      if (key && !keyToCanonical.has(key)) {
        keyToCanonical.set(key, canonical);
      }
    }
  }

  return {
    keyToCanonical,
    canonicalToDisplayName,
    allKeys: Array.from(keyToCanonical.keys()),
  };
}
