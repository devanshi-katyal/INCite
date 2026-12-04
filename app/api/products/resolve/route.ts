import { NextResponse } from "next/server";

import { AppError } from "@/lib/errors";
import { getProvider } from "@/lib/llm/get-provider";
import { logError } from "@/lib/logger";
import {
  ResolveProductBody,
  resolveProduct,
} from "@/lib/pipeline/resolve-product";
import { enforceRateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const maxDuration = 60;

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

  const parsed = ResolveProductBody.safeParse(rawBody);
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

  try {
    const result = await resolveProduct(
      parsed.data,
      { llm: getProvider() },
      {
        onWebSearch: () => enforceRateLimit(req.headers),
      },
    );
    return NextResponse.json(result);
  } catch (err: unknown) {
    if (err instanceof AppError) {
      return NextResponse.json(
        { error: { code: err.code, message: err.message } },
        { status: err.statusCode },
      );
    }

    logError("Unhandled error in /api/products/resolve", {
      error: err instanceof Error ? err.message : String(err),
    });
    return NextResponse.json(
      {
        error: {
          code: "INTERNAL",
          message: "Something went wrong while finding that product.",
        },
      },
      { status: 500 },
    );
  }
}
