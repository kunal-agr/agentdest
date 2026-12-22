"use client";

import { useEffect, useSyncExternalStore } from "react";
import { Monitor, Moon, Sun } from "lucide-react";
import {
  applyThemePreference,
  readThemePreference,
  saveThemePreference,
  type ThemePreference,
} from "@/lib/theme";

const OPTIONS: Array<{
  value: ThemePreference;
  label: string;
  Icon: typeof Sun;
}> = [
  { value: "light", label: "Light theme", Icon: Sun },
  { value: "system", label: "System theme", Icon: Monitor },
  { value: "dark", label: "Dark theme", Icon: Moon },
];

const listeners = new Set<() => void>();

function subscribeTheme(callback: () => void): () => void {
  listeners.add(callback);
  const handleStorage = () => callback();
  window.addEventListener("storage", handleStorage);
  return () => {
    listeners.delete(callback);
    window.removeEventListener("storage", handleStorage);
  };
}

function getServerSnapshot(): ThemePreference {
  return "system";
}

function notifyThemeListeners(): void {
  for (const listener of listeners) {
    listener();
  }
}

export function ThemeToggle() {
  const preference = useSyncExternalStore(
    subscribeTheme,
    readThemePreference,
    getServerSnapshot,
  );

  useEffect(() => {
    applyThemePreference(preference);
  }, [preference]);

  useEffect(() => {
    if (preference !== "system" || typeof window === "undefined") return;
    if (typeof window.matchMedia !== "function") return;

    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const handleChange = () => {
      applyThemePreference("system");
    };

    media.addEventListener("change", handleChange);
    return () => media.removeEventListener("change", handleChange);
  }, [preference]);

  function handleSelect(next: ThemePreference) {
    saveThemePreference(next);
    applyThemePreference(next);
    notifyThemeListeners();
  }

  return (
    <div
      role="group"
      aria-label="Theme preference"
      className="inline-flex h-10 items-center rounded-[10px] border border-line bg-subtle p-1"
    >
      {OPTIONS.map(({ value, label, Icon }) => {
        const active = preference === value;
        return (
          <button
            key={value}
            type="button"
            aria-label={label}
            aria-pressed={active}
            title={label}
            onClick={() => handleSelect(value)}
            className={`inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-sm transition-[background-color,color,border-color] duration-150 ease-[var(--ease-ui)] ${
              active
                ? "border border-line bg-raised text-ink"
                : "border border-transparent text-muted hover:text-ink"
            }`}
          >
            <Icon className="h-4 w-4" strokeWidth={1.8} aria-hidden="true" />
          </button>
        );
      })}
    </div>
  );
}
