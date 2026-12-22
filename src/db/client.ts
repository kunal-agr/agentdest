import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "@/db/schema";
import { resolveDatabaseUrl } from "@/db/url";

export type Database = NodePgDatabase<typeof schema>;

const globalForDb = globalThis as typeof globalThis & {
  __todoAgentPool?: Pool;
  __todoAgentDb?: Database;
};

function getPool(): Pool {
  if (!globalForDb.__todoAgentPool) {
    globalForDb.__todoAgentPool = new Pool({
      connectionString: resolveDatabaseUrl(),
    });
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
