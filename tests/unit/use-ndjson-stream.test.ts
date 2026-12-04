import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { useNdjsonStream } from "@/hooks/use-ndjson-stream";

function createChunkedResponse(chunks: string[], status = 200): Response {
  const encoder = new TextEncoder();
  let index = 0;

  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (index >= chunks.length) {
        controller.close();
        return;
      }
      controller.enqueue(encoder.encode(chunks[index]));
      index += 1;
    },
  });

  return new Response(stream, {
    status,
    headers: { "Content-Type": "application/x-ndjson" },
  });
}

describe("useNdjsonStream", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("parses NDJSON events even when chunks split across line boundaries", async () => {
    const event1 = JSON.stringify({
      type: "progress",
      step: "parsing",
      message: "Reading ingredients...",
      current: 1,
      total: 3,
    });
    const event2 = JSON.stringify({
      type: "progress",
      step: "scoring",
      message: "Scoring product...",
      current: 2,
      total: 3,
    });
    const resultEvent = JSON.stringify({
      type: "result",
      analysisId: "550e8400-e29b-41d4-a716-446655440000",
      report: { verdict: "good_fit" },
    });

    const fullPayload = `${event1}\n${event2}\n${resultEvent}\n`;
    const cut1 = 18;
    const cut2 = event1.length + 1 + 25;

    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        createChunkedResponse([
          fullPayload.slice(0, cut1),
          fullPayload.slice(cut1, cut2),
          fullPayload.slice(cut2),
        ]),
      );
    vi.stubGlobal("fetch", fetchMock);

    const { result } = renderHook(() => useNdjsonStream());

    act(() => {
      void result.current.start("/api/analyze/product", { productId: "abc" });
    });

    await waitFor(() => expect(result.current.isRunning).toBe(false));

    expect(result.current.error).toBeNull();
    expect(result.current.events).toHaveLength(3);
    expect(result.current.latest?.type).toBe("result");
    expect(result.current.result).toEqual({
      analysisId: "550e8400-e29b-41d4-a716-446655440000",
      report: { verdict: "good_fit" },
    });
  });

  it("sets error when response is non-2xx JSON", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          error: {
            code: "RATE_LIMITED",
            message: "You've hit today's limit.",
          },
        }),
        { status: 429, headers: { "Content-Type": "application/json" } },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const { result } = renderHook(() => useNdjsonStream());

    act(() => {
      void result.current.start("/api/analyze/product", {});
    });

    await waitFor(() => expect(result.current.isRunning).toBe(false));
    expect(result.current.error).toEqual({
      code: "RATE_LIMITED",
      message: "You've hit today's limit.",
    });
    expect(result.current.result).toBeNull();
  });

  it("handles stream error events cleanly", async () => {
    const errEvent = JSON.stringify({
      type: "error",
      code: "NOT_FOUND",
      message: "Product not found",
    });
    const fetchMock = vi
      .fn()
      .mockResolvedValue(createChunkedResponse([`${errEvent}\n`]));
    vi.stubGlobal("fetch", fetchMock);

    const { result } = renderHook(() => useNdjsonStream());

    act(() => {
      void result.current.start("/api/analyze/product", {});
    });

    await waitFor(() => expect(result.current.isRunning).toBe(false));
    expect(result.current.error).toEqual({
      code: "NOT_FOUND",
      message: "Product not found",
    });
  });

  it("aborts the active request on unmount", async () => {
    let capturedSignal: AbortSignal | undefined;

    const fetchMock = vi.fn((_url: string, init?: RequestInit) => {
      capturedSignal = init?.signal ?? undefined;
      return new Promise<Response>(() => {
        // Keep pending until aborted
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    const { result, unmount } = renderHook(() => useNdjsonStream());

    act(() => {
      void result.current.start("/api/analyze/product", {});
    });

    expect(capturedSignal).toBeDefined();
    expect(capturedSignal?.aborted).toBe(false);

    unmount();

    expect(capturedSignal?.aborted).toBe(true);
  });
});

