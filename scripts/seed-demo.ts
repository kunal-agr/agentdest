import "dotenv/config";
import dotenv from "dotenv";
import { eq } from "drizzle-orm";
import { closeDbPool, getDb } from "@/db/client";
import {
  chatUsageEvents,
  conversations,
  pendingActions,
  sessions,
  tasks,
  users,
} from "@/db/schema";
import { assertDevDatabase } from "@/db/url";

dotenv.config({ path: ".env.local", override: false });

export const DEMO_USER_EMAIL = "demo@todoagent.local";
export const DEMO_USER_NAME = "Demo Audit User";

function offsetDays(base: Date, days: number, hour: number, minute = 0): Date {
  const next = new Date(base);
  next.setDate(next.getDate() + days);
  next.setHours(hour, minute, 0, 0);
  return next;
}

function buildSampleTasks(userId: string, now: Date) {
  return [
    {
      userId,
      title: "Review quarterly budget spreadsheet and flag unusual expenses",
      description:
        "Focus on cloud hosting, SaaS renewals, and contractor hours before Thursday's finance sync.",
      priority: "HIGH" as const,
      completed: false,
      dueDate: offsetDays(now, -2, 17, 0),
    },
    {
      userId,
      title: "Submit electricity bill payment before late fee applies",
      description: "Pay via net banking and save the PDF receipt.",
      priority: "HIGH" as const,
      completed: false,
      dueDate: offsetDays(now, -1, 18, 0),
    },
    {
      userId,
      title: "Prepare demo agenda for the product design walkthrough",
      description: "Include desktop, tablet, and 360px mobile screenshots plus open UX questions.",
      priority: "HIGH" as const,
      completed: false,
      dueDate: offsetDays(now, 0, 19, 30),
    },
    {
      userId,
      title: "Buy groceries (milk, eggs, spinach, sourdough bread, coffee beans)",
      description: "Check the pantry first so we do not double-buy staples.",
      priority: "MEDIUM" as const,
      completed: false,
      dueDate: offsetDays(now, 0, 21, 0),
    },
    {
      userId,
      title: "Call dentist to reschedule annual checkup",
      description: "Prefer a morning slot next week.",
      priority: "MEDIUM" as const,
      completed: false,
      dueDate: offsetDays(now, 1, 11, 0),
    },
    {
      userId,
      title: "Draft onboarding checklist for new frontend engineers joining next sprint",
      description:
        "Cover local Postgres setup, running unit and integration tests, checking design tokens in docs/DESIGN.md, and opening a small first PR.",
      priority: "MEDIUM" as const,
      completed: false,
      dueDate: offsetDays(now, 3, 15, 0),
    },
    {
      userId,
      title: "Organize shared project drive and archive completed Q3 decks",
      description: null,
      priority: "LOW" as const,
      completed: false,
      dueDate: offsetDays(now, 7, 16, 0),
    },
    {
      userId,
      title: "Read chapter 4 of Designing Data-Intensive Applications",
      description: "Take brief notes on schema evolution and backward compatibility.",
      priority: "LOW" as const,
      completed: false,
      dueDate: null,
    },
    {
      userId,
      title: "Verify backup restore steps on a temporary local scratch database",
      description: null,
      priority: "LOW" as const,
      completed: false,
      dueDate: null,
    },
    {
      userId,
      title: "Book train tickets for weekend family visit",
      description: "Confirmed window seat for Friday evening.",
      priority: "MEDIUM" as const,
      completed: true,
      dueDate: offsetDays(now, -3, 10, 0),
    },
    {
      userId,
      title: "Clean up stale browser bookmarks and reading list",
      description: null,
      priority: "LOW" as const,
      completed: true,
      dueDate: offsetDays(now, -5, 20, 0),
    },
    {
      userId,
      title: "Share meeting notes with the engineering team",
      description: "Posted summary and action items in the team channel.",
      priority: "HIGH" as const,
      completed: true,
      dueDate: offsetDays(now, -1, 14, 0),
    },
  ];
}

async function run(): Promise<void> {
  if (process.env.NODE_ENV === "production") {
    throw new Error("Refusing to seed demo user when NODE_ENV=production.");
  }

  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error("DATABASE_URL is required.");
  }
  assertDevDatabase(databaseUrl, "demo seed");

  const args = new Set(process.argv.slice(2));
  const emptyMode = args.has("--empty");
  const clearSessions = args.has("--clear-sessions");

  const db = getDb();

  let [demoUser] = await db
    .select({ id: users.id, email: users.email, name: users.name })
    .from(users)
    .where(eq(users.email, DEMO_USER_EMAIL))
    .limit(1);

  if (!demoUser) {
    [demoUser] = await db
      .insert(users)
      .values({
        name: DEMO_USER_NAME,
        email: DEMO_USER_EMAIL,
        emailVerified: new Date(),
      })
      .returning({ id: users.id, email: users.email, name: users.name });
  } else if (demoUser.name !== DEMO_USER_NAME) {
    [demoUser] = await db
      .update(users)
      .set({ name: DEMO_USER_NAME })
      .where(eq(users.id, demoUser.id))
      .returning({ id: users.id, email: users.email, name: users.name });
  }

  await db.transaction(async (tx) => {
    await tx.delete(pendingActions).where(eq(pendingActions.userId, demoUser.id));
    await tx.delete(conversations).where(eq(conversations.userId, demoUser.id));
    await tx.delete(chatUsageEvents).where(eq(chatUsageEvents.userId, demoUser.id));
    await tx.delete(tasks).where(eq(tasks.userId, demoUser.id));
    if (clearSessions) {
      await tx.delete(sessions).where(eq(sessions.userId, demoUser.id));
    }

    if (!emptyMode) {
      await tx.insert(tasks).values(buildSampleTasks(demoUser.id, new Date()));
    }
  });

  if (emptyMode) {
    console.log(
      `Demo user ready (${DEMO_USER_EMAIL}): cleared tasks and conversations for empty-state auditing.`,
    );
  } else {
    console.log(
      `Demo user ready (${DEMO_USER_EMAIL}): seeded 12 sample tasks (9 pending, 3 completed).`,
    );
  }
}

run()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDbPool();
  });
