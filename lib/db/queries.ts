import "server-only";

import { and, desc, eq, gte, inArray, sql } from "drizzle-orm";

import { db } from "@/lib/db/client";
import {
  analyses,
  citations,
  ingredientClaims,
  ingredients,
  products,
  rateLimits,
  ruleCitations,
} from "@/lib/db/schema";
import { slugify } from "@/lib/text/slug";

export type ProductRow = typeof products.$inferSelect;
export type IngredientRow = typeof ingredients.$inferSelect;
export type CitationRow = typeof citations.$inferSelect;
export type IngredientClaimRow = typeof ingredientClaims.$inferSelect;
export type AnalysisRow = typeof analyses.$inferSelect;
export type RuleCitationRow = typeof ruleCitations.$inferSelect;

export type ProductSource = "obf" | "web_search" | "ocr" | "user_edit";
export type ProductConfidence = "high" | "medium" | "low";

const CONFIDENCE_RANK: Record<ProductConfidence, number> = {
  low: 1,
  medium: 2,
  high: 3,
};

export function shouldOverwriteProduct(
  existingConfidence: ProductConfidence,
  nextConfidence: ProductConfidence,
): boolean {
  return CONFIDENCE_RANK[nextConfidence] >= CONFIDENCE_RANK[existingConfidence];
}

export function buildProductKey(
  brand: string | null | undefined,
  name: string,
  overrideKey?: string,
): string {
  if (overrideKey) {
    return overrideKey;
  }
  const combined = [brand?.trim(), name.trim()].filter(Boolean).join(" ");
  return slugify(combined);
}

export async function findProductByBarcode(
  barcode: string,
): Promise<ProductRow | null> {
  const rows = await db
    .select()
    .from(products)
    .where(eq(products.barcode, barcode))
    .limit(1);
  return rows[0] ?? null;
}

export async function searchProductsByText(
  query: string,
  limit = 5,
): Promise<Array<ProductRow & { sim: number }>> {
  const simExpr = sql<number>`similarity(coalesce(${products.brand}, '') || ' ' || ${products.name}, ${query})`;
  const rows = await db
    .select({
      id: products.id,
      productKey: products.productKey,
      brand: products.brand,
      name: products.name,
      barcode: products.barcode,
      imageUrl: products.imageUrl,
      inciRaw: products.inciRaw,
      source: products.source,
      sourceUrls: products.sourceUrls,
      sourceDomains: products.sourceDomains,
      confidence: products.confidence,
      confirmedCount: products.confirmedCount,
      createdAt: products.createdAt,
      updatedAt: products.updatedAt,
      sim: simExpr,
    })
    .from(products)
    .where(sql`${simExpr} > 0.3`)
    .orderBy(desc(simExpr))
    .limit(limit);

  return rows.map((row) => ({ ...row, sim: Number(row.sim) }));
}

export async function getProduct(id: string): Promise<ProductRow | null> {
  const rows = await db
    .select()
    .from(products)
    .where(eq(products.id, id))
    .limit(1);
  return rows[0] ?? null;
}

export interface UpsertProductInput {
  productKey?: string;
  brand: string | null;
  name: string;
  barcode?: string | null;
  imageUrl?: string | null;
  inciRaw: string;
  source: ProductSource;
  sourceUrls?: string[];
  sourceDomains?: string[];
  confidence: ProductConfidence;
}

function asProductConfidence(value: string): ProductConfidence {
  if (value === "high" || value === "medium" || value === "low") {
    return value;
  }
  return "low";
}

export async function upsertProduct(
  input: UpsertProductInput,
): Promise<ProductRow> {
  const productKey = buildProductKey(input.brand, input.name, input.productKey);
  const sourceUrls = input.sourceUrls ?? [];
  const sourceDomains = input.sourceDomains ?? [];

  return db.transaction(async (tx) => {
    const existingRows = await tx
      .select()
      .from(products)
      .where(eq(products.productKey, productKey))
      .limit(1);

    const existing = existingRows[0];
    if (!existing) {
      const inserted = await tx
        .insert(products)
        .values({
          productKey,
          brand: input.brand,
          name: input.name,
          barcode: input.barcode ?? null,
          imageUrl: input.imageUrl ?? null,
          inciRaw: input.inciRaw,
          source: input.source,
          sourceUrls,
          sourceDomains,
          confidence: input.confidence,
        })
        .returning();

      const row = inserted[0];
      if (!row) {
        throw new Error("Failed to insert product");
      }
      return row;
    }

    const oldConfidence = asProductConfidence(existing.confidence);
    if (!shouldOverwriteProduct(oldConfidence, input.confidence)) {
      return existing;
    }

    const updated = await tx
      .update(products)
      .set({
        inciRaw: input.inciRaw,
        source: input.source,
        sourceUrls,
        sourceDomains,
        confidence: input.confidence,
        imageUrl: input.imageUrl ?? existing.imageUrl,
        barcode: input.barcode ?? existing.barcode,
        updatedAt: new Date(),
      })
      .where(eq(products.id, existing.id))
      .returning();

    const row = updated[0];
    if (!row) {
      throw new Error("Failed to update product");
    }
    return row;
  });
}

export async function updateProductInci(
  id: string,
  inciRaw: string,
): Promise<ProductRow | null> {
  const updated = await db
    .update(products)
    .set({
      inciRaw,
      source: "user_edit",
      sourceDomains: [],
      confidence: "high",
      updatedAt: new Date(),
    })
    .where(eq(products.id, id))
    .returning();

  return updated[0] ?? null;
}

export async function incrementConfirmed(id: string): Promise<void> {
  await db
    .update(products)
    .set({
      confirmedCount: sql`${products.confirmedCount} + 1`,
      updatedAt: new Date(),
    })
    .where(eq(products.id, id));
}

export async function getIngredientsByCanonical(
  names: string[],
): Promise<IngredientRow[]> {
  if (names.length === 0) {
    return [];
  }
  const normalized = names.map((n) => n.toLowerCase().trim()).filter(Boolean);
  if (normalized.length === 0) {
    return [];
  }
  return db
    .select()
    .from(ingredients)
    .where(inArray(ingredients.canonical, normalized));
}

export async function getAllIngredientNames(): Promise<
  Array<{ canonical: string; synonyms: string[] }>
> {
  return db
    .select({
      canonical: ingredients.canonical,
      synonyms: ingredients.synonyms,
    })
    .from(ingredients);
}

export interface ClaimWithCitation {
  claim: IngredientClaimRow;
  citation: CitationRow;
}

export async function getClaimsForIngredients(
  ingredientIds: string[],
): Promise<ClaimWithCitation[]> {
  if (ingredientIds.length === 0) {
    return [];
  }

  return db
    .select({
      claim: ingredientClaims,
      citation: citations,
    })
    .from(ingredientClaims)
    .innerJoin(citations, eq(ingredientClaims.citationId, citations.id))
    .where(inArray(ingredientClaims.ingredientId, ingredientIds));
}

export interface CitationInsertInput {
  pmid: string;
  doi: string | null;
  title: string;
  journal: string;
  year: number | null;
  publicationTypes: string[];
  abstract: string;
}

export interface ClaimInsertInput {
  pmid: string;
  concern: string;
  effect: string;
  claimText: string;
  plainText: string;
  sampleSize: number | null;
  concentration: string | null;
  durationWeeks: number | null;
  population: string;
  evidenceLevel: string;
}

export async function saveResearch(
  ingredientId: string,
  citationInputs: CitationInsertInput[],
  claimInputs: ClaimInsertInput[],
): Promise<void> {
  await db.transaction(async (tx) => {
    const pmidToId = new Map<string, string>();

    for (const cit of citationInputs) {
      const rows = await tx
        .insert(citations)
        .values({
          pmid: cit.pmid,
          doi: cit.doi,
          title: cit.title,
          journal: cit.journal,
          year: cit.year,
          publicationTypes: cit.publicationTypes,
          abstract: cit.abstract,
        })
        .onConflictDoUpdate({
          target: citations.pmid,
          set: {
            doi: cit.doi,
            title: cit.title,
            journal: cit.journal,
            year: cit.year,
            publicationTypes: cit.publicationTypes,
            abstract: cit.abstract,
          },
        })
        .returning({ id: citations.id, pmid: citations.pmid });

      const saved = rows[0];
      if (saved) {
        pmidToId.set(saved.pmid, saved.id);
      }
    }

    await tx
      .delete(ingredientClaims)
      .where(eq(ingredientClaims.ingredientId, ingredientId));

    const claimValues = claimInputs
      .map((claim) => {
        const citationId = pmidToId.get(claim.pmid);
        if (!citationId) return null;
        return {
          ingredientId,
          citationId,
          concern: claim.concern,
          effect: claim.effect,
          claimText: claim.claimText,
          plainText: claim.plainText,
          sampleSize: claim.sampleSize,
          concentration: claim.concentration,
          durationWeeks: claim.durationWeeks,
          population: claim.population,
          evidenceLevel: claim.evidenceLevel,
        };
      })
      .filter((v): v is NonNullable<typeof v> => v !== null);

    if (claimValues.length > 0) {
      await tx.insert(ingredientClaims).values(claimValues);
    }

    await tx
      .update(ingredients)
      .set({ lastResearchedAt: new Date() })
      .where(eq(ingredients.id, ingredientId));
  });
}

export async function findCachedAnalysis(
  kind: "product" | "routine",
  inputHash: string,
  profileHash: string,
  maxAgeDays = 30,
): Promise<AnalysisRow | null> {
  const cutoff = new Date(Date.now() - maxAgeDays * 24 * 60 * 60 * 1000);
  const rows = await db
    .select()
    .from(analyses)
    .where(
      and(
        eq(analyses.kind, kind),
        eq(analyses.inputHash, inputHash),
        eq(analyses.profileHash, profileHash),
        gte(analyses.createdAt, cutoff),
      ),
    )
    .orderBy(desc(analyses.createdAt))
    .limit(1);

  return rows[0] ?? null;
}

export interface SaveAnalysisInput {
  kind: "product" | "routine";
  productId?: string | null;
  profileHash: string;
  inputHash: string;
  report: unknown;
  model: string;
}

export async function saveAnalysis(input: SaveAnalysisInput): Promise<string> {
  const rows = await db
    .insert(analyses)
    .values({
      kind: input.kind,
      productId: input.productId ?? null,
      profileHash: input.profileHash,
      inputHash: input.inputHash,
      report: input.report,
      model: input.model,
    })
    .returning({ id: analyses.id });

  const row = rows[0];
  if (!row) {
    throw new Error("Failed to save analysis");
  }
  return row.id;
}

export async function getAnalysis(id: string): Promise<AnalysisRow | null> {
  const rows = await db
    .select()
    .from(analyses)
    .where(eq(analyses.id, id))
    .limit(1);
  return rows[0] ?? null;
}

export async function incrementRateLimit(
  ipHash: string,
  day = new Date().toISOString().slice(0, 10),
): Promise<number> {
  const rows = await db
    .insert(rateLimits)
    .values({
      ipHash,
      day,
      count: 1,
    })
    .onConflictDoUpdate({
      target: [rateLimits.ipHash, rateLimits.day],
      set: {
        count: sql`${rateLimits.count} + 1`,
      },
    })
    .returning({ count: rateLimits.count });

  return rows[0]?.count ?? 1;
}

export interface RuleCitationWithArticle {
  ruleCitation: RuleCitationRow;
  citation: CitationRow | null;
}

export async function getRuleCitations(
  ruleId: string,
  maxAgeDays = 180,
): Promise<RuleCitationWithArticle[]> {
  const cutoff = new Date(Date.now() - maxAgeDays * 24 * 60 * 60 * 1000);
  return db
    .select({
      ruleCitation: ruleCitations,
      citation: citations,
    })
    .from(ruleCitations)
    .leftJoin(citations, eq(ruleCitations.citationId, citations.id))
    .where(
      and(
        eq(ruleCitations.ruleId, ruleId),
        gte(ruleCitations.researchedAt, cutoff),
      ),
    );
}

export interface SaveRuleCitationItem {
  citation: CitationInsertInput;
  supports: "yes" | "partly";
  quote: string;
}

export async function saveRuleCitations(
  ruleId: string,
  items: SaveRuleCitationItem[],
): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.delete(ruleCitations).where(eq(ruleCitations.ruleId, ruleId));

    const now = new Date();
    if (items.length === 0) {
      await tx.insert(ruleCitations).values({
        ruleId,
        citationId: null,
        supports: null,
        quote: null,
        researchedAt: now,
      });
      return;
    }

    for (const item of items) {
      const cit = item.citation;
      const savedRows = await tx
        .insert(citations)
        .values({
          pmid: cit.pmid,
          doi: cit.doi,
          title: cit.title,
          journal: cit.journal,
          year: cit.year,
          publicationTypes: cit.publicationTypes,
          abstract: cit.abstract,
        })
        .onConflictDoUpdate({
          target: citations.pmid,
          set: {
            doi: cit.doi,
            title: cit.title,
            journal: cit.journal,
            year: cit.year,
            publicationTypes: cit.publicationTypes,
            abstract: cit.abstract,
          },
        })
        .returning({ id: citations.id });

      const citationId = savedRows[0]?.id;
      if (!citationId) continue;

      await tx.insert(ruleCitations).values({
        ruleId,
        citationId,
        supports: item.supports,
        quote: item.quote,
        researchedAt: now,
      });
    }
  });
}

export interface EnsureIngredientInput {
  canonical: string;
  displayName: string;
  slug: string;
  synonyms: string[];
  role: string;
  activeClass: string | null;
  isCuratedActive: boolean;
  isFlagged: boolean;
  pubmedTerms: string[];
}

export async function ensureIngredientsExist(
  items: EnsureIngredientInput[],
): Promise<void> {
  if (items.length === 0) {
    return;
  }

  await db
    .insert(ingredients)
    .values(
      items.map((item) => ({
        canonical: item.canonical.toLowerCase().trim(),
        displayName: item.displayName,
        slug: item.slug,
        synonyms: item.synonyms,
        role: item.role,
        activeClass: item.activeClass,
        isCuratedActive: item.isCuratedActive,
        isFlagged: item.isFlagged,
        pubmedTerms: item.pubmedTerms,
      })),
    )
    .onConflictDoNothing({ target: ingredients.canonical });
}
