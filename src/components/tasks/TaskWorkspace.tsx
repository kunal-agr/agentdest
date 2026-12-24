"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import useSWR from "swr";
import { AlertCircle, Plus, X } from "lucide-react";
import { DeleteConfirmDialog } from "@/components/tasks/DeleteConfirmDialog";
import { QuickAddForm } from "@/components/tasks/QuickAddForm";
import { TaskFilters } from "@/components/tasks/TaskFilters";
import { TaskFormDialog } from "@/components/tasks/TaskFormDialog";
import { TaskList } from "@/components/tasks/TaskList";
import { Button } from "@/components/ui/Button";
import {
  buildTasksUrl,
  completeTask,
  createTask,
  DEFAULT_TASK_FILTERS,
  deleteTask,
  fetchTasks,
  getFriendlyErrorMessage,
  hasActiveFilters,
  updateTask,
  type CreateTaskPayload,
  type TaskDto,
  type TaskFilterState,
  type UpdateTaskPayload,
} from "@/lib/tasks-api";

export interface TaskWorkspaceProps {
  timeZone: string;
  isVisible?: boolean;
}

export const SEARCH_DEBOUNCE_MS = 300;

export function TaskWorkspace({ timeZone, isVisible = true }: TaskWorkspaceProps) {
  const [filters, setFilters] = useState<TaskFilterState>(DEFAULT_TASK_FILTERS);
  const [debouncedQuery, setDebouncedQuery] = useState(DEFAULT_TASK_FILTERS.q);
  const [formState, setFormState] = useState<{ open: boolean; task: TaskDto | null; key: number }>({
    open: false,
    task: null,
    key: 0,
  });
  const [deleteTarget, setDeleteTarget] = useState<TaskDto | null>(null);
  const [busyTaskId, setBusyTaskId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState("");
  const activeFetchControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!statusMessage) return;
    if (!isVisible) {
      const clearTimer = window.setTimeout(() => setStatusMessage(""), 0);
      return () => window.clearTimeout(clearTimer);
    }
    const timer = window.setTimeout(() => setStatusMessage(""), 5000);
    return () => window.clearTimeout(timer);
  }, [statusMessage, isVisible]);

  useEffect(() => {
    if (filters.q === debouncedQuery) return;
    if (filters.q === "") {
      const clearTimer = window.setTimeout(() => setDebouncedQuery(""), 0);
      return () => window.clearTimeout(clearTimer);
    }
    const timer = window.setTimeout(() => setDebouncedQuery(filters.q), SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [filters.q, debouncedQuery]);

  useEffect(() => {
    return () => {
      activeFetchControllerRef.current?.abort();
      activeFetchControllerRef.current = null;
    };
  }, []);

  const swrKey = useMemo(
    () => buildTasksUrl({ ...filters, q: debouncedQuery }, timeZone),
    [filters, debouncedQuery, timeZone],
  );
  const { data, error, isLoading, mutate } = useSWR<TaskDto[]>(
    swrKey,
    (url: string) => {
      activeFetchControllerRef.current?.abort();
      const controller = new AbortController();
      activeFetchControllerRef.current = controller;
      return fetchTasks(url, controller.signal).finally(() => {
        if (activeFetchControllerRef.current === controller) {
          activeFetchControllerRef.current = null;
        }
      });
    },
    {
      keepPreviousData: true,
      revalidateOnFocus: true,
    },
  );

  const tasks = data ?? [];
  const filtered = hasActiveFilters(filters);

  function openCreateDialog() {
    setFormState((prev) => ({ open: true, task: null, key: prev.key + 1 }));
  }

  function openEditDialog(task: TaskDto) {
    setFormState((prev) => ({ open: true, task, key: prev.key + 1 }));
  }

  function closeFormDialog() {
    setFormState((prev) => ({ ...prev, open: false }));
  }

  async function handleQuickAdd(title: string) {
    setActionError(null);
    await createTask({ title, priority: "MEDIUM" });
    setStatusMessage(`Task "${title}" added.`);
    await mutate();
  }

  async function handleCreate(payload: CreateTaskPayload) {
    setActionError(null);
    await createTask(payload);
    setStatusMessage(`Task "${payload.title}" created.`);
    await mutate();
  }

  async function handleUpdate(id: string, payload: UpdateTaskPayload) {
    setActionError(null);
    await updateTask(id, payload);
    setStatusMessage("Task updated.");
    await mutate();
  }

  async function handleToggleComplete(task: TaskDto) {
    setActionError(null);
    setBusyTaskId(task.id);
    try {
      if (task.completed) {
        await updateTask(task.id, { completed: false });
        setStatusMessage(`Task "${task.title}" marked as pending.`);
      } else {
        await completeTask(task.id);
        setStatusMessage(`Task "${task.title}" completed.`);
      }
      await mutate();
    } catch (err) {
      setActionError(
        getFriendlyErrorMessage(err, `Could not update "${task.title}". Please try again.`),
      );
    } finally {
      setBusyTaskId(null);
    }
  }

  async function handleDeleteConfirm(task: TaskDto) {
    setActionError(null);
    setBusyTaskId(task.id);
    try {
      await deleteTask(task.id);
      setStatusMessage(`Task "${task.title}" deleted.`);
      await mutate();
    } catch (err) {
      setActionError(
        getFriendlyErrorMessage(err, `Could not delete "${task.title}". Please try again.`),
      );
      throw err;
    } finally {
      setBusyTaskId(null);
    }
  }

  return (
    <main className="mx-auto w-full max-w-[1120px] px-4 py-6 sm:px-8 sm:py-8">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
            Tasks
          </h1>
          <p className="mt-1 text-sm text-muted">
            {isLoading ? "Loading your tasks…" : `${tasks.length} ${tasks.length === 1 ? "task" : "tasks"}`}
            {filtered ? " matching current filters" : ""}
          </p>
        </div>

        <Button variant="primary" onClick={openCreateDialog} className="hidden sm:inline-flex">
          <Plus className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
          <span>New task</span>
        </Button>
      </div>

      <div className="sr-only" aria-live="polite">
        {statusMessage}
      </div>

      {actionError ? (
        <div
          role="alert"
          className="mb-4 flex items-center justify-between gap-3 rounded-sm border border-danger/40 bg-danger-bg px-3.5 py-2.5 text-sm text-ink"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 text-danger" strokeWidth={1.8} aria-hidden="true" />
            <span>{actionError}</span>
          </div>
          <button
            type="button"
            aria-label="Dismiss error"
            onClick={() => setActionError(null)}
            className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-sm text-muted hover:bg-surface hover:text-ink"
          >
            <X className="h-4 w-4" strokeWidth={1.8} aria-hidden="true" />
          </button>
        </div>
      ) : null}

      <section aria-label="Quick add" className="mb-6">
        <QuickAddForm onQuickAdd={handleQuickAdd} onOpenFullCreate={openCreateDialog} />
      </section>

      <section aria-label="Task filters" className="mb-4">
        <TaskFilters filters={filters} onChange={setFilters} />
      </section>

      <section aria-label="Task list">
        <TaskList
          tasks={tasks}
          timeZone={timeZone}
          isLoading={isLoading && !data}
          error={error}
          filtered={filtered}
          busyTaskId={busyTaskId}
          onRetry={() => {
            void mutate();
          }}
          onClearFilters={() => setFilters(DEFAULT_TASK_FILTERS)}
          onCreateTask={openCreateDialog}
          onToggleComplete={handleToggleComplete}
          onEdit={openEditDialog}
          onDelete={(task) => setDeleteTarget(task)}
        />
      </section>

      <TaskFormDialog
        key={formState.key}
        open={formState.open}
        task={formState.task}
        timeZone={timeZone}
        onClose={closeFormDialog}
        onCreate={handleCreate}
        onUpdate={handleUpdate}
      />

      <DeleteConfirmDialog
        key={deleteTarget?.id ?? "closed"}
        task={deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDeleteConfirm}
      />
    </main>
  );
}
