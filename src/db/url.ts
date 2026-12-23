const DEV_DB_NAME = "todoagent_dev";

function getDatabaseName(connectionString: string): string {
  const parsed = new URL(connectionString);
  return parsed.pathname.replace(/^\//, "").toLowerCase();
}

export function assertNotDevDatabase(connectionString: string, context = "tests"): void {
  const dbName = getDatabaseName(connectionString);
  if (dbName === DEV_DB_NAME) {
    throw new Error(
      `Refusing to run ${context} against ${DEV_DB_NAME}. Configure DATABASE_URL_TEST to point to todoagent_test.`,
    );
  }
}

export function assertDevDatabase(connectionString: string, context = "agent CLI"): void {
  const dbName = getDatabaseName(connectionString);
  if (dbName !== DEV_DB_NAME) {
    throw new Error(
      `Refusing to run ${context} against "${dbName || "unknown"}". Expected ${DEV_DB_NAME}.`,
    );
  }
}

export function resolveTestDatabaseUrl(
  env: NodeJS.ProcessEnv = process.env,
  context = "tests",
): string {
  const testUrl = env.DATABASE_URL_TEST;
  if (!testUrl) {
    throw new Error(
      `DATABASE_URL_TEST is required to run ${context} against todoagent_test (never falls back to DATABASE_URL).`,
    );
  }
  assertNotDevDatabase(testUrl, context);
  return testUrl;
}

export function resolveDatabaseUrl(): string {
  const isTestEnv = process.env.NODE_ENV === "test" || process.env.VITEST === "true";

  if (isTestEnv) {
    return resolveTestDatabaseUrl(process.env, "tests");
  }

  const devUrl = process.env.DATABASE_URL;
  if (!devUrl) {
    throw new Error("DATABASE_URL is required.");
  }
  return devUrl;
}
