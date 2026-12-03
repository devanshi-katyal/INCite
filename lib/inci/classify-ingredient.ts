import { z } from "zod";

import baseSynonymsJson from "@/lib/data/base-synonyms.json";
import curatedActivesJson from "@/lib/data/curated-actives.json";
import flaggedIngredientsJson from "@/lib/data/flagged-ingredients.json";
import { ActiveClass, IngredientRole } from "@/lib/schemas";

export interface ClassificationResult {
  role: IngredientRole;
  activeClass: ActiveClass | null;
  isCuratedActive: boolean;
  isFlagged: boolean;
}

const curatedMap = new Map<string, ActiveClass>(
  curatedActivesJson.map((item) => [
    item.canonical.toLowerCase(),
    ActiveClass.parse(item.activeClass),
  ]),
);

const flaggedMap = new Map<string, IngredientRole>(
  flaggedIngredientsJson.map((item) => [
    item.canonical.toLowerCase(),
    IngredientRole.parse(item.role),
  ]),
);

const baseRoleMap = new Map<string, IngredientRole>(
  Object.values(baseSynonymsJson).map((entry) => [
    entry.canonical.toLowerCase(),
    IngredientRole.parse(entry.role),
  ]),
);

const COSING_PRIORITY: ReadonlyArray<{
  patterns: string[];
  role: IngredientRole;
}> = [
  { patterns: ["UV FILTER", "UV ABSORBER"], role: "uv_filter" },
  { patterns: ["PRESERVATIVE"], role: "preservative" },
  { patterns: ["PERFUMING"], role: "fragrance" },
  { patterns: ["HUMECTANT"], role: "humectant" },
  { patterns: ["OCCLUSIVE", "FILM FORMING"], role: "occlusive" },
  { patterns: ["EMOLLIENT"], role: "emollient" },
  { patterns: ["SURFACTANT", "CLEANSING", "FOAMING"], role: "surfactant" },
  { patterns: ["EMULSIFYING"], role: "emulsifier" },
  { patterns: ["SOLVENT"], role: "solvent" },
  { patterns: ["VISCOSITY CONTROLLING", "GEL FORMING"], role: "thickener" },
  { patterns: ["BUFFERING", "PH ADJUSTER"], role: "ph_adjuster" },
  { patterns: ["COLORANT"], role: "colorant" },
];

const CosingCtxSchema = z.object({
  cosingFunctions: z.array(z.string()).optional(),
});

function mapCosingRole(cosingFunctions: string[]): IngredientRole {
  const upperFunctions = cosingFunctions.map((fn) => fn.toUpperCase());

  for (const rule of COSING_PRIORITY) {
    const matched = upperFunctions.some((fn) =>
      rule.patterns.some((pattern) => fn.includes(pattern)),
    );
    if (matched) {
      return rule.role;
    }
  }

  return "other";
}

function classifyByHeuristic(name: string): IngredientRole {
  if (name.endsWith(" oil") || name.endsWith(" butter")) {
    return "emollient";
  }
  if (name.includes(" extract")) {
    return "plant_extract";
  }
  if (
    name.includes("ci 7") ||
    name.includes("ci 1") ||
    name.startsWith("ci ")
  ) {
    return "colorant";
  }
  return "unknown";
}

export function classifyIngredient(
  canonical: string,
  ctx?: { cosingFunctions?: string[] },
): ClassificationResult {
  const key = canonical.toLowerCase().trim();

  const activeClass = curatedMap.get(key);
  if (activeClass !== undefined) {
    return {
      role: activeClass === "uv_filter" ? "uv_filter" : "active",
      activeClass,
      isCuratedActive: true,
      isFlagged: false,
    };
  }

  const flaggedRole = flaggedMap.get(key);
  if (flaggedRole !== undefined) {
    return {
      role: flaggedRole,
      activeClass: null,
      isCuratedActive: false,
      isFlagged: true,
    };
  }

  const baseRole = baseRoleMap.get(key);
  if (baseRole !== undefined) {
    return {
      role: baseRole,
      activeClass: null,
      isCuratedActive: false,
      isFlagged: false,
    };
  }

  const parsedCtx = ctx ? CosingCtxSchema.parse(ctx) : undefined;
  const cosing = parsedCtx?.cosingFunctions;
  if (cosing && cosing.length > 0) {
    return {
      role: mapCosingRole(cosing),
      activeClass: null,
      isCuratedActive: false,
      isFlagged: false,
    };
  }

  return {
    role: classifyByHeuristic(key),
    activeClass: null,
    isCuratedActive: false,
    isFlagged: false,
  };
}

