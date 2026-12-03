import { NextResponse } from "next/server";
import { z } from "zod";

import { AppError } from "@/lib/errors";
import { getProvider } from "@/lib/llm/get-provider";
import { logError } from "@/lib/logger";
import { analyzeProduct } from "@/lib/pipeline/analyze-product";
import { enforceRateLimit } from "@/lib/rate-limit";
import { SkinProfile, type StreamEvent } from "@/lib/schemas";

export const runtime = "nodejs";
export const maxDuration = 60;

const AnalyzeProductBody = z.object({
  productId: z.string().uuid(),
  profile: SkinProfile,
});

export async function POST(req: Request): Promise<Response> {
  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return NextResponse.json(
      { error: { code: "BAD_REQUEST", message: "Invalid JSON body" } },
      { status: 400 },
    );
  }

  const parsed = AnalyzeProductBody.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: {
          code: "BAD_REQUEST",
          message: parsed.error.issues.map((issue) => issue.message).join("; "),
        },
      },
      { status: 400 },
    );
  }

  const { productId, profile } = parsed.data;
  const encoder = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const emit = (event: StreamEvent) => {
        controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
      };

      try {
        await analyzeProduct(productId, profile, { llm: getProvider() }, emit, {
          onCacheMiss: () => enforceRateLimit(req.headers),
        });
      } catch (err: unknown) {
        if (err instanceof AppError) {
          emit({
            type: "error",
            code: err.code,
            message: err.message,
          });
        } else {
          logError("Unhandled error in /api/analyze/product", {
            productId,
            error: err instanceof Error ? err.message : String(err),
          });
          emit({
            type: "error",
            code: "INTERNAL",
            message: "Something went wrong while analyzing this product.",
          });
        }
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
    },
  });
}
