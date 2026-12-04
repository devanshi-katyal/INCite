import { NextResponse } from "next/server";

import { upsertProduct } from "@/lib/db/queries";
import { AppError } from "@/lib/errors";
import { sha256 } from "@/lib/hash";
import { getProvider } from "@/lib/llm/get-provider";
import {
  READ_LABEL_SYSTEM,
  READ_LABEL_USER,
  ReadLabelOutput,
  name as READ_LABEL_NAME,
} from "@/lib/llm/prompts/read-label";
import { logError } from "@/lib/logger";
import { checkIngredientList } from "@/lib/pipeline/check-ingredient-list";
import { getResolveLookup, toProductDTO } from "@/lib/pipeline/resolve-product";
import { enforceRateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/heic",
]);

export async function POST(req: Request): Promise<Response> {
  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return NextResponse.json(
      {
        error: { code: "BAD_REQUEST", message: "Invalid multipart form data" },
      },
      { status: 400 },
    );
  }

  const image = formData.get("image");
  if (!image || typeof image === "string" || typeof image.arrayBuffer !== "function") {
    return NextResponse.json(
      { error: { code: "BAD_REQUEST", message: "Missing image file" } },
      { status: 400 },
    );
  }

  if (image.size === 0 || image.size > MAX_IMAGE_BYTES) {
    return NextResponse.json(
      {
        error: {
          code: "BAD_REQUEST",
          message: "Image file must be between 1 byte and 5 MB",
        },
      },
      { status: 400 },
    );
  }

  const mimeType = image.type.toLowerCase();
  if (!ALLOWED_MIME_TYPES.has(mimeType)) {
    return NextResponse.json(
      {
        error: {
          code: "BAD_REQUEST",
          message: "Unsupported image format. Use JPEG, PNG, WebP, or HEIC.",
        },
      },
      { status: 400 },
    );
  }

  const hintRaw = formData.get("hint");
  const hint = typeof hintRaw === "string" ? hintRaw.trim() : "";

  try {
    await enforceRateLimit(req.headers);

    const bytes = Buffer.from(await image.arrayBuffer());
    const base64 = bytes.toString("base64");

    const llm = getProvider();
    const ocr = await llm.generateJson({
      promptName: READ_LABEL_NAME,
      schema: ReadLabelOutput,
      system: READ_LABEL_SYSTEM,
      user: READ_LABEL_USER,
      images: [{ mimeType, base64 }],
    });

    const inciRaw = ocr.inciRaw.trim();
    if (!ocr.readable || !inciRaw) {
      return NextResponse.json(
        {
          error: {
            code: "UNREADABLE",
            message:
              "We couldn't read that photo. Try a sharper, closer shot of the ingredient list.",
          },
        },
        { status: 422 },
      );
    }

    const lookup = await getResolveLookup();
    const rawBrand = ocr.brand?.trim() || null;
    const rawName = hint || ocr.name?.trim() || "";

    const rawConfidence = checkIngredientList(inciRaw, {
      brand: rawBrand,
      sourceDomains: [],
      lookup,
    });
    const confidence = rawConfidence === "low" ? "medium" : rawConfidence;

    const isCompletelyUnnamed = !rawBrand && !rawName;
    const productKey = isCompletelyUnnamed
      ? `ocr-${sha256(inciRaw).slice(0, 12)}`
      : undefined;
    const finalName = rawName || "Unnamed product";

    const saved = await upsertProduct({
      productKey,
      brand: rawBrand,
      name: finalName,
      inciRaw,
      source: "ocr",
      sourceUrls: [],
      sourceDomains: [],
      confidence,
    });

    return NextResponse.json({
      status: "found",
      product: toProductDTO(saved, lookup),
    });
  } catch (err: unknown) {
    if (err instanceof AppError) {
      return NextResponse.json(
        { error: { code: err.code, message: err.message } },
        { status: err.statusCode },
      );
    }

    logError("Unhandled error in /api/products/ocr", {
      error: err instanceof Error ? err.message : String(err),
    });
    return NextResponse.json(
      {
        error: {
          code: "INTERNAL",
          message: "Something went wrong while reading that label.",
        },
      },
      { status: 500 },
    );
  }
}
