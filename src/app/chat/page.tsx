import { redirect } from "next/navigation";
import { TempChatClient } from "@/components/chat/TempChatClient";
import { AppHeader } from "@/components/ui/AppHeader";
import { getCurrentUser } from "@/lib/current-user";

export const dynamic = "force-dynamic";

/**
 * Temporary preview chat page (text-only display; tools run server-side).
 * Will be replaced by the Classic / Agent mode toggle workspace in Phase 4.
 */
export default async function ChatPage() {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login");
  }

  return (
    <div className="flex min-h-screen flex-col bg-app">
      <AppHeader user={user} />
      <TempChatClient />
    </div>
  );
}
