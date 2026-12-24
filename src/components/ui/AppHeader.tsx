"use client";

import { ListTodo } from "lucide-react";
import { AccountMenu, type AccountMenuUser } from "@/components/ui/AccountMenu";
import { ModeToggle, type WorkspaceMode } from "@/components/ui/ModeToggle";
import { ThemeToggle } from "@/components/ui/ThemeToggle";

export interface AppHeaderProps {
  user?: AccountMenuUser | null;
  mode?: WorkspaceMode;
  onModeChange?: (mode: WorkspaceMode) => void;
}

export function AppHeader({ user = null, mode, onModeChange }: AppHeaderProps) {
  return (
    <header className="sticky top-0 z-20 border-b border-line bg-app/95 backdrop-blur-sm">
      <div className="mx-auto flex h-16 max-w-[1120px] items-center justify-between gap-1.5 px-4 sm:gap-3 sm:px-8">
        <div className="flex shrink-0 items-center gap-2.5 sm:min-w-0">
          <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-sm bg-lime text-lime-ink">
            <ListTodo className="h-[18px] w-[18px]" strokeWidth={2} aria-hidden="true" />
          </span>
          <span className="hidden truncate font-display text-lg font-bold tracking-tight text-ink sm:inline">
            AgentDest
          </span>
        </div>

        <div className="flex min-w-0 flex-1 items-center justify-end gap-1.5 sm:flex-none sm:gap-2.5">
          {mode !== undefined && onModeChange !== undefined ? (
            <div data-slot="mode-toggle" className="min-w-0 flex-1 sm:flex-none">
              <ModeToggle mode={mode} onModeChange={onModeChange} />
            </div>
          ) : null}
          <ThemeToggle />
          {user && <AccountMenu user={user} />}
        </div>
      </div>
    </header>
  );
}
