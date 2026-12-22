import { config } from "dotenv";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Pool } from "pg";
import { assertNotDevDatabase } from "../src/db/url";

config({ path: ".env.local" });

async function main() {
  const testUrl = process.env.DATABASE_URL_TEST;
  if (!testUrl) {
    throw new Error("DATABASE_URL_TEST is not set in .env.local.");
  }

  assertNotDevDatabase(testUrl, "test migrations");

  const pool = new Pool({ connectionString: testUrl });
  try {
    const db = drizzle(pool);
    await migrate(db, { migrationsFolder: "./drizzle" });
    console.log("Applied migrations to test database successfully.");
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error("Test migration failed:", error instanceof Error ? error.message : String(error));
  process.exit(1);
});
