import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

/**
 * Legacy temporary Phase 2 route; Phase 4 unifies Classic and Agent modes at `/`.
 */
export default function ChatPage() {
  redirect("/");
}
