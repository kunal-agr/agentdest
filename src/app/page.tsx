import { TaskWorkspace } from "@/components/tasks/TaskWorkspace";
import { AppHeader } from "@/components/ui/AppHeader";
import { getEnv } from "@/lib/env";

export const dynamic = "force-dynamic";

export default function HomePage() {
  const timeZone = getEnv().APP_TIMEZONE;

  return (
    <div className="min-h-screen bg-app">
      <AppHeader />
      <TaskWorkspace timeZone={timeZone} />
    </div>
  );
}
