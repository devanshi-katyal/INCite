import { z } from "zod";

export const name = "find-ingredients" as const;
export const EXTRACT_FOUND_LIST_NAME = "extract-found-list" as const;

export const FIND_INGREDIENTS_SYSTEM = `You find the official full ingredient (INCI) list for a skincare product using web search.
Prefer, in order: the brand's official website, then large retailers, then Open Beauty Facts or INCIDecoder.
Copy the ingredient list EXACTLY as written, in the same order. Do not shorten, translate, or reorder.
If you cannot find the exact product (right brand, right product, right variant), reply with exactly: NOT_FOUND
Never guess or reconstruct an ingredient list from similar products.`;

export const system = FIND_INGREDIENTS_SYSTEM;

export function FIND_INGREDIENTS_USER(query: string): string {
  return `Product: "${query}"
Reply in this format:
BRAND: <brand>
PRODUCT: <full product name>
INGREDIENTS: <full list exactly as written>
SOURCE: <the page you copied it from>`;
}

export const user = FIND_INGREDIENTS_USER;

export const EXTRACT_FOUND_LIST_SYSTEM = `Convert the text into JSON. Copy the ingredient list verbatim into inciRaw. If the text says NOT_FOUND or has no ingredient list, set found=false.`;

export const WebIngredientExtraction = z.object({
  found: z.boolean(),
  brand: z.string().nullable(),
  name: z.string(),
  inciRaw: z.string(),
});

export type WebIngredientExtraction = z.infer<typeof WebIngredientExtraction>;

