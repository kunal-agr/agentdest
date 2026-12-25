import { NextResponse } from "next/server";
import { DEMO_SESSION_COOKIE_NAME, assertLocalDevRequest } from "@/lib/dev-demo";
import { handleRoute } from "@/lib/http";
import { createDemoSession } from "@/services/demo-session.service";

export const POST = handleRoute(async (request) => {
  assertLocalDevRequest(request);

  const created = await createDemoSession();

  const response = NextResponse.json({
    ok: true,
    user: created.user,
    expiresAt: created.expires.toISOString(),
  });

  // Matches Auth.js v5 HTTP localhost cookie defaults (@auth/core/lib/utils/cookie.js).
  response.cookies.set(DEMO_SESSION_COOKIE_NAME, created.sessionToken, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: false,
    expires: created.expires,
  });

  return response;
});
