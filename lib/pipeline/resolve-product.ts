import "server-only";

import { z } from "zod";

import {
  findProductByBarcode,
  getAllIngredientNames,
  getProduct,
  searchProductsByText,
  upsertProduct,
  type ProductConfidence,
  type ProductRow,
  type ProductSource,
} from "@/lib/db/queries";
import { AppError } from "@/lib/errors";
import { normalizeInci } from "@/lib/inci/normalize-inci";
import { parseInci } from "@/lib/inci/parse-inci";
import { buildLookup, type InciLookup } from "@/lib/inci/synonyms";
import type { LLMProvider } from "@/lib/llm/provider";
import { logWarn } from "@/lib/logger";
import { checkIngredientList } from "@/lib/pipeline/check-ingredient-list";
import {
  fetchObfByBarcode,
  searchObfByText,
} from "@/lib/sources/open-beauty-facts";
import { findIngredientsOnWeb } from "@/lib/sources/web-ingredient-search";

export const ResolveProductBody = z.union([
  z
    .object({
      query: z.string().trim().min(2).max(120),
      forceWebSearch: z.literal(true),
    })
    .strict(),
  z
    .object({
      query: z.string().trim().min(2).max(120),
    })
    .strict(),
  z
    .object({
      barcode: z
        .string()
        .trim()
        .regex(/^\d{8,14}$/),
    })
    .strict(),
  z
    .object({
      productId: z.string().uuid(),
    })
    .strict(),
]);

export type ResolveProductBody = z.infer<typeof ResolveProductBody>;

export interface ProductDTO {
  id: string;
  brand: string | null;
  name: string;
  imageUrl: string | null;
  inciRaw: string;
  ingredientsPreview: string[];
  ingredientCount: number;
  source: ProductSource;
  sourceDomains: string[];
  confidence: ProductConfidence;
}

export interface ProductCandidate {
  productId?: string;
  barcode?: string;
  brand: string | null;
  name: string;
  imageUrl: string | null;
}

export type ResolveProductResult =
  | { status: "found"; product: ProductDTO }
  | { status: "candidates"; candidates: ProductCandidate[] }
  | { status: "not_found" };

let cachedLookup: InciLookup | null = null;

export function resetResolveLookupCache(): void {
  cachedLookup = null;
}

export async function getResolveLookup(): Promise<InciLookup> {
  if (!cachedLookup) {
    const extraNames = await getAllIngredientNames();
    cachedLookup = buildLookup(extraNames);
  }
  return cachedLookup;
}

function asProductSource(value: string): ProductSource {
  if (
    value === "obf" ||
    value === "web_search" ||
    value === "ocr" ||
    value === "user_edit"
  ) {
    return value;
  }
  return "web_search";
}

function asProductConfidence(value: string): ProductConfidence {
  if (value === "high" || value === "medium" || value === "low") {
    return value;
  }
  return "medium";
}

export function toProductDTO(row: ProductRow, lookup: InciLookup): ProductDTO {
  const { tokens } = parseInci(row.inciRaw);
  const parsed = normalizeInci(tokens, lookup);

  return {
    id: row.id,
    brand: row.brand,
    name: row.name,
    imageUrl: row.imageUrl,
    inciRaw: row.inciRaw,
    ingredientsPreview: parsed.slice(0, 8).map((ing) => ing.displayName),
    ingredientCount: parsed.length,
    source: asProductSource(row.source),
    sourceDomains: row.sourceDomains,
    confidence: asProductConfidence(row.confidence),
  };
}

export async function resolveProduct(
  input: ResolveProductBody,
  deps: { llm: LLMProvider },
  options?: { onWebSearch?: () => Promise<void> },
): Promise<ResolveProductResult> {
  const lookup = await getResolveLookup();

  // Step 0: productId
  if ("productId" in input) {
    const existing = await getProduct(input.productId);
    if (!existing) {
      throw new AppError("NOT_FOUND", "Product not found");
    }
    return { status: "found", product: toProductDTO(existing, lookup) };
  }

  // Step 1: barcode
  if ("barcode" in input) {
    const existing = await findProductByBarcode(input.barcode);
    if (existing) {
      return { status: "found", product: toProductDTO(existing, lookup) };
    }

    const obfProduct = await fetchObfByBarcode(input.barcode);
    if (obfProduct) {
      const confidence = checkIngredientList(obfProduct.inciRaw, {
        brand: obfProduct.brand,
        sourceDomains: ["openbeautyfacts.org"],
        lookup,
      });
      const saved = await upsertProduct({
        brand: obfProduct.brand,
        name: obfProduct.name,
        barcode: obfProduct.barcode,
        imageUrl: obfProduct.imageUrl,
        inciRaw: obfProduct.inciRaw,
        source: "obf",
        sourceUrls: [obfProduct.sourceUrl],
        sourceDomains: ["openbeautyfacts.org"],
        confidence,
      });
      return { status: "found", product: toProductDTO(saved, lookup) };
    }

    return { status: "not_found" };
  }

  const query = input.query;
  const forceWebSearch =
    "forceWebSearch" in input && input.forceWebSearch === true;

  if (!forceWebSearch) {
    const candidates: ProductCandidate[] = [];
    const seenBarcodes = new Set<string>();

    // Step 2: DB trigram search
    const dbHits = await searchProductsByText(query, 5);
    const topDb = dbHits[0];
    const secondDb = dbHits[1];
    if (
      topDb &&
      topDb.sim >= 0.6 &&
      (!secondDb || topDb.sim - secondDb.sim >= 0.1)
    ) {
      return { status: "found", product: toProductDTO(topDb, lookup) };
    }

    for (const hit of dbHits) {
      if (hit.sim >= 0.3) {
        if (hit.barcode) {
          seenBarcodes.add(hit.barcode);
        }
        candidates.push({
          productId: hit.id,
          barcode: hit.barcode ?? undefined,
          brand: hit.brand,
          name: hit.name,
          imageUrl: hit.imageUrl,
        });
      }
    }

    // Step 3: OBF text search
    try {
      const obfHits = await searchObfByText(query);
      const topObf = obfHits[0];
      if (topObf && topObf.sim >= 0.6) {
        const confidence = checkIngredientList(topObf.inciRaw, {
          brand: topObf.brand,
          sourceDomains: ["openbeautyfacts.org"],
          lookup,
        });
        const saved = await upsertProduct({
          brand: topObf.brand,
          name: topObf.name,
          barcode: topObf.barcode,
          imageUrl: topObf.imageUrl,
          inciRaw: topObf.inciRaw,
          source: "obf",
          sourceUrls: [topObf.sourceUrl],
          sourceDomains: ["openbeautyfacts.org"],
          confidence,
        });
        return { status: "found", product: toProductDTO(saved, lookup) };
      }

      for (const hit of obfHits.slice(0, 5)) {
        if (seenBarcodes.has(hit.barcode)) continue;
        seenBarcodes.add(hit.barcode);
        candidates.push({
          barcode: hit.barcode,
          brand: hit.brand,
          name: hit.name,
          imageUrl: hit.imageUrl,
        });
      }
    } catch (err: unknown) {
      logWarn("OBF text search failed; continuing to next source", {
        error: err instanceof Error ? err.message : String(err),
      });
    }

    // Step 4: candidates
    if (candidates.length > 0) {
      return { status: "candidates", candidates: candidates.slice(0, 5) };
    }
  }

  // Step 5: grounded web search
  if (options?.onWebSearch) {
    await options.onWebSearch();
  }

  const webResult = await findIngredientsOnWeb(query, deps);
  if (!webResult) {
    return { status: "not_found" };
  }

  const sourceDomains = Array.from(
    new Set(webResult.sources.map((s) => s.domain).filter(Boolean)),
  );
  const confidence = checkIngredientList(webResult.inciRaw, {
    brand: webResult.brand,
    sourceDomains,
    lookup,
  });

  if (confidence === "high" || confidence === "medium") {
    const saved = await upsertProduct({
      brand: webResult.brand,
      name: webResult.name,
      inciRaw: webResult.inciRaw,
      source: "web_search",
      sourceUrls: webResult.sources.map((s) => s.uri),
      sourceDomains,
      confidence,
    });
    return { status: "found", product: toProductDTO(saved, lookup) };
  }

  // Step 6
  return { status: "not_found" };
}
