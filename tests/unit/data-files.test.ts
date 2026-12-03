import { describe, expect, it } from "vitest";
import { z } from "zod";

import baseSynonymsRaw from "@/lib/data/base-synonyms.json";
import { CONCERN_LABELS, DERM_NUDGE_CONCERNS } from "@/lib/data/concerns";
import {
  EVIDENCE_LABEL,
  FIT_LABEL,
  SKIN_TYPE_TEXT,
  STUDY_TYPE_LABEL,
  VERDICT_TEXT,
} from "@/lib/data/copy";
import curatedActivesRaw from "@/lib/data/curated-actives.json";
import flaggedIngredientsRaw from "@/lib/data/flagged-ingredients.json";
import glossaryRaw from "@/lib/data/glossary.json";
import routineRulesRaw from "@/lib/data/routine-rules.json";
import {
  ActiveClass,
  CitationLevel,
  Concern,
  ConcernFitLevel,
  EvidenceLevel,
  IngredientRole,
  ProductReport,
  RiskSeverity,
  RoutineIssueKind,
  RoutineReport,
  SkinType,
  Slot,
  Verdict,
} from "@/lib/schemas";

const CuratedActiveSchema = z.object({
  canonical: z.string().min(1),
  displayName: z.string().min(1),
  synonyms: z.array(z.string().min(1)),
  activeClass: ActiveClass,
  pubmedTerms: z.array(z.string().min(1)).min(1),
});

const FlaggedRoleSchema = z.enum([
  "fragrance",
  "fragrance_allergen",
  "essential_oil",
  "drying_alcohol",
  "preservative",
]);

const FlaggedIngredientSchema = z.object({
  canonical: z.string().min(1),
  displayName: z.string().min(1),
  synonyms: z.array(z.string().min(1)),
  role: FlaggedRoleSchema,
  pubmedTerms: z.array(z.string().min(1)).min(1),
});

const BaseSynonymsSchema = z.record(
  z.string().min(1),
  z.object({
    canonical: z.string().min(1),
    role: IngredientRole,
  }),
);

const RoutineRuleSchema = z.discriminatedUnion("type", [
  z.object({
    id: z.string().min(1),
    kind: RoutineIssueKind,
    severity: RiskSeverity,
    type: z.literal("missing_in_slot"),
    params: z.object({ activeClass: ActiveClass, slot: Slot }),
    message: z.string().min(1),
    pubmedQuery: z.string().trim().min(1),
    pmids: z.array(z.never()).length(0),
  }),
  z.object({
    id: z.string().min(1),
    kind: RoutineIssueKind,
    severity: RiskSeverity,
    type: z.literal("same_slot_pair"),
    params: z.object({
      a: z.array(ActiveClass).min(1),
      b: z.array(ActiveClass).min(1),
    }),
    message: z.string().min(1),
    pubmedQuery: z.string().trim().min(1),
    pmids: z.array(z.never()).length(0),
  }),
  z.object({
    id: z.string().min(1),
    kind: RoutineIssueKind,
    severity: RiskSeverity,
    type: z.literal("duplicate_class"),
    params: z.object({
      activeClass: ActiveClass,
      minCount: z.number().int().min(2),
    }),
    message: z.string().min(1),
    pubmedQuery: z.string().trim().min(1),
    pmids: z.array(z.never()).length(0),
  }),
  z.object({
    id: z.string().min(1),
    kind: RoutineIssueKind,
    severity: RiskSeverity,
    type: z.literal("profile_class"),
    params: z.object({
      profile: z.literal("pregnant_or_breastfeeding"),
      activeClass: z.array(ActiveClass).min(1),
    }),
    message: z.string().min(1),
    pubmedQuery: z.string().trim().min(1),
    pmids: z.array(z.never()).length(0),
  }),
  z.object({
    id: z.string().min(1),
    kind: RoutineIssueKind,
    severity: RiskSeverity,
    type: z.literal("weekly_exfoliation"),
    params: z.object({
      classes: z.array(ActiveClass).min(1),
      maxPerWeekSensitive: z.number().positive(),
      maxPerWeek: z.number().positive(),
    }),
    message: z.string().min(1),
    pubmedQuery: z.string().trim().min(1),
    pmids: z.array(z.never()).length(0),
  }),
  z.object({
    id: z.string().min(1),
    kind: RoutineIssueKind,
    severity: RiskSeverity,
    type: z.literal("pair_present"),
    params: z.object({
      a: z.array(ActiveClass).min(1),
      b: z.array(ActiveClass).min(1),
    }),
    message: z.string().min(1),
    pubmedQuery: z.string().trim().min(1),
    pmids: z.array(z.never()).length(0),
  }),
]);

const GlossarySchema = z.record(z.string().min(1), z.string().min(1));

const EXPECTED_GLOSSARY_TERMS = [
  "retinoid",
  "exfoliant",
  "AHA",
  "BHA",
  "PHA",
  "humectant",
  "emollient",
  "occlusive",
  "skin barrier",
  "antioxidant",
  "broad-spectrum",
  "SPF",
  "comedogenic",
  "fragrance allergen",
  "essential oil",
  "placebo",
  "randomized controlled trial",
  "meta-analysis",
  "in vitro",
  "INCI",
  "concentration",
  "pH",
  "purging",
  "patch test",
  "peptide",
] as const;

describe("data files and domain schemas", () => {
  it("validates curated-actives.json with Zod", () => {
    const parsed = z.array(CuratedActiveSchema).parse(curatedActivesRaw);
    expect(parsed).toHaveLength(60);
  });

  it("validates flagged-ingredients.json with Zod", () => {
    const parsed = z
      .array(FlaggedIngredientSchema)
      .parse(flaggedIngredientsRaw);
    expect(parsed).toHaveLength(30);
    for (const item of parsed) {
      expect(IngredientRole.safeParse(item.role).success).toBe(true);
    }
  });

  it("validates base-synonyms.json with Zod", () => {
    const parsed = BaseSynonymsSchema.parse(baseSynonymsRaw);
    expect(Object.keys(parsed)).toHaveLength(29);
  });

  it("has no duplicate canonical names or synonyms across ingredient data files", () => {
    const actives = z.array(CuratedActiveSchema).parse(curatedActivesRaw);
    const flagged = z
      .array(FlaggedIngredientSchema)
      .parse(flaggedIngredientsRaw);
    const base = BaseSynonymsSchema.parse(baseSynonymsRaw);

    const activeCanonicals = new Set<string>();
    const flaggedCanonicals = new Set<string>();
    const baseCanonicals = new Set<string>();
    const allLookupKeys = new Set<string>();

    const registerKey = (key: string) => {
      const normalized = key.toLowerCase();
      expect(allLookupKeys.has(normalized)).toBe(false);
      allLookupKeys.add(normalized);
    };

    for (const item of actives) {
      const canonical = item.canonical.toLowerCase();
      expect(activeCanonicals.has(canonical)).toBe(false);
      activeCanonicals.add(canonical);
      registerKey(canonical);
      for (const syn of item.synonyms) {
        registerKey(syn);
      }
    }

    for (const item of flagged) {
      const canonical = item.canonical.toLowerCase();
      expect(flaggedCanonicals.has(canonical)).toBe(false);
      expect(activeCanonicals.has(canonical)).toBe(false);
      flaggedCanonicals.add(canonical);
      registerKey(canonical);
      for (const syn of item.synonyms) {
        registerKey(syn);
      }
    }

    for (const [variant, entry] of Object.entries(base)) {
      const canonical = entry.canonical.toLowerCase();
      expect(activeCanonicals.has(canonical)).toBe(false);
      expect(flaggedCanonicals.has(canonical)).toBe(false);
      baseCanonicals.add(canonical);
      registerKey(variant);
    }

    expect(baseCanonicals.size).toBeGreaterThan(0);
  });

  it("validates routine-rules.json with non-empty pubmedQuery and empty pmids", () => {
    const rules = z.array(RoutineRuleSchema).parse(routineRulesRaw);
    expect(rules).toHaveLength(10);

    const ids = new Set(rules.map((r) => r.id));
    expect(ids.size).toBe(rules.length);
  });

  it("validates glossary.json has exact terms and <= 20-word one-sentence definitions", () => {
    const glossary = GlossarySchema.parse(glossaryRaw);
    const keys = Object.keys(glossary).sort();
    expect(keys).toEqual([...EXPECTED_GLOSSARY_TERMS].sort());

    for (const term of EXPECTED_GLOSSARY_TERMS) {
      const definition = glossary[term];
      expect(definition).toBeDefined();
      const words = definition!.trim().split(/\s+/);
      expect(words.length).toBeLessThanOrEqual(20);
      expect(definition!.trim().endsWith(".")).toBe(true);
      expect(definition!).not.toMatch(/\.\s+\S/);
    }
  });

  it("covers all enum keys in concerns.ts and copy.ts", () => {
    expect(Object.keys(CONCERN_LABELS).sort()).toEqual(
      [...Concern.options].sort(),
    );
    for (const c of DERM_NUDGE_CONCERNS) {
      expect(Concern.safeParse(c).success).toBe(true);
    }

    expect(Object.keys(VERDICT_TEXT).sort()).toEqual(
      [...Verdict.options].sort(),
    );
    expect(Object.keys(SKIN_TYPE_TEXT).sort()).toEqual(
      [...SkinType.options].sort(),
    );
    expect(Object.keys(FIT_LABEL).sort()).toEqual(
      [...ConcernFitLevel.options].sort(),
    );
    expect(Object.keys(EVIDENCE_LABEL).sort()).toEqual(
      [...EvidenceLevel.options].sort(),
    );
    expect(Object.keys(STUDY_TYPE_LABEL).sort()).toEqual(
      [...CitationLevel.options].sort(),
    );
  });

  it("reflects SPEC §4 resolutions in lib/schemas.ts", () => {
    expect(CitationLevel.options).toEqual(["A", "B", "C", "D"]);
    expect(EvidenceLevel.options).toEqual(["A", "B", "C", "D", "E"]);
    expect(ProductReport.shape.product.shape.source.options).toEqual([
      "obf",
      "web_search",
      "ocr",
      "user_edit",
    ]);
    expect(ProductReport.shape.mayContain).toBeDefined();
    expect(RoutineReport.shape.citations).toBeDefined();
  });
});
