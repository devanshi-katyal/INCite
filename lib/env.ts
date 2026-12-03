import "server-only";

import { z } from "zod";

const emptyToUndefined = (value: unknown): unknown =>
  typeof value === "string" && value.trim() === "" ? undefined : value;

export const EnvSchema = z.object({
  GEMINI_API_KEY: z.string().min(1, "GEMINI_API_KEY is required"),
  GEMINI_MODEL: z.string().min(1, "GEMINI_MODEL is required"),
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
  DATABASE_URL_MIGRATIONS: z.preprocess(
    emptyToUndefined,
    z.string().min(1).optional(),
  ),
  NCBI_API_KEY: z.string().min(1, "NCBI_API_KEY is required"),
  NCBI_EMAIL: z.string().min(1, "NCBI_EMAIL is required"),
  OBF_USER_AGENT: z.string().min(1, "OBF_USER_AGENT is required"),
  IP_HASH_SALT: z.string().min(1, "IP_HASH_SALT is required"),
  DAILY_ANALYSIS_LIMIT: z.preprocess(
    emptyToUndefined,
    z.coerce.number().int().positive().default(30),
  ),
  MOCK_EXTERNAL: z.preprocess(
    emptyToUndefined,
    z.enum(["0", "1"]).default("0"),
  ),
});

export type Env = z.infer<typeof EnvSchema>;

export function parseEnv(raw: Record<string, string | undefined>): Env {
  const parsed = EnvSchema.safeParse(raw);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((issue) => `${issue.path.join(".") || "env"}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid environment variables: ${issues}`);
  }
  return parsed.data;
}

export const env: Env = parseEnv(process.env);
