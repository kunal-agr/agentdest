import { afterEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/dev/demo-login/route";
import { assertLocalDevRequest } from "@/lib/dev-demo";
import { ForbiddenError, NotFoundError } from "@/lib/errors";

function makeRequest(url: string, headers: Record<string, string> = {}): Request {
  return new Request(url, { method: "POST", headers });
}

describe("assertLocalDevRequest", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("rejects with NotFoundError outside development (production)", () => {
    vi.stubEnv("NODE_ENV", "production");
    const req = makeRequest("http://localhost:3000/api/dev/demo-login", {
      origin: "http://localhost:3000",
    });
    expect(() => assertLocalDevRequest(req)).toThrow(NotFoundError);
  });

  it("rejects with NotFoundError outside development (test)", () => {
    vi.stubEnv("NODE_ENV", "test");
    const req = makeRequest("http://localhost:3000/api/dev/demo-login", {
      origin: "http://localhost:3000",
    });
    expect(() => assertLocalDevRequest(req)).toThrow(NotFoundError);
  });

  it("rejects non-loopback request URLs even if Host header claims localhost", () => {
    vi.stubEnv("NODE_ENV", "development");
    const req = makeRequest("https://example.com/api/dev/demo-login", {
      host: "localhost:3000",
      origin: "http://localhost:3000",
    });
    expect(() => assertLocalDevRequest(req)).toThrow(ForbiddenError);
  });

  it("rejects non-loopback x-forwarded-host", () => {
    vi.stubEnv("NODE_ENV", "development");
    const req = makeRequest("http://localhost:3000/api/dev/demo-login", {
      origin: "http://localhost:3000",
      "x-forwarded-host": "evil.example.com",
    });
    expect(() => assertLocalDevRequest(req)).toThrow(ForbiddenError);
  });

  it("rejects non-loopback x-forwarded-for", () => {
    vi.stubEnv("NODE_ENV", "development");
    const req = makeRequest("http://localhost:3000/api/dev/demo-login", {
      origin: "http://localhost:3000",
      "x-forwarded-for": "203.0.113.10",
    });
    expect(() => assertLocalDevRequest(req)).toThrow(ForbiddenError);
  });

  it("rejects missing Origin header", () => {
    vi.stubEnv("NODE_ENV", "development");
    const req = makeRequest("http://localhost:3000/api/dev/demo-login");
    expect(() => assertLocalDevRequest(req)).toThrow(ForbiddenError);
  });

  it("rejects mismatched Origin header (different port)", () => {
    vi.stubEnv("NODE_ENV", "development");
    const req = makeRequest("http://localhost:3000/api/dev/demo-login", {
      origin: "http://localhost:4000",
    });
    expect(() => assertLocalDevRequest(req)).toThrow(ForbiddenError);
  });

  it("accepts matching loopback localhost and 127.0.0.1 origins in development", () => {
    vi.stubEnv("NODE_ENV", "development");
    expect(() =>
      assertLocalDevRequest(
        makeRequest("http://localhost:3000/api/dev/demo-login", {
          origin: "http://localhost:3000",
        }),
      ),
    ).not.toThrow();

    expect(() =>
      assertLocalDevRequest(
        makeRequest("http://127.0.0.1:3000/api/dev/demo-login", {
          origin: "http://127.0.0.1:3000",
        }),
      ),
    ).not.toThrow();
  });
});

describe("POST /api/dev/demo-login", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("returns 404 in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const res = await POST(
      makeRequest("http://localhost:3000/api/dev/demo-login", {
        origin: "http://localhost:3000",
      }),
    );
    expect(res.status).toBe(404);
  });

  it("returns 403 for non-loopback request in development", async () => {
    vi.stubEnv("NODE_ENV", "development");
    const res = await POST(
      makeRequest("https://example.com/api/dev/demo-login", {
        host: "localhost:3000",
        origin: "http://localhost:3000",
      }),
    );
    expect(res.status).toBe(403);
  });

  it("returns 404 in development when DATABASE_URL is not todoagent_dev", async () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("VITEST", "");
    vi.stubEnv("DATABASE_URL", "postgresql://postgres:pass@localhost:5432/todoagent_prod");
    const res = await POST(
      makeRequest("http://localhost:3000/api/dev/demo-login", {
        origin: "http://localhost:3000",
      }),
    );
    expect(res.status).toBe(404);
  });
});
