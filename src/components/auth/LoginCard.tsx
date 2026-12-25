"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, LoaderCircle } from "lucide-react";
import { signIn } from "next-auth/react";

function GoogleBrandMark() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      aria-hidden="true"
      className="shrink-0"
    >
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.3 0 6.08-1.09 8.11-2.96l-3.88-3.05c-1.1.74-2.51 1.18-4.23 1.18-3.25 0-6.01-2.2-6.99-5.15H1.01v3.14C3.03 21.17 7.19 24 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.01 14.02c-.25-.74-.39-1.53-.39-2.34s.14-1.6.39-2.34V6.2H1.01A11.99 11.99 0 0 0 0 11.68c0 1.93.46 3.76 1.01 5.48l4-3.14z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.19 0 3.03 2.83 1.01 6.84l4 3.14c.98-2.95 3.74-5.23 6.99-5.23z"
      />
    </svg>
  );
}

export interface LoginCardProps {
  initialError?: string | null;
  showDemoLogin?: boolean;
}

export function LoginCard({ initialError = null, showDemoLogin = false }: LoginCardProps) {
  const router = useRouter();
  const [isLoading, setIsLoading] = useState(false);
  const [isDemoLoading, setIsDemoLoading] = useState(false);
  const [lastAttempt, setLastAttempt] = useState<"google" | "demo">("google");
  const [error, setError] = useState<string | null>(initialError);

  async function handleGoogleSignIn() {
    setLastAttempt("google");
    setError(null);
    setIsLoading(true);
    try {
      await signIn("google", { redirectTo: "/" });
    } catch {
      setIsLoading(false);
      setError("We couldn't connect to Google sign-in. Please try again.");
    }
  }

  async function handleDemoSignIn() {
    setLastAttempt("demo");
    setError(null);
    setIsDemoLoading(true);
    try {
      const response = await fetch("/api/dev/demo-login", { method: "POST" });
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as {
          error?: { message?: string };
        } | null;
        throw new Error(body?.error?.message ?? "Demo sign-in failed.");
      }
      router.push("/");
      router.refresh();
    } catch (err) {
      setIsDemoLoading(false);
      setError(err instanceof Error ? err.message : "Demo sign-in failed.");
    }
  }

  return (
    <div className="w-full max-w-[380px]">
      <h1 className="font-display text-3xl font-bold tracking-tight text-ink">
        Plan clearly. Get it done.
      </h1>
      <p className="mt-2.5 text-sm leading-6 text-muted">
        Manage tasks yourself or let AgentDest help you take action.
      </p>

      {error && (
        <div
          role="alert"
          className="mt-5 flex items-start gap-2.5 rounded-sm border border-danger/30 bg-danger-bg px-3 py-2.5 text-sm text-danger"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <p>{error}</p>
            <button
              type="button"
              onClick={lastAttempt === "demo" ? handleDemoSignIn : handleGoogleSignIn}
              disabled={isLoading || isDemoLoading}
              className="mt-2 font-medium underline underline-offset-2 hover:opacity-80 disabled:cursor-not-allowed disabled:opacity-60"
            >
              Try again
            </button>
          </div>
        </div>
      )}

      <button
        type="button"
        onClick={handleGoogleSignIn}
        disabled={isLoading || isDemoLoading}
        aria-busy={isLoading}
        className="mt-6 flex h-12 w-full items-center justify-center gap-3 rounded-[10px] border border-google-border bg-google-surface px-4 text-sm font-medium text-google-ink transition-colors duration-150 hover:opacity-95 active:opacity-90 disabled:cursor-not-allowed disabled:opacity-70"
      >
        {isLoading ? (
          <>
            <LoaderCircle className="h-[18px] w-[18px] animate-spin" aria-hidden="true" />
            <span>Connecting to Google…</span>
          </>
        ) : (
          <>
            <GoogleBrandMark />
            <span>Continue with Google</span>
          </>
        )}
      </button>

      {showDemoLogin && (
        <button
          type="button"
          onClick={handleDemoSignIn}
          disabled={isLoading || isDemoLoading}
          aria-busy={isDemoLoading}
          className="mt-3 flex h-11 w-full items-center justify-center gap-2 rounded-[10px] border border-[var(--border)] bg-[var(--surface)] px-4 text-sm font-medium text-ink transition-colors duration-150 hover:bg-[var(--surface-subtle)] disabled:cursor-not-allowed disabled:opacity-70"
        >
          {isDemoLoading ? (
            <>
              <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />
              <span>Signing in as Demo User…</span>
            </>
          ) : (
            <span>Continue as Demo User (local dev only)</span>
          )}
        </button>
      )}

      <p className="mt-4 text-xs leading-5 text-muted">
        Demo app: please do not store sensitive, confidential, or regulated personal data in tasks
        or chat messages.
      </p>
    </div>
  );
}
