import "server-only";

import {
  EXTRACT_FOUND_LIST_NAME,
  EXTRACT_FOUND_LIST_SYSTEM,
  FIND_INGREDIENTS_SYSTEM,
  FIND_INGREDIENTS_USER,
  name as FIND_INGREDIENTS_NAME,
  WebIngredientExtraction,
} from "@/lib/llm/prompts/find-ingredients";
import type { LLMProvider } from "@/lib/llm/provider";

export interface WebIngredientSource {
  uri: string;
  domain: string;
}

export interface WebIngredientResult {
  inciRaw: string;
  brand: string | null;
  name: string;
  sources: WebIngredientSource[];
}

export function extractDomain(uri: string, title: string | null): string {
  const trimmedTitle = title?.trim() ?? "";
  if (trimmedTitle.includes(".") && !trimmedTitle.includes(" ")) {
    return trimmedTitle.toLowerCase();
  }

  try {
    return new URL(uri).hostname.toLowerCase();
  } catch {
    return "";
  }
}

export async function findIngredientsOnWeb(
  query: string,
  deps: { llm: LLMProvider },
): Promise<WebIngredientResult | null> {
  const grounded = await deps.llm.generateGroundedText({
    promptName: FIND_INGREDIENTS_NAME,
    system: FIND_INGREDIENTS_SYSTEM,
    user: FIND_INGREDIENTS_USER(query),
  });

  if (!grounded.text.trim() || grounded.text.includes("NOT_FOUND")) {
    return null;
  }

  const extracted = await deps.llm.generateJson({
    promptName: EXTRACT_FOUND_LIST_NAME,
    schema: WebIngredientExtraction,
    system: EXTRACT_FOUND_LIST_SYSTEM,
    user: grounded.text,
  });

  if (!extracted.found || !extracted.inciRaw.trim()) {
    return null;
  }

  const sources: WebIngredientSource[] = grounded.sources
    .filter((s) => s.uri.length > 0)
    .map((s) => ({
      uri: s.uri,
      domain: extractDomain(s.uri, s.title),
    }));

  return {
    inciRaw: extracted.inciRaw.trim(),
    brand: extracted.brand?.trim() || null,
    name: extracted.name.trim() || query,
    sources,
  };
}

