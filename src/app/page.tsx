import { redirect } from "next/navigation";
import { TaskWorkspace } from "@/components/tasks/TaskWorkspace";
import { AppHeader } from "@/components/ui/AppHeader";
import { getCurrentUser } from "@/lib/current-user";
import { getEnv } from "@/lib/env";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login");
  }

  const timeZone = getEnv().APP_TIMEZONE;

  return (
    <div className="min-h-screen bg-app">
      <AppHeader user={user} />
      <TaskWorkspace timeZone={timeZone} />
    </div>
  );
}
