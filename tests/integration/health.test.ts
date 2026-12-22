import { afterAll, describe, expect, it } from "vitest";
import { GET } from "@/app/api/health/route";
import { closeDbPool, getDb } from "@/db/client";
import { tasks } from "@/db/schema";

describe("GET /api/health integration (NFR-PORT-001)", () => {
  afterAll(async () => {
    await closeDbPool();
  });

  it("reports database connected against todoagent_test and can query tasks table", async () => {
    const response = await GET(new Request("http://localhost:3000/api/health"));
    expect(response.status).toBe(200);

    const body = await response.json();
    expect(body.status).toBe("ok");
    expect(body.database).toBe("connected");
    expect(response.headers.get("x-request-id")).toBeTruthy();

    const rows = await getDb().select().from(tasks).limit(1);
    expect(Array.isArray(rows)).toBe(true);
  });
});
