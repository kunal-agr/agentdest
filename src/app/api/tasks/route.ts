import { NextResponse } from "next/server";
import { getCurrentUserId } from "@/lib/current-user";
import { handleRoute, parseJsonBody } from "@/lib/http";
import { taskService } from "@/services/task.service";
import { createTaskSchema, listTasksQuerySchema } from "@/validation/task.schema";

export const GET = handleRoute(async (request) => {
  const userId = await getCurrentUserId();
  const url = new URL(request.url);

  const rawQuery: Record<string, string | undefined> = {
    status: url.searchParams.get("status") ?? undefined,
    priority: url.searchParams.get("priority") ?? undefined,
    dueBefore: url.searchParams.get("dueBefore") ?? undefined,
    dueAfter: url.searchParams.get("dueAfter") ?? undefined,
    q: url.searchParams.get("q") ?? undefined,
    sortBy: url.searchParams.get("sortBy") ?? undefined,
    sortOrder: url.searchParams.get("sortOrder") ?? undefined,
    limit: url.searchParams.get("limit") ?? undefined,
  };

  const query = listTasksQuerySchema.parse(rawQuery);
  const tasks = await taskService.list(userId, query);

  return NextResponse.json({ tasks }, { status: 200 });
});

export const POST = handleRoute(async (request) => {
  const userId = await getCurrentUserId();
  const body = await parseJsonBody(request);
  const input = createTaskSchema.parse(body);
  const task = await taskService.create(userId, input);

  return NextResponse.json({ task }, { status: 201 });
});
