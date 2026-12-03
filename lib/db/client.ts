import "server-only";

import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres, { type Sql } from "postgres";

import * as schema from "@/lib/db/schema";
import { env } from "@/lib/env";

type GlobalWithDb = typeof globalThis & {
  __inciteSql?: Sql;
  __inciteDb?: PostgresJsDatabase<typeof schema>;
};

const globalForDb = globalThis as GlobalWithDb;

const client: Sql =
  globalForDb.__inciteSql ?? postgres(env.DATABASE_URL, { prepare: false });

export const db: PostgresJsDatabase<typeof schema> =
  globalForDb.__inciteDb ?? drizzle(client, { schema });

if (process.env.NODE_ENV !== "production") {
  globalForDb.__inciteSql = client;
  globalForDb.__inciteDb = db;
}

export async function closeDb(): Promise<void> {
  await client.end();
}

