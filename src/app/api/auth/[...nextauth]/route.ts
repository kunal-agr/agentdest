import type { NextRequest } from "next/server";
import { getAuthHandlers } from "@/lib/auth";

export async function GET(request: NextRequest) {
  return getAuthHandlers().GET(request);
}

export async function POST(request: NextRequest) {
  return getAuthHandlers().POST(request);
}
