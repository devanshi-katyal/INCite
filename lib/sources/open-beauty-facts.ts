import "server-only";

import { z } from "zod";

import { env } from "@/lib/env";
import { AppError } from "@/lib/errors";
import { tokenSetSimilarity } from "@/lib/text/similarity";

const OBF_TIMEOUT_MS = 10_000;

export interface ObfProduct {
  barcode: string;
  name: string;
  brand: string | null;
  inciRaw: string;
  imageUrl: string | null;
  sourceUrl: string;
}

const ObfRawProductSchema = z.object({
  code: z.string().optional(),
  product_name: z.string().optional(),
  brands: z.string().optional(),
  ingredients_text: z.string().optional(),
  ingredients_text_en: z.string().optional(),
  image_front_url: z.string().optional(),
});

const ObfBarcodeResponseSchema = z.object({
  status: z.number(),
  product: ObfRawProductSchema.optional(),
});

const ObfSearchResponseSchema = z.object({
  products: z.array(ObfRawProductSchema).default([]),
});

function filterObfImageUrl(raw: string | undefined): string | null {
  if (!raw || !raw.trim()) return null;
  try {
    const url = new URL(raw.trim());
    const host = url.hostname.toLowerCase();
    if (
      (url.protocol === "https:" || url.protocol === "http:") &&
      (host === "openbeautyfacts.org" || host.endsWith(".openbeautyfacts.org"))
    ) {
      return url.toString();
    }
  } catch {
    return null;
  }
  return null;
}

function parseBrand(brands: string | undefined): string | null {
  if (!brands) return null;
  const first = brands.split(",")[0]?.trim();
  return first ? first : null;
}

function mapRawProduct(
  raw: z.infer<typeof ObfRawProductSchema>,
  fallbackCode?: string,
): ObfProduct | null {
  const barcode = (raw.code ?? fallbackCode ?? "").trim();
  const name = (raw.product_name ?? "").trim();
  const inciRaw = (
    raw.ingredients_text_en ||
    raw.ingredients_text ||
    ""
  ).trim();

  if (!barcode || !name || !inciRaw) {
    return null;
  }

  return {
    barcode,
    name,
    brand: parseBrand(raw.brands),
    inciRaw,
    imageUrl: filterObfImageUrl(raw.image_front_url),
    sourceUrl: `https://world.openbeautyfacts.org/product/${barcode}`,
  };
}

async function fetchObfJson(url: string): Promise<Response> {
  return fetch(url, {
    headers: {
      "User-Agent": env.OBF_USER_AGENT,
    },
    signal: AbortSignal.timeout(OBF_TIMEOUT_MS),
  });
}

export async function fetchObfByBarcode(
  barcode: string,
): Promise<ObfProduct | null> {
  const url = `https://world.openbeautyfacts.org/api/v2/product/${encodeURIComponent(barcode)}.json?fields=code,product_name,brands,ingredients_text,ingredients_text_en,image_front_url`;
  const response = await fetchObfJson(url);

  if (response.status === 404) {
    return null;
  }
  if (!response.ok) {
    throw new AppError(
      "UPSTREAM_ERROR",
      `Open Beauty Facts barcode lookup failed (${response.status})`,
    );
  }

  const json: unknown = await response.json();
  const parsed = ObfBarcodeResponseSchema.safeParse(json);
  if (!parsed.success || parsed.data.status !== 1 || !parsed.data.product) {
    return null;
  }

  return mapRawProduct(parsed.data.product, barcode);
}

export async function searchObfByText(
  query: string,
): Promise<Array<ObfProduct & { sim: number }>> {
  const url = `https://world.openbeautyfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(query)}&search_simple=1&action=process&json=1&page_size=10&fields=code,product_name,brands,ingredients_text,ingredients_text_en,image_front_url`;
  const response = await fetchObfJson(url);

  if (!response.ok) {
    throw new AppError(
      "UPSTREAM_ERROR",
      `Open Beauty Facts text search failed (${response.status})`,
    );
  }

  const json: unknown = await response.json();
  const parsed = ObfSearchResponseSchema.safeParse(json);
  if (!parsed.success) {
    return [];
  }

  const results: Array<ObfProduct & { sim: number }> = [];
  for (const item of parsed.data.products) {
    const product = mapRawProduct(item);
    if (!product) continue;
    const sim = tokenSetSimilarity(
      query,
      [product.brand, product.name].filter(Boolean).join(" "),
    );
    results.push({ ...product, sim });
  }

  return results.sort((a, b) => b.sim - a.sim);
}
