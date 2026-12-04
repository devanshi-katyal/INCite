import { NextResponse } from "next/server";
import { z } from "zod";

import { getProduct, updateProductInci } from "@/lib/db/queries";
import { logError } from "@/lib/logger";
import { getResolveLookup, toProductDTO } from "@/lib/pipeline/resolve-product";

export const runtime = "nodejs";
export const maxDuration = 60;

const ProductIdParam = z.string().uuid();
const PatchBodySchema = z.object({
  inciRaw: z.string().trim().min(10).max(5000),
});

export async function GET(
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
    const product = await getProduct(productId);
    if (!product) {
      return NextResponse.json(
        { error: { code: "NOT_FOUND", message: "Product not found" } },
        { status: 404 },
      );
    }

    const lookup = await getResolveLookup();
    return NextResponse.json(toProductDTO(product, lookup));
  } catch (err: unknown) {
    logError("Unhandled error in GET /api/products/[productId]", {
      productId,
      error: err instanceof Error ? err.message : String(err),
    });
    return NextResponse.json(
      { error: { code: "INTERNAL", message: "Failed to load product" } },
      { status: 500 },
    );
  }
}

export async function PATCH(
  req: Request,
  context: { params: Promise<{ productId: string }> },
): Promise<Response> {
  const { productId } = await context.params;
  if (!ProductIdParam.safeParse(productId).success) {
    return NextResponse.json(
      { error: { code: "BAD_REQUEST", message: "Invalid productId" } },
      { status: 400 },
    );
  }

  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return NextResponse.json(
      { error: { code: "BAD_REQUEST", message: "Invalid JSON body" } },
      { status: 400 },
    );
  }

  const parsed = PatchBodySchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: {
          code: "BAD_REQUEST",
          message: parsed.error.issues.map((i) => i.message).join("; "),
        },
      },
      { status: 400 },
    );
  }

  try {
    const updated = await updateProductInci(productId, parsed.data.inciRaw);
    if (!updated) {
      return NextResponse.json(
        { error: { code: "NOT_FOUND", message: "Product not found" } },
        { status: 404 },
      );
    }

    const lookup = await getResolveLookup();
    return NextResponse.json(toProductDTO(updated, lookup));
  } catch (err: unknown) {
    logError("Unhandled error in PATCH /api/products/[productId]", {
      productId,
      error: err instanceof Error ? err.message : String(err),
    });
    return NextResponse.json(
      { error: { code: "INTERNAL", message: "Failed to update product" } },
      { status: 500 },
    );
  }
}

