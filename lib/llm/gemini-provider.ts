import "server-only";

import { GoogleGenAI, type SchemaUnion } from "@google/genai";
import { z } from "zod";

import { env } from "@/lib/env";
import { AppError } from "@/lib/errors";
import type {
  GenerateGroundedTextArgs,
  GenerateJsonArgs,
  GroundedSource,
  LLMProvider,
} from "@/lib/llm/provider";
import { sanitizeSchema } from "@/lib/llm/sanitize-schema";
import { logInfo, logWarn } from "@/lib/logger";

const TIMEOUT_MS = 45_000;
const RATE_LIMIT_DELAYS_MS = [2000, 5000, 10000] as const;

export interface GeminiClientLike {
  models: {
    generateContent(params: {
      model: string;
      contents: Array<{
        role: string;
        parts: Array<
          { text: string } | { inlineData: { mimeType: string; data: string } }
        >;
      }>;
      config?: {
        systemInstruction?: string;
        temperature?: number;
        responseMimeType?: string;
        responseJsonSchema?: unknown;
        responseSchema?: SchemaUnion;
        tools?: Array<{ googleSearch: Record<string, never> }>;
      };
    }): Promise<{
      text?: string;
      usageMetadata?: {
        promptTokenCount?: number;
        candidatesTokenCount?: number;
        totalTokenCount?: number;
      };
      candidates?: Array<{
        groundingMetadata?: {
          groundingChunks?: Array<{
            web?: { uri?: string; title?: string };
          }>;
        };
      }>;
    }>;
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getHttpStatus(error: unknown): number | null {
  if (typeof error === "object" && error !== null && "status" in error) {
    const status = (error as { status: unknown }).status;
    if (typeof status === "number") {
      return status;
    }
  }
  return null;
}

function isRetryableStatus(error: unknown): boolean {
  const status = getHttpStatus(error);
  return status === 429 || status === 503;
}

function isSchemaRejectionError(error: unknown): boolean {
  const status = getHttpStatus(error);
  const message =
    error instanceof Error ? error.message.toLowerCase() : String(error);
  if (status === 400) {
    return true;
  }
  return (
    message.includes("responsejsonschema") ||
    message.includes("responseschema") ||
    message.includes("schema")
  );
}

async function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(
            new AppError("LLM_TIMEOUT", `Gemini call timed out after ${ms}ms`),
          );
        }, ms);
      }),
    ]);
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}

export class GeminiProvider implements LLMProvider {
  readonly modelName: string;
  private readonly client: GeminiClientLike;
  private useResponseSchema = false;
  private loggedSchemaMode = false;

  constructor(options?: { modelName?: string; client?: GeminiClientLike }) {
    this.modelName = options?.modelName ?? env.GEMINI_MODEL;
    this.client =
      options?.client ??
      (new GoogleGenAI({
        apiKey: env.GEMINI_API_KEY,
      }) as unknown as GeminiClientLike);
  }

  private async callWithRetry<T>(fn: () => Promise<T>): Promise<T> {
    for (
      let attempt = 0;
      attempt <= RATE_LIMIT_DELAYS_MS.length;
      attempt += 1
    ) {
      try {
        return await withTimeout(fn(), TIMEOUT_MS);
      } catch (error: unknown) {
        if (error instanceof AppError && error.code === "LLM_TIMEOUT") {
          throw error;
        }

        const delayMs = RATE_LIMIT_DELAYS_MS[attempt];
        if (isRetryableStatus(error) && delayMs !== undefined) {
          await sleep(delayMs);
          continue;
        }

        if (isRetryableStatus(error)) {
          const message =
            error instanceof Error ? error.message : "Gemini service error";
          throw new AppError(
            "UPSTREAM_ERROR",
            `Gemini rate-limited or unavailable after retries: ${message}`,
          );
        }

        throw error;
      }
    }

    throw new AppError("UPSTREAM_ERROR", "Gemini request failed after retries");
  }

  private async requestJsonText(args: {
    system: string;
    user: string;
    jsonSchema: unknown;
    images?: { mimeType: string; base64: string }[];
    temperature?: number;
    promptName: string;
  }): Promise<string> {
    const parts: Array<
      { text: string } | { inlineData: { mimeType: string; data: string } }
    > = [
      ...(args.images ?? []).map((img) => ({
        inlineData: { mimeType: img.mimeType, data: img.base64 },
      })),
      { text: args.user },
    ];

    const start = Date.now();

    const invoke = async (useLegacySchemaField: boolean) => {
      const schemaPayload = useLegacySchemaField
        ? { responseSchema: sanitizeSchema(args.jsonSchema) as SchemaUnion }
        : { responseJsonSchema: args.jsonSchema };

      return this.callWithRetry(() =>
        this.client.models.generateContent({
          model: this.modelName,
          contents: [{ role: "user", parts }],
          config: {
            systemInstruction: args.system,
            temperature: args.temperature ?? 0.2,
            responseMimeType: "application/json",
            ...schemaPayload,
          },
        }),
      );
    };

    let response;
    try {
      response = await invoke(this.useResponseSchema);
    } catch (error: unknown) {
      if (!this.useResponseSchema && isSchemaRejectionError(error)) {
        logWarn(
          "Gemini rejected responseJsonSchema; falling back to responseSchema",
          {
            promptName: args.promptName,
            model: this.modelName,
          },
        );
        this.useResponseSchema = true;
        response = await invoke(true);
      } else {
        throw error;
      }
    }

    const durationMs = Date.now() - start;
    const schemaMode = this.useResponseSchema
      ? "responseSchema"
      : "responseJsonSchema";

    if (!this.loggedSchemaMode) {
      this.loggedSchemaMode = true;
      logInfo("Gemini JSON schema mode active", {
        model: this.modelName,
        schemaMode,
      });
    }

    logInfo("Gemini generateJson completed", {
      promptName: args.promptName,
      model: this.modelName,
      schemaMode,
      durationMs,
      promptTokens: response.usageMetadata?.promptTokenCount,
      candidateTokens: response.usageMetadata?.candidatesTokenCount,
      totalTokens: response.usageMetadata?.totalTokenCount,
    });

    return response.text ?? "";
  }

  async generateJson<T>(args: GenerateJsonArgs<T>): Promise<T> {
    const promptName = args.promptName ?? "unknown";
    const jsonSchema = z.toJSONSchema(args.schema);

    let currentUser = args.user;
    let lastError = "Empty response";

    for (let attempt = 0; attempt < 2; attempt += 1) {
      const rawText = await this.requestJsonText({
        system: args.system,
        user: currentUser,
        jsonSchema,
        images: args.images,
        temperature: args.temperature,
        promptName,
      });

      try {
        const parsedJson: unknown = JSON.parse(rawText);
        const validated = args.schema.safeParse(parsedJson);
        if (validated.success) {
          return validated.data;
        }
        lastError = validated.error.message.slice(0, 500);
      } catch (err: unknown) {
        lastError = (err instanceof Error ? err.message : String(err)).slice(
          0,
          500,
        );
      }

      if (attempt === 0) {
        logWarn("Gemini returned invalid JSON/schema output; retrying once", {
          promptName,
        });
        currentUser = `${args.user}\n\nYour previous output was invalid: ${lastError}. Return ONLY valid JSON matching the schema.`;
      }
    }

    throw new AppError(
      "LLM_INVALID_OUTPUT",
      `Gemini returned invalid output for ${promptName}: ${lastError}`,
    );
  }

  async generateGroundedText(args: GenerateGroundedTextArgs): Promise<{
    text: string;
    sources: GroundedSource[];
  }> {
    const promptName = args.promptName ?? "grounded-text";
    const start = Date.now();

    const response = await this.callWithRetry(() =>
      this.client.models.generateContent({
        model: this.modelName,
        contents: [{ role: "user", parts: [{ text: args.user }] }],
        config: {
          systemInstruction: args.system,
          temperature: 0.1,
          tools: [{ googleSearch: {} }],
        },
      }),
    );

    const chunks =
      response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
    const sources: GroundedSource[] = chunks
      .map((chunk) => ({
        uri: chunk.web?.uri ?? "",
        title: chunk.web?.title ?? null,
      }))
      .filter((source) => source.uri.length > 0);

    logInfo("Gemini generateGroundedText completed", {
      promptName,
      model: this.modelName,
      durationMs: Date.now() - start,
      sourceCount: sources.length,
      promptTokens: response.usageMetadata?.promptTokenCount,
      candidateTokens: response.usageMetadata?.candidatesTokenCount,
      totalTokens: response.usageMetadata?.totalTokenCount,
    });

    return {
      text: response.text ?? "",
      sources,
    };
  }
}
