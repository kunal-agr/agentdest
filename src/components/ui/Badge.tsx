import type { TaskPriority } from "@/lib/tasks-api";

const PRIORITY_META: Record<TaskPriority, { label: string; dotClass: string }> = {
  LOW: { label: "Low", dotClass: "bg-priority-low" },
  MEDIUM: { label: "Medium", dotClass: "bg-priority-medium" },
  HIGH: { label: "High", dotClass: "bg-priority-high" },
};

export function PriorityBadge({ priority }: { priority: TaskPriority }) {
  const meta = PRIORITY_META[priority];
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5 rounded-sm border border-line bg-subtle px-2 py-0.5 text-xs font-medium text-ink">
      <span className={`h-2 w-2 rounded-full ${meta.dotClass}`} aria-hidden="true" />
      <span>{meta.label}</span>
    </span>
  );
}
