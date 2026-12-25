import { redirect } from "next/navigation";
import { ListTodo } from "lucide-react";
import { LoginCard } from "@/components/auth/LoginCard";
import { getCurrentUser } from "@/lib/current-user";

export const dynamic = "force-dynamic";

function mapAuthError(errorCode?: string): string | null {
  if (!errorCode) {
    return null;
  }
  if (errorCode === "AccessDenied") {
    return "Sign-in was canceled or access was denied. Please try again.";
  }
  return "Google sign-in couldn't be completed. Please try again.";
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string | string[] }>;
}) {
  const user = await getCurrentUser();
  if (user) {
    redirect("/");
  }

  const params = await searchParams;
  const rawError = Array.isArray(params.error) ? params.error[0] : params.error;
  const initialError = mapAuthError(rawError);

  return (
    <div className="flex min-h-screen flex-col bg-app">
      <header className="px-5 py-5 sm:px-8">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-sm bg-lime text-lime-ink">
            <ListTodo className="h-[18px] w-[18px]" strokeWidth={2} aria-hidden="true" />
          </span>
          <span className="font-display text-lg font-bold tracking-tight text-ink">
            AgentDest
          </span>
        </div>
      </header>

      <main className="flex flex-1 items-center justify-center px-5 pb-16">
        <LoginCard
          initialError={initialError}
          showDemoLogin={process.env.NODE_ENV === "development"}
        />
      </main>
    </div>
  );
}
