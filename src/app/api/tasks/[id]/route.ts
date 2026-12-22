import { NextResponse } from "next/server";
import { getCurrentUserId } from "@/lib/current-user";
import { handleRoute, parseJsonBody } from "@/lib/http";
import { taskService } from "@/services/task.service";
import { taskIdSchema, updateTaskSchema } from "@/validation/task.schema";

interface TaskRouteParams {
  params: Promise<{ id: string }>;
}

export const GET = handleRoute<[TaskRouteParams]>(async (_request, _context, routeParams) => {
  const userId = await getCurrentUserId();
  const { id: rawId } = await routeParams.params;
  const id = taskIdSchema.parse(rawId);
  const task = await taskService.getById(userId, id);

  return NextResponse.json({ task }, { status: 200 });
});

export const PATCH = handleRoute<[TaskRouteParams]>(async (request, _context, routeParams) => {
  const userId = await getCurrentUserId();
  const { id: rawId } = await routeParams.params;
  const id = taskIdSchema.parse(rawId);
  const body = await parseJsonBody(request);
  const input = updateTaskSchema.parse(body);
  const task = await taskService.update(userId, id, input);

  return NextResponse.json({ task }, { status: 200 });
});

export const DELETE = handleRoute<[TaskRouteParams]>(async (_request, _context, routeParams) => {
  const userId = await getCurrentUserId();
  const { id: rawId } = await routeParams.params;
  const id = taskIdSchema.parse(rawId);
  await taskService.delete(userId, id);

  return new NextResponse(null, { status: 204 });
});
