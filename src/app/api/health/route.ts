import { NextResponse } from "next/server";
import { checkDatabaseHealth } from "@/db/client";
import { handleRoute } from "@/lib/http";
import { logger } from "@/lib/logger";

export const dynamic = "force-dynamic";

export const GET = handleRoute(async (_request, { requestId }) => {
  try {
    const connected = await checkDatabaseHealth();
    if (!connected) {
      return NextResponse.json(
        {
          status: "error",
          database: "disconnected",
          timestamp: new Date().toISOString(),
        },
        { status: 503, headers: { "x-request-id": requestId } },
      );
    }

    return NextResponse.json(
      {
        status: "ok",
        database: "connected",
        timestamp: new Date().toISOString(),
      },
      { status: 200, headers: { "x-request-id": requestId } },
    );
  } catch (error) {
    logger.error("Health check database failure", {
      requestId,
      errorName: error instanceof Error ? error.name : "UnknownError",
    });

    return NextResponse.json(
      {
        status: "error",
        database: "disconnected",
        timestamp: new Date().toISOString(),
      },
      { status: 503, headers: { "x-request-id": requestId } },
    );
  }
});
