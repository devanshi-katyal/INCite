"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { z } from "zod";

import { StreamEvent } from "@/lib/schemas";

export interface NdjsonStreamError {
  code: string;
  message: string;
}

export interface NdjsonStreamResult<TReport = unknown> {
  analysisId?: string;
  report: TReport;
}

const ErrorPayloadSchema = z.object({
  error: z
    .object({
      code: z.string().optional(),
      message: z.string().optional(),
    })
    .optional(),
  code: z.string().optional(),
  message: z.string().optional(),
});

async function readHttpError(res: Response): Promise<NdjsonStreamError> {
  const fallback: NdjsonStreamError = {
    code: `HTTP_${res.status}`,
    message: res.statusText || "Request failed",
  };
  try {
    const json: unknown = await res.json();
    const parsed = ErrorPayloadSchema.safeParse(json);
    if (!parsed.success) {
      return fallback;
    }
    const code =
      parsed.data.error?.code ?? parsed.data.code ?? `HTTP_${res.status}`;
    const message =
      parsed.data.error?.message ??
      parsed.data.message ??
      res.statusText ??
      "Request failed";
    return { code, message };
  } catch {
    return fallback;
  }
}

export function useNdjsonStream<TReport = unknown>() {
  const [events, setEvents] = useState<StreamEvent[]>([]);
  const [latest, setLatest] = useState<StreamEvent | null>(null);
  const [result, setResult] = useState<NdjsonStreamResult<TReport> | null>(
    null,
  );
  const [error, setError] = useState<NdjsonStreamError | null>(null);
  const [isRunning, setIsRunning] = useState(false);

  const controllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      controllerRef.current?.abort();
    };
  }, []);

  const start = useCallback(async (url: string, body: unknown) => {
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;

    setEvents([]);
    setLatest(null);
    setResult(null);
    setError(null);
    setIsRunning(true);

    const handleLine = (line: string) => {
      const trimmed = line.trim();
      if (!trimmed) {
        return;
      }
      let raw: unknown;
      try {
        raw = JSON.parse(trimmed);
      } catch {
        return;
      }
      const parsed = StreamEvent.safeParse(raw);
      if (!parsed.success) {
        return;
      }
      const event = parsed.data;
      setEvents((prev) => [...prev, event]);
      setLatest(event);

      if (event.type === "result") {
        setResult({
          analysisId: event.analysisId,
          report: event.report as TReport,
        });
      } else if (event.type === "error") {
        setError({ code: event.code, message: event.message });
      }
    };

    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      if (!res.ok) {
        const httpErr = await readHttpError(res);
        if (!controller.signal.aborted) {
          setError(httpErr);
          setIsRunning(false);
        }
        return;
      }

      if (!res.body) {
        if (!controller.signal.aborted) {
          setError({ code: "INTERNAL", message: "Empty response stream" });
          setIsRunning(false);
        }
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) {
          break;
        }
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          handleLine(line);
        }
      }

      buffer += decoder.decode();
      if (buffer.trim()) {
        handleLine(buffer);
      }

      if (!controller.signal.aborted) {
        setIsRunning(false);
      }
    } catch (err: unknown) {
      if (
        controller.signal.aborted ||
        (err instanceof Error && err.name === "AbortError")
      ) {
        return;
      }
      setError({
        code: "NETWORK",
        message: err instanceof Error ? err.message : "Stream failed",
      });
      setIsRunning(false);
    }
  }, []);

  return { start, events, latest, result, error, isRunning };
}

