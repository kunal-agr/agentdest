import { randomBytes } from "node:crypto";
import { assertDevDatabase, resolveDatabaseUrl } from "@/db/url";
import { DEMO_SESSION_TTL_MS, DEMO_USER_EMAIL } from "@/lib/dev-demo";
import { NotFoundError } from "@/lib/errors";
import { findUserByEmail, insertDemoSession } from "@/repositories/demo-session.repository";

export interface CreatedDemoSession {
  sessionToken: string;
  expires: Date;
  user: {
    email: string | null;
    name: string | null;
  };
}

export async function createDemoSession(): Promise<CreatedDemoSession> {
  if (process.env.NODE_ENV !== "development") {
    throw new NotFoundError("Not found.");
  }

  try {
    assertDevDatabase(resolveDatabaseUrl(), "demo login");
  } catch {
    throw new NotFoundError("Not found.");
  }

  const demoUser = await findUserByEmail(DEMO_USER_EMAIL);
  if (!demoUser) {
    throw new NotFoundError(
      "Demo user is not seeded yet. Run `npx tsx scripts/seed-demo.ts` first.",
    );
  }

  const sessionToken = randomBytes(32).toString("hex");
  const expires = new Date(Date.now() + DEMO_SESSION_TTL_MS);

  await insertDemoSession({
    sessionToken,
    userId: demoUser.id,
    expires,
  });

  return {
    sessionToken,
    expires,
    user: {
      email: demoUser.email,
      name: demoUser.name,
    },
  };
}
