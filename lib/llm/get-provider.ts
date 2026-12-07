import "server-only";

import { GeminiProvider } from "@/lib/llm/gemini-provider";
import type { LLMProvider } from "@/lib/llm/provider";

let singletonProvider: LLMProvider | null = null;

export function getProvider(): LLMProvider {
  if (!singletonProvider) {
    singletonProvider = new GeminiProvider();
  }
  return singletonProvider;
}

