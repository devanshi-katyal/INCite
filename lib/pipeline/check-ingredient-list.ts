import { normalizeInci } from "@/lib/inci/normalize-inci";
import { parseInci } from "@/lib/inci/parse-inci";
import { buildLookup, type InciLookup } from "@/lib/inci/synonyms";
import type { ProductConfidence } from "@/lib/db/queries";

let defaultLookup: InciLookup | null = null;

function getDefaultLookup(): InciLookup {
  if (!defaultLookup) {
    defaultLookup = buildLookup();
  }
  return defaultLookup;
}

export function checkIngredientList(
  inciRaw: string,
  options?: {
    brand?: string | null;
    sourceDomains?: string[];
    lookup?: InciLookup;
  },
): ProductConfidence {
  const { tokens } = parseInci(inciRaw);
  const total = tokens.length;

  if (total < 4 || total > 80) {
    return "low";
  }

  const lookup = options?.lookup ?? getDefaultLookup();
  const parsed = normalizeInci(tokens, lookup);
  const duplicates = total - parsed.length;

  if (duplicates > 2) {
    return "low";
  }

  const matchedCount = parsed.filter((ing) => ing.matched).length;
  const matchRate = parsed.length === 0 ? 0 : matchedCount / parsed.length;

  if (matchRate < 0.6) {
    return "low";
  }

  const domains = (options?.sourceDomains ?? [])
    .map((d) => d.toLowerCase().trim())
    .filter(Boolean);
  const distinctDomains = new Set(domains);
  const brandNeedle = (options?.brand ?? "").toLowerCase().replace(/\s+/g, "");
  const brandDomainMatch =
    brandNeedle.length > 0 &&
    domains.some((domain) => domain.includes(brandNeedle));

  if (matchRate >= 0.8 && (brandDomainMatch || distinctDomains.size >= 2)) {
    return "high";
  }

  return "medium";
}

