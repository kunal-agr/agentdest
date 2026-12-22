import { config } from "dotenv";
import { assertNotDevDatabase } from "@/db/url";

config({ path: ".env.local" });

const testUrl = process.env.DATABASE_URL_TEST;
if (!testUrl) {
  throw new Error("DATABASE_URL_TEST is required in .env.local to run integration tests.");
}

assertNotDevDatabase(testUrl, "integration tests");
process.env.DATABASE_URL = testUrl;
