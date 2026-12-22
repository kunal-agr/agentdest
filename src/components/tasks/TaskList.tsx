"use client";

import { AlertCircle, CheckCircle2, Search } from "lucide-react";
import { TaskItem } from "@/components/tasks/TaskItem";
import { Button } from "@/components/ui/Button";
import type { TaskDto } from "@/lib/tasks-api";

export interface TaskListProps {
  tasks: TaskDto[];
  timeZone: string;
  isLoading: boolean;
  error: unknown;
  filtered: boolean;
  busyTaskId: string | null;
  onRetry: () => void;
  onClearFilters: () => void;
  onCreateTask: () => void;
  onToggleComplete: (task: TaskDto) => void;
  onEdit: (task: TaskDto) => void;
  onDelete: (task: TaskDto) => void;
}

function TaskSkeletonRows() {
  return (
    <div aria-busy="true" aria-label="Loading tasks" className="space-y-2">
      {[0, 1, 2, 3].map((row) => (
        <div
          key={row}
          className="flex h-[72px] items-center gap-3 rounded-md border border-line bg-surface px-3.5"
        >
          <div className="h-[18px] w-[18px] shrink-0 animate-pulse rounded-[5px] bg-subtle" />
          <div className="flex-1 space-y-2">
            <div className="h-3.5 w-2/5 animate-pulse rounded-xs bg-subtle" />
            <div className="h-3 w-1/4 animate-pulse rounded-xs bg-subtle" />
          </div>
          <div className="h-8 w-16 shrink-0 animate-pulse rounded-sm bg-subtle" />
        </div>
      ))}
    </div>
  );
}

export function TaskList({
  tasks,
  timeZone,
  isLoading,
  error,
  filtered,
  busyTaskId,
  onRetry,
  onClearFilters,
  onCreateTask,
  onToggleComplete,
  onEdit,
  onDelete,
}: TaskListProps) {
  if (isLoading) {
    return <TaskSkeletonRows />;
  }

  if (error) {
    return (
      <div
        role="alert"
        className="flex flex-col items-start gap-3 rounded-md border border-danger/40 bg-danger-bg px-4 py-5 sm:flex-row sm:items-center sm:justify-between"
      >
        <div className="flex items-start gap-2.5">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-danger" strokeWidth={1.8} aria-hidden="true" />
          <div className="space-y-0.5">
            <p className="text-sm font-medium text-ink">
              Tasks couldn&apos;t load. Check your connection and try again.
            </p>
          </div>
        </div>
        <Button variant="secondary" size="sm" onClick={onRetry}>
          Retry
        </Button>
      </div>
    );
  }

  if (tasks.length === 0) {
    if (filtered) {
      return (
        <div className="flex flex-col items-center justify-center rounded-md border border-dashed border-line-strong bg-surface px-6 py-12 text-center">
          <Search className="mb-3 h-5 w-5 text-muted" strokeWidth={1.8} aria-hidden="true" />
          <p className="text-sm font-medium text-ink">No tasks match these filters.</p>
          <p className="mt-1 text-xs text-muted">Try adjusting your search or filter selections.</p>
          <Button variant="secondary" size="sm" onClick={onClearFilters} className="mt-4">
            Clear filters
          </Button>
        </div>
      );
    }

    return (
      <div className="flex flex-col items-center justify-center rounded-md border border-dashed border-line-strong bg-surface px-6 py-12 text-center">
        <CheckCircle2 className="mb-3 h-5 w-5 text-muted" strokeWidth={1.8} aria-hidden="true" />
        <p className="text-sm font-medium text-ink">You&apos;re all clear.</p>
        <p className="mt-1 text-xs text-muted">Add a task to get started.</p>
        <Button variant="primary" size="sm" onClick={onCreateTask} className="mt-4">
          Create task
        </Button>
      </div>
    );
  }

  return (
    <ul className="space-y-2" aria-label="Tasks">
      {tasks.map((task) => (
        <TaskItem
          key={task.id}
          task={task}
          timeZone={timeZone}
          busy={busyTaskId === task.id}
          onToggleComplete={onToggleComplete}
          onEdit={onEdit}
          onDelete={onDelete}
        />
      ))}
    </ul>
  );
}
