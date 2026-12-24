"use client";

import { useCallback, useState, useSyncExternalStore } from "react";
import { useSWRConfig } from "swr";
import { ChatPanel } from "@/components/chat/ChatPanel";
import { TaskWorkspace } from "@/components/tasks/TaskWorkspace";
import type { AccountMenuUser } from "@/components/ui/AccountMenu";
import { AppHeader } from "@/components/ui/AppHeader";
import {
  readStoredMode,
  saveStoredMode,
  type WorkspaceMode,
} from "@/components/ui/ModeToggle";

export interface WorkspaceShellProps {
  user?: AccountMenuUser | null;
  timeZone: string;
}

function isTasksCacheKey(key: unknown): boolean {
  return typeof key === "string" && key.startsWith("/api/tasks");
}

const modeListeners = new Set<() => void>();

function subscribeMode(callback: () => void) {
  modeListeners.add(callback);
  return () => {
    modeListeners.delete(callback);
  };
}

function notifyModeChange() {
  for (const listener of modeListeners) {
    listener();
  }
}

export function WorkspaceShell({ user = null, timeZone }: WorkspaceShellProps) {
  const { mutate } = useSWRConfig();
  const mode = useSyncExternalStore<WorkspaceMode>(
    subscribeMode,
    readStoredMode,
    () => "classic",
  );
  const [modeAnnouncement, setModeAnnouncement] = useState("");

  const revalidateTasks = useCallback(() => {
    void mutate(isTasksCacheKey);
  }, [mutate]);

  const handleModeChange = useCallback(
    (nextMode: WorkspaceMode) => {
      if (readStoredMode() === nextMode) return;
      saveStoredMode(nextMode);
      notifyModeChange();
      setModeAnnouncement(`Switched to ${nextMode === "classic" ? "Classic" : "Agent"} mode.`);
      if (nextMode === "classic") {
        revalidateTasks();
      }
    },
    [revalidateTasks],
  );

  return (
    <div
      className={
        mode === "agent"
          ? "flex h-dvh flex-col overflow-hidden bg-app"
          : "flex min-h-screen flex-col bg-app"
      }
    >
      <AppHeader user={user} mode={mode} onModeChange={handleModeChange} />

      <div className="sr-only" aria-live="polite">
        {modeAnnouncement}
      </div>

      {/* Keep both modes mounted so Classic filters and Agent chat history survive toggles. */}
      <div hidden={mode !== "classic"} className={mode === "classic" ? "flex-1" : "hidden"}>
        <TaskWorkspace timeZone={timeZone} isVisible={mode === "classic"} />
      </div>

      <div
        hidden={mode !== "agent"}
        className={mode === "agent" ? "flex min-h-0 flex-1 flex-col overflow-hidden" : "hidden"}
      >
        <ChatPanel
          timeZone={timeZone}
          isVisible={mode === "agent"}
          onTasksMutated={revalidateTasks}
        />
      </div>
    </div>
  );
}
