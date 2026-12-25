"use client";

import { AlertCircle, Calendar, Check, Pencil, Trash2 } from "lucide-react";
import { PriorityBadge } from "@/components/ui/Badge";
import { formatDueDate, isTaskOverdue } from "@/lib/dates";
import type { TaskDto } from "@/lib/tasks-api";

export interface TaskItemProps {
  task: TaskDto;
  timeZone: string;
  busy?: boolean;
  onToggleComplete: (task: TaskDto) => void;
  onEdit: (task: TaskDto) => void;
  onDelete: (task: TaskDto) => void;
}

export function TaskItem({
  task,
  timeZone,
  busy = false,
  onToggleComplete,
  onEdit,
  onDelete,
}: TaskItemProps) {
  const overdue = isTaskOverdue(task.dueDate, task.completed);
  const dueLabel = task.dueDate ? formatDueDate(task.dueDate, timeZone) : null;

  return (
    <li className="group rounded-md border border-line bg-surface px-2.5 py-2.5 transition-[background-color,border-color] duration-[var(--duration-fast)] ease-[var(--ease-ui)] hover:border-line-strong hover:bg-raised active:bg-brand-soft/40 sm:px-3.5 sm:py-3">
      <div className="grid grid-cols-[44px_1fr_auto] items-start gap-x-2 gap-y-2 sm:grid-cols-[40px_1fr_auto] sm:items-center sm:gap-x-3 sm:gap-y-1.5">
        <button
          type="button"
          role="checkbox"
          aria-checked={task.completed}
          aria-label={
            task.completed
              ? `Mark "${task.title}" as pending`
              : `Mark "${task.title}" as completed`
          }
          disabled={busy}
          onClick={() => onToggleComplete(task)}
          className="col-start-1 row-start-1 inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-sm disabled:cursor-not-allowed sm:row-span-2 sm:h-10 sm:w-10 sm:self-center"
        >
          <span
            className={`inline-flex h-[18px] w-[18px] items-center justify-center rounded-[5px] border transition-[background-color,border-color] duration-150 ${
              task.completed
                ? "border-lime bg-lime text-lime-ink"
                : "border-line-strong bg-surface group-hover:border-ink"
            }`}
          >
            {task.completed ? <Check className="h-3.5 w-3.5" strokeWidth={2.5} aria-hidden="true" /> : null}
          </span>
        </button>

        <div className="col-start-2 col-span-2 row-start-1 min-w-0 pt-1.5 sm:col-start-2 sm:col-span-1 sm:pt-0">
          <p
            className={`line-clamp-2 break-words text-sm font-medium leading-snug sm:truncate ${
              task.completed ? "text-muted line-through" : "text-ink"
            }`}
          >
            {task.title}
          </p>
          {task.description ? (
            <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-muted sm:mt-0.5 sm:line-clamp-1">
              {task.description}
            </p>
          ) : null}
        </div>

        <div className="col-start-2 row-start-2 flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1.5 self-center text-xs text-muted sm:gap-x-3">
          <PriorityBadge priority={task.priority} />

          {dueLabel ? (
            <span className="inline-flex items-center gap-1">
              <Calendar className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} aria-hidden="true" />
              <span>{dueLabel}</span>
            </span>
          ) : null}

          {overdue ? (
            <span className="inline-flex items-center gap-1 font-medium text-overdue">
              <AlertCircle className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} aria-hidden="true" />
              <span>Overdue</span>
            </span>
          ) : null}
        </div>

        <div className="col-start-3 row-start-2 flex shrink-0 items-center gap-0.5 self-center sm:row-start-1 sm:row-span-2 sm:self-center">
          <button
            type="button"
            aria-label={`Edit "${task.title}"`}
            disabled={busy}
            onClick={() => onEdit(task)}
            className="inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-sm text-muted transition-[background-color,color] duration-150 hover:bg-subtle hover:text-ink disabled:cursor-not-allowed disabled:text-faint sm:h-10 sm:w-10"
          >
            <Pencil className="h-4 w-4" strokeWidth={1.8} aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label={`Delete "${task.title}"`}
            disabled={busy}
            onClick={() => onDelete(task)}
            className="inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-sm text-muted transition-[background-color,color] duration-150 hover:bg-danger-bg hover:text-danger disabled:cursor-not-allowed disabled:text-faint sm:h-10 sm:w-10"
          >
            <Trash2 className="h-4 w-4" strokeWidth={1.8} aria-hidden="true" />
          </button>
        </div>
      </div>
    </li>
  );
}
