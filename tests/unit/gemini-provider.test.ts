import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

vi.mock("@/lib/env", () => ({
  env: {
    GEMINI_API_KEY: "test-gemini-key",
    GEMINI_MODEL: "gemini-test-flash",
  },
}));

import { AppError } from "@/lib/errors";
import { FakeProvider } from "@/lib/llm/fake-provider";
import { GeminiProvider } from "@/lib/llm/gemini-provider";
import { sanitizeSchema } from "@/lib/llm/sanitize-schema";

const SampleSchema = z.object({
  answer: z.string().max(50),
  kind: z.union([z.enum(["a", "b"]), z.literal("other")]),
});

describe("GeminiProvider and FakeProvider", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("retries once when invalid JSON or schema output is returned, then succeeds", async () => {
    const generateContent = vi
      .fn()
      .mockResolvedValueOnce({ text: '{"answer": 123}' })
      .mockResolvedValueOnce({
        text: '{"answer": "ok", "kind": "a"}',
        usageMetadata: {
          promptTokenCount: 10,
          candidatesTokenCount: 5,
          totalTokenCount: 15,
        },
      });

    const provider = new GeminiProvider({
      modelName: "gemini-test-flash",
      client: { models: { generateContent } },
    });

    const result = await provider.generateJson({
      promptName: "test-prompt",
      system: "system",
      user: "hello",
      schema: SampleSchema,
    });

    expect(result).toEqual({ answer: "ok", kind: "a" });
    expect(generateContent).toHaveBeenCalledTimes(2);

    const secondCallUser = String(
      generateContent.mock.calls[1]?.[0]?.contents?.[0]?.parts?.[0]?.text ?? "",
    );
    expect(secondCallUser).toContain("Your previous output was invalid:");
  });

  it("throws AppError LLM_INVALID_OUTPUT after two invalid outputs", async () => {
    const generateContent = vi
      .fn()
      .mockResolvedValueOnce({ text: "not-json" })
      .mockResolvedValueOnce({ text: '{"answer": 999}' });

    const provider = new GeminiProvider({
      modelName: "gemini-test-flash",
      client: { models: { generateContent } },
    });

    const err = await provider
      .generateJson({
        promptName: "test-prompt",
        system: "system",
        user: "hello",
        schema: SampleSchema,
      })
      .catch((e: unknown) => e);

    expect(err).toBeInstanceOf(AppError);
    expect((err as AppError).code).toBe("LLM_INVALID_OUTPUT");
    expect(generateContent).toHaveBeenCalledTimes(2);
  });

  it("retries on HTTP 429 or 503 with backoff and succeeds", async () => {
    vi.useFakeTimers();

    const rateErr = Object.assign(new Error("Resource exhausted"), {
      status: 429,
    });
    const generateContent = vi
      .fn()
      .mockRejectedValueOnce(rateErr)
      .mockResolvedValueOnce({ text: '{"answer": "ok", "kind": "other"}' });

    const provider = new GeminiProvider({
      modelName: "gemini-test-flash",
      client: { models: { generateContent } },
    });

    const promise = provider.generateJson({
      promptName: "test-prompt",
      system: "system",
      user: "hello",
      schema: SampleSchema,
    });

    await vi.advanceTimersByTimeAsync(2000);
    const result = await promise;

    expect(result).toEqual({ answer: "ok", kind: "other" });
    expect(generateContent).toHaveBeenCalledTimes(2);
  });

  it("throws AppError UPSTREAM_ERROR after exhausting 429/503 retries", async () => {
    vi.useFakeTimers();

    const err503 = Object.assign(new Error("Service unavailable"), {
      status: 503,
    });
    const generateContent = vi.fn().mockRejectedValue(err503);

    const provider = new GeminiProvider({
      modelName: "gemini-test-flash",
      client: { models: { generateContent } },
    });

    const promise = provider
      .generateJson({
        promptName: "test-prompt",
        system: "system",
        user: "hello",
        schema: SampleSchema,
      })
      .catch((e: unknown) => e);

    await vi.advanceTimersByTimeAsync(2000);
    await vi.advanceTimersByTimeAsync(5000);
    await vi.advanceTimersByTimeAsync(10000);

    const caught = await promise;
    expect(caught).toBeInstanceOf(AppError);
    expect((caught as AppError).code).toBe("UPSTREAM_ERROR");
    expect(generateContent).toHaveBeenCalledTimes(4);
  });

  it("falls back to responseSchema with sanitized schema if responseJsonSchema is rejected", async () => {
    const schemaRejectedErr = Object.assign(
      new Error("Invalid JSON payload: Unknown name responseJsonSchema"),
      { status: 400 },
    );

    const generateContent = vi
      .fn()
      .mockRejectedValueOnce(schemaRejectedErr)
      .mockResolvedValueOnce({ text: '{"answer": "fallback", "kind": "b"}' });

    const provider = new GeminiProvider({
      modelName: "gemini-test-flash",
      client: { models: { generateContent } },
    });

    const result = await provider.generateJson({
      promptName: "test-prompt",
      system: "system",
      user: "hello",
      schema: SampleSchema,
    });

    expect(result).toEqual({ answer: "fallback", kind: "b" });
    expect(generateContent).toHaveBeenCalledTimes(2);
    expect(
      generateContent.mock.calls[1]?.[0]?.config?.responseSchema,
    ).toBeDefined();
    expect(
      generateContent.mock.calls[1]?.[0]?.config?.responseJsonSchema,
    ).toBeUndefined();
  });

  it("sanitizeSchema strips unsupported JSON Schema keywords and converts const to enum", () => {
    const raw = z.toJSONSchema(SampleSchema) as Record<string, unknown>;
    const cleaned = sanitizeSchema(raw) as Record<string, unknown>;
    const json = JSON.stringify(cleaned);

    expect(json).not.toContain('"$schema"');
    expect(json).not.toContain('"additionalProperties"');
    expect(json).not.toContain('"maxLength"');
    expect(json).not.toContain('"const"');
    expect(json).toContain('"enum":["other"]');
  });

  it("FakeProvider returns data keyed by prompt name and validates with Zod", async () => {
    const fake = new FakeProvider({
      "my-prompt": { answer: "from fake", kind: "a" },
    });

    const result = await fake.generateJson({
      promptName: "my-prompt",
      system: "sys",
      user: "usr",
      schema: SampleSchema,
    });

    expect(result).toEqual({ answer: "from fake", kind: "a" });

    await expect(
      fake.generateJson({
        promptName: "missing-prompt",
        system: "sys",
        user: "usr",
        schema: SampleSchema,
      }),
    ).rejects.toThrow(/missing-prompt/);
  });
});

