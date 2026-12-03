import "server-only";

import { incrementRateLimit } from "@/lib/db/queries";
import { env } from "@/lib/env";
import { AppError } from "@/lib/errors";
import { sha256 } from "@/lib/hash";

export function getClientIp(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  return "local";
}

export async function enforceRateLimit(headers: Headers): Promise<void> {
  const ip = getClientIp(headers);
  const ipHash = sha256(ip + env.IP_HASH_SALT);
  const count = await incrementRateLimit(ipHash);
  if (count > env.DAILY_ANALYSIS_LIMIT) {
    throw new AppError(
      "RATE_LIMITED",
      "You've hit today's limit. Please come back tomorrow.",
    );
  }
}

