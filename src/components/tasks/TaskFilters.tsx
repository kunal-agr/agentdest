"use client";

import { ArrowUpDown, Search, X } from "lucide-react";
import type {
  DueDateFilter,
  TaskFilterState,
  TaskPriority,
  TaskSortField,
  TaskStatus,
} from "@/lib/tasks-api";

export interface TaskFiltersProps {
  filters: TaskFilterState;
  onChange: (next: TaskFilterState) => void;
}

const STATUS_OPTIONS: Array<{ value: TaskStatus; label: string }> = [
  { value: "all", label: "All" },
  { value: "pending", label: "Pending" },
  { value: "completed", label: "Completed" },
];

const PRIORITY_OPTIONS: Array<{ value: "ALL" | TaskPriority; label: string }> = [
  { value: "ALL", label: "Any priority" },
  { value: "HIGH", label: "High" },
  { value: "MEDIUM", label: "Medium" },
  { value: "LOW", label: "Low" },
];

const DUE_OPTIONS: Array<{ value: DueDateFilter; label: string }> = [
  { value: "all", label: "Any date" },
  { value: "overdue", label: "Overdue" },
  { value: "today", label: "Today" },
  { value: "upcoming", label: "Upcoming" },
];

const SORT_OPTIONS: Array<{ value: TaskSortField; label: string }> = [
  { value: "createdAt", label: "Recently created" },
  { value: "dueDate", label: "Due date" },
  { value: "priority", label: "Priority" },
];

function chipClass(selected: boolean): string {
  return `inline-flex h-8 shrink-0 cursor-pointer items-center rounded-sm border px-2.5 text-xs font-medium whitespace-nowrap transition-[background-color,border-color,color] duration-150 ease-[var(--ease-ui)] ${
    selected
      ? "border-lime/60 bg-[color-mix(in_srgb,var(--primary)_16%,var(--surface))] text-ink"
      : "border-line bg-subtle text-muted hover:border-line-strong hover:bg-raised hover:text-ink"
  }`;
}

export function TaskFilters({ filters, onChange }: TaskFiltersProps) {
  function handleSortChange(sortBy: TaskSortField) {
    const defaultOrder = sortBy === "dueDate" ? "asc" : "desc";
    onChange({ ...filters, sortBy, sortOrder: defaultOrder });
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:w-[280px]">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-faint"
            strokeWidth={1.8}
            aria-hidden="true"
          />
          <label htmlFor="task-search-input" className="sr-only">
            Search tasks
          </label>
          <input
            id="task-search-input"
            type="search"
            value={filters.q}
            onChange={(event) => onChange({ ...filters, q: event.target.value })}
            placeholder="Search tasks"
            className="h-10 w-full rounded-sm border border-line bg-surface pr-10 pl-9 text-sm text-ink placeholder:text-faint transition-[border-color] duration-150 hover:border-line-strong"
          />
          {filters.q.length > 0 ? (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => onChange({ ...filters, q: "" })}
              className="absolute top-1/2 right-1 inline-flex h-8 w-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-sm text-muted hover:bg-subtle hover:text-ink"
            >
              <X className="h-4 w-4" strokeWidth={1.8} aria-hidden="true" />
            </button>
          ) : null}
        </div>

        <div className="flex items-center gap-2">
          <ArrowUpDown className="h-4 w-4 shrink-0 text-muted" strokeWidth={1.8} aria-hidden="true" />
          <label htmlFor="task-sort-select" className="sr-only">
            Sort tasks
          </label>
          <select
            id="task-sort-select"
            value={filters.sortBy}
            onChange={(event) => handleSortChange(event.target.value as TaskSortField)}
            className="h-10 flex-1 rounded-sm border border-line bg-surface px-3 text-sm font-medium text-ink transition-[border-color] duration-150 hover:border-line-strong sm:flex-initial"
          >
            {SORT_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                Sort: {option.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        <div role="group" aria-label="Status filters" className="flex shrink-0 items-center gap-1.5">
          {STATUS_OPTIONS.map((option) => {
            const active = filters.status === option.value;
            return (
              <button
                key={option.value}
                type="button"
                aria-pressed={active}
                onClick={() => onChange({ ...filters, status: option.value })}
                className={chipClass(active)}
              >
                {option.label}
              </button>
            );
          })}
        </div>

        <span className="h-5 w-px shrink-0 bg-line" aria-hidden="true" />

        <div
          role="group"
          aria-label="Priority filters"
          className="flex shrink-0 items-center gap-1.5"
        >
          {PRIORITY_OPTIONS.map((option) => {
            const active = filters.priority === option.value;
            return (
              <button
                key={option.value}
                type="button"
                aria-pressed={active}
                onClick={() => onChange({ ...filters, priority: option.value })}
                className={chipClass(active)}
              >
                {option.label}
              </button>
            );
          })}
        </div>

        <span className="h-5 w-px shrink-0 bg-line" aria-hidden="true" />

        <div
          role="group"
          aria-label="Due date filters"
          className="flex shrink-0 items-center gap-1.5"
        >
          {DUE_OPTIONS.map((option) => {
            const active = filters.dueDate === option.value;
            return (
              <button
                key={option.value}
                type="button"
                aria-pressed={active}
                onClick={() =>
                  onChange({
                    ...filters,
                    dueDate: option.value,
                    status: option.value === "overdue" ? "pending" : filters.status,
                  })
                }
                className={chipClass(active)}
              >
                {option.label}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
