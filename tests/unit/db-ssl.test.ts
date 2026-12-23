import ConnectionParameters from "pg/lib/connection-parameters";
import { describe, expect, it } from "vitest";
import { buildPgPoolConfig } from "@/db/client";
import { SUPABASE_CA_CERT } from "@/db/supabase-ca";

describe("buildPgPoolConfig (verified TLS for remote Postgres)", () => {
  it("keeps the bundled Supabase CA certificate in exact PEM format", () => {
    expect(SUPABASE_CA_CERT.startsWith("-----BEGIN CERTIFICATE-----\n")).toBe(true);
    expect(SUPABASE_CA_CERT.endsWith("\n-----END CERTIFICATE-----")).toBe(true);
  });

  it("does not enable SSL for local hosts or Unix sockets", () => {
    const localUrls = [
      "postgres://user:pass@localhost:5432/todoagent_dev",
      "postgres://user:pass@127.0.0.1:5432/todoagent_test",
      "postgres://user:pass@[::1]:5432/todoagent_test",
    ];

    for (const url of localUrls) {
      const config = buildPgPoolConfig(url, { isProduction: false });
      expect(config.ssl).toBeUndefined();
      expect(config.connectionString).toBe(url);
      expect(config.max).toBe(10);
    }

    const socketConfig = buildPgPoolConfig("/var/run/postgresql todoagent_dev");
    expect(socketConfig.ssl).toBeUndefined();
  });

  it("sets ca + rejectUnauthorized: true and strips sslmode/ssl* params for remote hosts", () => {
    const url =
      "postgresql://app.ref:secret@aws-0-ap-south-1.pooler.supabase.com:6543/postgres?sslmode=require&pgbouncer=true";
    const config = buildPgPoolConfig(url, { isProduction: true });

    expect(config.max).toBe(5);
    expect(config.idleTimeoutMillis).toBe(30_000);
    expect(config.connectionTimeoutMillis).toBe(5_000);
    expect(config.ssl).toEqual({
      ca: SUPABASE_CA_CERT,
      rejectUnauthorized: true,
    });

    const parsed = new URL(config.connectionString ?? "");
    expect(parsed.searchParams.has("sslmode")).toBe(false);
    expect(parsed.searchParams.get("pgbouncer")).toBe("true");
  });

  it("strips all SSL query params and preserves ca + rejectUnauthorized through pg ConnectionParameters", () => {
    const url =
      "postgresql://app.ref:secret@aws-0-ap-south-1.pooler.supabase.com:6543/postgres?sslmode=verify-full&ssl=true&sslrootcert=/tmp/ca.crt&sslcert=/tmp/c.crt&sslkey=/tmp/k.key&sslnegotiation=direct&application_name=todo";
    const config = buildPgPoolConfig(url, { isProduction: true });

    const parsed = new URL(config.connectionString ?? "");
    for (const param of [
      "sslmode",
      "ssl",
      "sslrootcert",
      "sslcert",
      "sslkey",
      "sslnegotiation",
    ]) {
      expect(parsed.searchParams.has(param)).toBe(false);
    }
    expect(parsed.searchParams.get("application_name")).toBe("todo");

    // Prove pg's own ConnectionParameters does NOT overwrite config.ssl
    const params = new ConnectionParameters(config);
    expect(params.ssl).toEqual({
      ca: SUPABASE_CA_CERT,
      rejectUnauthorized: true,
    });
  });

  it("preserves percent-encoded user and password characters unchanged", () => {
    const encodedUser = "user%2Bpooler.ref";
    const encodedPassword = "p%40ss%3Aw%2Frd%231%25ok";
    const url = `postgresql://${encodedUser}:${encodedPassword}@aws-0-ap-south-1.pooler.supabase.com:6543/postgres?sslmode=require`;

    const config = buildPgPoolConfig(url, { isProduction: true });
    expect(config.connectionString).toBe(
      `postgresql://${encodedUser}:${encodedPassword}@aws-0-ap-south-1.pooler.supabase.com:6543/postgres`,
    );

    const params = new ConnectionParameters(config);
    expect(params.user).toBe("user+pooler.ref");
    expect(params.password).toBe("p@ss:w/rd#1%ok");
  });

  it("throws a generic error for malformed URLs without leaking the input", () => {
    const fakeSecretUrl = "not-a-url-containing-super-secret-password";
    expect(() => buildPgPoolConfig(fakeSecretUrl)).toThrow("Invalid DATABASE_URL format.");
    expect(() => buildPgPoolConfig(fakeSecretUrl)).not.toThrow(/super-secret-password/);
  });
});
