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

  const currentOption = OPTIONS.find((option) => option.value === preference) ?? OPTIONS[1];
  const currentIndex = OPTIONS.findIndex((option) => option.value === preference);
  const nextOption = OPTIONS[(currentIndex + 1) % OPTIONS.length] ?? OPTIONS[0];
  const CurrentIcon = currentOption.Icon;

  return (
    <>
      <button
        type="button"
        aria-label={`Theme: ${currentOption.label}. Switch to ${nextOption.label}`}
        title={`${currentOption.label} — tap to switch to ${nextOption.label}`}
        onClick={() => handleSelect(nextOption.value)}
        className="inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-[10px] border border-line bg-subtle text-ink transition-[background-color,color,border-color] duration-150 ease-[var(--ease-ui)] hover:bg-raised sm:hidden"
      >
        <CurrentIcon className="h-4 w-4" strokeWidth={1.8} aria-hidden="true" />
      </button>

      <div
        role="group"
        aria-label="Theme preference"
        className="hidden h-12 shrink-0 items-center rounded-[10px] border border-line bg-subtle p-1 sm:inline-flex lg:h-10"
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
              className={`inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-sm transition-[background-color,color,border-color] duration-150 ease-[var(--ease-ui)] lg:h-8 lg:w-8 ${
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
    </>
  );
}
