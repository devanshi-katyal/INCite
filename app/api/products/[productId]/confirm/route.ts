import { NextResponse } from "next/server";
import { z } from "zod";

import { getProduct, incrementConfirmed } from "@/lib/db/queries";
import { logError } from "@/lib/logger";

export const runtime = "nodejs";
export const maxDuration = 60;

const ProductIdParam = z.string().uuid();

export async function POST(
  _req: Request,
  context: { params: Promise<{ productId: string }> },
): Promise<Response> {
  const { productId } = await context.params;
  if (!ProductIdParam.safeParse(productId).success) {
    return NextResponse.json(
      { error: { code: "BAD_REQUEST", message: "Invalid productId" } },
      { status: 400 },
    );
  }

  try {
    const existing = await getProduct(productId);
    if (!existing) {
      return NextResponse.json(
        { error: { code: "NOT_FOUND", message: "Product not found" } },
        { status: 404 },
      );
    }

    await incrementConfirmed(productId);
    return new Response(null, { status: 204 });
  } catch (err: unknown) {
    logError("Unhandled error in POST /api/products/[productId]/confirm", {
      productId,
      error: err instanceof Error ? err.message : String(err),
    });
    return NextResponse.json(
      { error: { code: "INTERNAL", message: "Failed to confirm product" } },
      { status: 500 },
    );
  }
}

