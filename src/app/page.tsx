import { redirect } from "next/navigation";
import { WorkspaceShell } from "@/components/WorkspaceShell";
import { getCurrentUser } from "@/lib/current-user";
import { getEnv } from "@/lib/env";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login");
  }

  const timeZone = getEnv().APP_TIMEZONE;

  return <WorkspaceShell user={user} timeZone={timeZone} />;
}
