import { NextResponse } from "next/server";
import { getCurrentUserId } from "@/lib/current-user";
import { handleRoute } from "@/lib/http";
import { taskService } from "@/services/task.service";
import { taskIdSchema } from "@/validation/task.schema";

interface CompleteTaskRouteParams {
  params: Promise<{ id: string }>;
}

export const POST = handleRoute<[CompleteTaskRouteParams]>(
  async (_request, _context, routeParams) => {
    const userId = await getCurrentUserId();
    const { id: rawId } = await routeParams.params;
    const id = taskIdSchema.parse(rawId);
    const task = await taskService.complete(userId, id);

    return NextResponse.json({ task }, { status: 200 });
  },
);
