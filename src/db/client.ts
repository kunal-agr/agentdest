import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool, type PoolConfig } from "pg";
import * as schema from "@/db/schema";
import { SUPABASE_CA_CERT } from "@/db/supabase-ca";
import { resolveDatabaseUrl } from "@/db/url";

export type Database = NodePgDatabase<typeof schema>;

const LOCAL_DB_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);
const SSL_QUERY_PARAMS = [
  "sslmode",
  "ssl",
  "sslcert",
  "sslkey",
  "sslrootcert",
  "sslnegotiation",
] as const;

export interface BuildPgPoolConfigOptions {
  isProduction?: boolean;
  ca?: string;
}

/**
 * Builds a node-postgres PoolConfig with verified TLS for remote hosts and
 * no SSL for local dev/test hosts. Strips SSL query params from remote URLs
 * because pg's ConnectionParameters replaces config.ssl whenever sslmode/ssl*
 * is present in connectionString.
 */
export function buildPgPoolConfig(
  connectionString: string,
  options: BuildPgPoolConfigOptions = {},
): PoolConfig {
  const isProduction = options.isProduction ?? process.env.NODE_ENV === "production";
  const baseConfig: PoolConfig = {
    max: isProduction ? 5 : 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
  };

  if (connectionString.startsWith("/")) {
    return { ...baseConfig, connectionString };
  }

  let parsed: URL;
  try {
    parsed = new URL(connectionString);
  } catch {
    throw new Error("Invalid DATABASE_URL format.");
  }

  if (LOCAL_DB_HOSTS.has(parsed.hostname.toLowerCase())) {
    return { ...baseConfig, connectionString };
  }

  for (const param of SSL_QUERY_PARAMS) {
    parsed.searchParams.delete(param);
  }

  return {
    ...baseConfig,
    connectionString: parsed.toString(),
    ssl: {
      ca: options.ca ?? SUPABASE_CA_CERT,
      rejectUnauthorized: true,
    },
  };
}

const globalForDb = globalThis as typeof globalThis & {
  __todoAgentPool?: Pool;
  __todoAgentDb?: Database;
};

function getPool(): Pool {
  if (!globalForDb.__todoAgentPool) {
    globalForDb.__todoAgentPool = new Pool(buildPgPoolConfig(resolveDatabaseUrl()));
  }
  return globalForDb.__todoAgentPool;
}

export function getDb(): Database {
  if (!globalForDb.__todoAgentDb) {
    globalForDb.__todoAgentDb = drizzle(getPool(), { schema });
  }
  return globalForDb.__todoAgentDb;
}

export async function checkDatabaseHealth(): Promise<boolean> {
  const pool = getPool();
  const result = await pool.query("SELECT 1 AS ok");
  return result.rows.length === 1;
}

export async function closeDbPool(): Promise<void> {
  if (globalForDb.__todoAgentPool) {
    await globalForDb.__todoAgentPool.end();
    globalForDb.__todoAgentPool = undefined;
    globalForDb.__todoAgentDb = undefined;
  }
}

export { assertNotDevDatabase, resolveDatabaseUrl } from "@/db/url";
