import { z } from "zod";

export const name = "read-label" as const;

export const READ_LABEL_SYSTEM = `You read photos of skincare packaging. Extract the ingredient list exactly as printed, in order.
If the text is cut off, blurry, or not an ingredient list, set readable=false. Do not guess missing words.
Also extract brand and product name if visible.`;

export const system = READ_LABEL_SYSTEM;

export const READ_LABEL_USER = "Read the ingredient list from this photo.";

export function user(): string {
  return READ_LABEL_USER;
}

export const ReadLabelOutput = z.object({
  readable: z.boolean(),
  brand: z.string().nullable(),
  name: z.string().nullable(),
  inciRaw: z.string(),
});

export type ReadLabelOutput = z.infer<typeof ReadLabelOutput>;

