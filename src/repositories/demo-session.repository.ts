import { eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { sessions, users } from "@/db/schema";

export interface DemoUserRecord {
  id: string;
  email: string | null;
  name: string | null;
}

export async function findUserByEmail(email: string): Promise<DemoUserRecord | null> {
  const db = getDb();
  const [user] = await db
    .select({ id: users.id, email: users.email, name: users.name })
    .from(users)
    .where(eq(users.email, email))
    .limit(1);
  return user ?? null;
}

export async function insertDemoSession(input: {
  sessionToken: string;
  userId: string;
  expires: Date;
}): Promise<void> {
  const db = getDb();
  await db.insert(sessions).values(input);
}
