import "server-only";

import type { z } from "zod";

export interface LLMImagePart {
  mimeType: string;
  base64: string;
}

export interface GenerateJsonArgs<T> {
  promptName?: string;
  system: string;
  user: string;
  schema: z.ZodType<T>;
  images?: LLMImagePart[];
  temperature?: number;
}

export interface GenerateGroundedTextArgs {
  promptName?: string;
  system: string;
  user: string;
}

export interface GroundedSource {
  uri: string;
  title: string | null;
}

export interface LLMProvider {
  readonly modelName: string;
  generateJson<T>(args: GenerateJsonArgs<T>): Promise<T>;
  generateGroundedText(args: GenerateGroundedTextArgs): Promise<{
    text: string;
    sources: GroundedSource[];
  }>;
}

