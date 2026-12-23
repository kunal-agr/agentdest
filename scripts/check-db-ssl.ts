import { Pool } from "pg";
import { buildPgPoolConfig } from "../src/db/client";

/**
 * Checks connectivity and verified TLS using process.env.DATABASE_URL only.
 * Prints only "OK" or "FAIL: <code>" — never the URL, message, or stack trace.
 * Does not load .env files.
 */
async function main() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    console.error("FAIL: MISSING_DATABASE_URL");
    process.exit(1);
  }

  let pool: Pool | undefined;
  try {
    const config = buildPgPoolConfig(databaseUrl, { isProduction: true });
    pool = new Pool(config);
    await pool.query("SELECT 1");
    console.log("OK");
  } catch (error) {
    const code =
      typeof error === "object" && error !== null && "code" in error && typeof error.code === "string"
        ? error.code
        : error instanceof Error
          ? error.name
          : "UNKNOWN_ERROR";
    console.error(`FAIL: ${code}`);
    process.exit(1);
  } finally {
    if (pool) {
      await pool.end().catch(() => {});
    }
  }
}

main();
