"use client";

import { useEffect, useRef, useState } from "react";
import { LogOut } from "lucide-react";
import { signOut } from "next-auth/react";

export interface AccountMenuUser {
  id: string;
  name: string | null;
  email: string | null;
  image: string | null;
}

function getInitials(name: string | null, email: string | null): string {
  const source = (name ?? email ?? "U").trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0] ?? ""}${parts[1][0] ?? ""}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export function AccountMenu({ user }: { user: AccountMenuUser }) {
  const [open, setOpen] = useState(false);
  const [imageFailed, setImageFailed] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const signOutRef = useRef<HTMLButtonElement>(null);

  const initials = getInitials(user.name, user.email);
  const displayName = user.name?.trim() || "Account";

  useEffect(() => {
    if (!open) {
      return;
    }

    function handlePointerDown(event: PointerEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
      }
    }

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  useEffect(() => {
    if (open) {
      signOutRef.current?.focus();
    }
  }, [open]);

  function handleTriggerKeyDown(event: React.KeyboardEvent<HTMLButtonElement>) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      setOpen(true);
    }
  }

  function handleMenuKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      signOutRef.current?.focus();
    }
  }

  async function handleSignOut() {
    setIsSigningOut(true);
    try {
      await signOut({ redirectTo: "/login" });
    } catch {
      setIsSigningOut(false);
    }
  }

  const showImage = Boolean(user.image) && !imageFailed;

  return (
    <div ref={containerRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        aria-label="Open account menu"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        onKeyDown={handleTriggerKeyDown}
        className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition-colors duration-150 hover:bg-raised sm:h-10 sm:w-10"
      >
        <span className="inline-flex h-9 w-9 items-center justify-center overflow-hidden rounded-full border-2 border-surface bg-subtle text-xs font-semibold text-ink sm:h-8 sm:w-8">
          {showImage ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={user.image ?? ""}
              alt={displayName}
              referrerPolicy="no-referrer"
              onError={() => setImageFailed(true)}
              className="h-full w-full object-cover"
            />
          ) : (
            <span aria-hidden="true">{initials}</span>
          )}
        </span>
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Account menu"
          onKeyDown={handleMenuKeyDown}
          className="absolute right-0 mt-2 w-[220px] rounded-md border border-line bg-raised p-1.5 shadow-panel"
        >
          <div className="border-b border-line px-2.5 py-2">
            <p className="truncate text-sm font-medium text-ink">{displayName}</p>
            {user.email && <p className="truncate text-xs text-muted">{user.email}</p>}
          </div>

          <button
            ref={signOutRef}
            type="button"
            role="menuitem"
            disabled={isSigningOut}
            onClick={handleSignOut}
            className="mt-1 flex h-10 w-full items-center gap-2 rounded-sm px-2.5 text-left text-sm text-ink transition-colors duration-150 hover:bg-subtle disabled:cursor-not-allowed disabled:text-muted"
          >
            <LogOut className="h-4 w-4 text-muted" aria-hidden="true" />
            <span>{isSigningOut ? "Signing out…" : "Sign out"}</span>
          </button>
        </div>
      )}
    </div>
  );
}
