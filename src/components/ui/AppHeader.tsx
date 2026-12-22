"use client";

import { ListTodo } from "lucide-react";
import { AccountMenu, type AccountMenuUser } from "@/components/ui/AccountMenu";
import { ThemeToggle } from "@/components/ui/ThemeToggle";

export interface AppHeaderProps {
  user?: AccountMenuUser | null;
}

export function AppHeader({ user = null }: AppHeaderProps) {
  return (
    <header className="sticky top-0 z-20 border-b border-line bg-app/95 backdrop-blur-sm">
      <div className="mx-auto flex h-16 max-w-[1120px] items-center justify-between gap-3 px-4 sm:px-8">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-sm bg-lime text-lime-ink">
            <ListTodo className="h-[18px] w-[18px]" strokeWidth={2} aria-hidden="true" />
          </span>
          <span className="truncate font-display text-lg font-bold tracking-tight text-ink">
            AgentDest
          </span>
        </div>

        <div className="flex items-center gap-2.5">
          {/* Reserved slot for the Classic / Agent mode toggle (Phase 4). */}
          <div data-slot="mode-toggle" className="hidden" aria-hidden="true" />
          <ThemeToggle />
          {user && <AccountMenu user={user} />}
        </div>
      </div>
    </header>
  );
}
