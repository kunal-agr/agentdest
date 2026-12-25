"use client";

import { useRef, useState } from "react";
import { ArrowUpDown, Search, SlidersHorizontal, X } from "lucide-react";
import {
  DEFAULT_TASK_FILTERS,
  type DueDateFilter,
  type TaskFilterState,
  type TaskPriority,
  type TaskSortField,
  type TaskStatus,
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
  return `inline-flex min-h-11 shrink-0 cursor-pointer items-center rounded-sm border px-3 text-xs font-medium whitespace-nowrap transition-[background-color,border-color,color] duration-[var(--duration-fast)] ease-[var(--ease-ui)] md:h-9 md:min-h-0 md:px-2.5 ${
    selected
      ? "border-brand/30 bg-brand-soft text-lime-pressed dark:text-brand"
      : "border-line bg-subtle text-muted hover:border-line-strong hover:bg-raised hover:text-ink"
  }`;
}

export function TaskFilters({ filters, onChange }: TaskFiltersProps) {
  const previousStatusRef = useRef<TaskStatus | null>(null);
  const [mobilePanelOpen, setMobilePanelOpen] = useState(false);

  const activeChips: Array<{ id: "status" | "priority" | "dueDate"; label: string }> = [];
  if (filters.status !== "all") {
    const label = STATUS_OPTIONS.find((o) => o.value === filters.status)?.label ?? filters.status;
    activeChips.push({
      id: "status",
      label: `Status: ${label}`,
    });
  }
  if (filters.priority !== "ALL") {
    const label =
      PRIORITY_OPTIONS.find((o) => o.value === filters.priority)?.label ?? filters.priority;
    activeChips.push({
      id: "priority",
      label: `Priority: ${label}`,
    });
  }
  if (filters.dueDate !== "all") {
    const label = DUE_OPTIONS.find((o) => o.value === filters.dueDate)?.label ?? filters.dueDate;
    activeChips.push({
      id: "dueDate",
      label: `Due: ${label}`,
    });
  }

  function handleRemoveChip(id: "status" | "priority" | "dueDate") {
    if (id === "status") {
      handleStatusClick("all");
      return;
    }
    if (id === "dueDate") {
      handleDueDateClick("all");
      return;
    }
    onChange({ ...filters, priority: "ALL" });
  }

  const hasFacetFilters = activeChips.length > 0;
  const hasAnyClearable = hasFacetFilters || filters.q.length > 0;

  function handleSortChange(sortBy: TaskSortField) {
    const defaultOrder = sortBy === "dueDate" ? "asc" : "desc";
    onChange({ ...filters, sortBy, sortOrder: defaultOrder });
  }

  function handleStatusClick(status: TaskStatus) {
    previousStatusRef.current = null;
    onChange({ ...filters, status });
  }

  function handleDueDateClick(dueDate: DueDateFilter) {
    if (dueDate === "overdue") {
      if (filters.status !== "pending") {
        previousStatusRef.current = filters.status;
      }
      onChange({ ...filters, dueDate, status: "pending" });
      return;
    }

    if (dueDate === "all") {
      const restoredStatus = previousStatusRef.current ?? filters.status;
      previousStatusRef.current = null;
      onChange({ ...filters, dueDate, status: restoredStatus });
      return;
    }

    onChange({ ...filters, dueDate });
  }

  function handleClearAll() {
    previousStatusRef.current = null;
    onChange({
      ...DEFAULT_TASK_FILTERS,
      sortBy: filters.sortBy,
      sortOrder: filters.sortOrder,
    });
  }

  return (
    <div className="space-y-3">
      {/* Search, Sort & mobile Filters trigger */}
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
            className="h-10 w-full rounded-sm border border-line bg-surface pr-10 pl-9 text-sm text-ink placeholder:text-faint transition-[border-color] duration-150 hover:border-line-strong [&::-webkit-search-cancel-button]:appearance-none"
          />
          {filters.q.length > 0 ? (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => onChange({ ...filters, q: "" })}
              className="absolute top-1/2 right-0.5 inline-flex h-10 w-10 -translate-y-1/2 cursor-pointer items-center justify-center rounded-sm text-muted hover:bg-subtle hover:text-ink sm:right-1 sm:h-8 sm:w-8"
            >
              <X className="h-4 w-4" strokeWidth={1.8} aria-hidden="true" />
            </button>
          ) : null}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-expanded={mobilePanelOpen}
            aria-controls="mobile-filters-panel"
            onClick={() => setMobilePanelOpen((prev) => !prev)}
            className={`inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-1.5 rounded-sm border px-3 text-xs font-medium transition-colors md:hidden ${
              mobilePanelOpen || hasFacetFilters
                ? "border-brand/30 bg-brand-soft text-lime-pressed dark:text-brand"
                : "border-line bg-surface text-ink hover:bg-subtle"
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} aria-hidden="true" />
            <span>Filters</span>
            {activeChips.length > 0 ? (
              <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-brand px-1 text-[10px] font-semibold text-brand-ink">
                {activeChips.length}
              </span>
            ) : null}
          </button>

          <div className="flex flex-1 items-center gap-2 sm:flex-initial">
            <ArrowUpDown className="h-4 w-4 shrink-0 text-muted" strokeWidth={1.8} aria-hidden="true" />
            <label htmlFor="task-sort-select" className="sr-only">
              Sort tasks
            </label>
            <select
              id="task-sort-select"
              value={filters.sortBy}
              onChange={(event) => handleSortChange(event.target.value as TaskSortField)}
              className="min-h-11 flex-1 rounded-sm border border-line bg-surface px-3 py-2 text-sm font-medium leading-normal text-ink transition-[border-color] duration-150 hover:border-line-strong sm:min-h-10 sm:flex-initial"
            >
              {SORT_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  Sort: {option.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Mobile (<768px): Active filter chips always visible when applied */}
      {hasFacetFilters ? (
        <div className="flex flex-wrap items-center gap-1.5 md:hidden" aria-label="Active filters">
          {activeChips.map((chip) => (
            <button
              key={chip.id}
              type="button"
              onClick={() => handleRemoveChip(chip.id)}
              aria-label={`Remove filter ${chip.label}`}
              className="inline-flex min-h-9 cursor-pointer items-center gap-1 rounded-full border border-brand/30 bg-brand-soft px-2.5 text-xs font-medium text-lime-pressed dark:text-brand"
            >
              <span>{chip.label}</span>
              <X className="h-3 w-3 shrink-0" strokeWidth={2} aria-hidden="true" />
            </button>
          ))}
          <button
            type="button"
            onClick={handleClearAll}
            className="inline-flex min-h-9 cursor-pointer items-center px-2 text-xs font-medium text-muted underline underline-offset-2 hover:text-ink"
          >
            Clear all
          </button>
        </div>
      ) : null}

      {/* Mobile (<768px): Compact collapsible filter panel */}
      {mobilePanelOpen ? (
        <div
          id="mobile-filters-panel"
          className="space-y-3 rounded-md border border-line bg-surface p-3 md:hidden"
        >
          <div className="space-y-1.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">Status</p>
            <div role="group" aria-label="Status filters" className="flex flex-wrap gap-1.5">
              {STATUS_OPTIONS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={filters.status === option.value}
                  onClick={() => handleStatusClick(option.value)}
                  className={chipClass(filters.status === option.value)}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">Priority</p>
            <div role="group" aria-label="Priority filters" className="flex flex-wrap gap-1.5">
              {PRIORITY_OPTIONS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={filters.priority === option.value}
                  onClick={() => onChange({ ...filters, priority: option.value })}
                  className={chipClass(filters.priority === option.value)}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">Due date</p>
            <div role="group" aria-label="Due date filters" className="flex flex-wrap gap-1.5">
              {DUE_OPTIONS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={filters.dueDate === option.value}
                  onClick={() => handleDueDateClick(option.value)}
                  className={chipClass(filters.dueDate === option.value)}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between border-t border-line pt-2.5">
            {hasAnyClearable ? (
              <button
                type="button"
                onClick={handleClearAll}
                className="inline-flex min-h-10 cursor-pointer items-center text-xs font-medium text-muted underline underline-offset-2 hover:text-ink"
              >
                Clear filters
              </button>
            ) : (
              <span className="text-xs text-faint">All tasks shown</span>
            )}
            <button
              type="button"
              onClick={() => setMobilePanelOpen(false)}
              className="inline-flex min-h-10 cursor-pointer items-center rounded-sm border border-line bg-subtle px-3 text-xs font-medium text-ink hover:bg-raised"
            >
              Done
            </button>
          </div>
        </div>
      ) : null}

      {/* Desktop/Tablet (>=768px): Compact, clearly grouped layout with zero horizontal scrolling */}
      <div className="hidden flex-wrap items-center gap-x-5 gap-y-2.5 md:flex">
        <div role="group" aria-label="Status filters" className="flex flex-wrap items-center gap-1.5">
          <span className="mr-0.5 text-[11px] font-semibold uppercase tracking-wider text-muted">
            Status
          </span>
          {STATUS_OPTIONS.map((option) => (
            <button
              key={option.value}
              type="button"
              aria-pressed={filters.status === option.value}
              onClick={() => handleStatusClick(option.value)}
              className={chipClass(filters.status === option.value)}
            >
              {option.label}
            </button>
          ))}
        </div>

        <div role="group" aria-label="Priority filters" className="flex flex-wrap items-center gap-1.5">
          <span className="mr-0.5 text-[11px] font-semibold uppercase tracking-wider text-muted">
            Priority
          </span>
          {PRIORITY_OPTIONS.map((option) => (
            <button
              key={option.value}
              type="button"
              aria-pressed={filters.priority === option.value}
              onClick={() => onChange({ ...filters, priority: option.value })}
              className={chipClass(filters.priority === option.value)}
            >
              {option.label}
            </button>
          ))}
        </div>

        <div role="group" aria-label="Due date filters" className="flex flex-wrap items-center gap-1.5">
          <span className="mr-0.5 text-[11px] font-semibold uppercase tracking-wider text-muted">
            Due
          </span>
          {DUE_OPTIONS.map((option) => (
            <button
              key={option.value}
              type="button"
              aria-pressed={filters.dueDate === option.value}
              onClick={() => handleDueDateClick(option.value)}
              className={chipClass(filters.dueDate === option.value)}
            >
              {option.label}
            </button>
          ))}
        </div>

        {hasAnyClearable ? (
          <button
            type="button"
            onClick={handleClearAll}
            className="inline-flex h-9 cursor-pointer items-center rounded-sm px-2 text-xs font-medium text-muted underline underline-offset-2 hover:text-ink"
          >
            Clear filters
          </button>
        ) : null}
      </div>
    </div>
  );
}
