// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "./render";
import userEvent from "@testing-library/user-event";
import { SWRConfig } from "swr";
import { DeleteConfirmDialog } from "@/components/tasks/DeleteConfirmDialog";
import { QuickAddForm } from "@/components/tasks/QuickAddForm";
import { TaskFilters } from "@/components/tasks/TaskFilters";
import { TaskFormDialog } from "@/components/tasks/TaskFormDialog";
import { TaskItem } from "@/components/tasks/TaskItem";
import { TaskWorkspace } from "@/components/tasks/TaskWorkspace";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { DEFAULT_TASK_FILTERS, type TaskDto } from "@/lib/tasks-api";
import { THEME_STORAGE_KEY } from "@/lib/theme";

const SAMPLE_TASK: TaskDto = {
  id: "11111111-1111-4111-8111-111111111111",
  title: "Send the revised proposal to Maya",
  description: "Include updated timeline",
  completed: false,
  dueDate: "2020-01-01T10:00:00.000Z",
  priority: "HIGH",
  createdAt: "2026-12-22T10:00:00.000Z",
  updatedAt: "2026-12-22T10:00:00.000Z",
};

function renderWithFreshSwr(ui: React.ReactNode) {
  return render(
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>{ui}</SWRConfig>,
  );
}

describe("Phase 1b Classic UI components", () => {
  beforeEach(() => {
    window.localStorage.clear();
    document.documentElement.dataset.theme = "light";
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("TaskItem displays priority label, overdue indicator, and handles actions (FR-UI-001, FR-UI-004)", async () => {
    const user = userEvent.setup();
    const onToggleComplete = vi.fn();
    const onEdit = vi.fn();
    const onDelete = vi.fn();

    render(
      <ul>
        <TaskItem
          task={SAMPLE_TASK}
          timeZone="Asia/Kolkata"
          onToggleComplete={onToggleComplete}
          onEdit={onEdit}
          onDelete={onDelete}
        />
      </ul>,
    );

    expect(screen.getByText(SAMPLE_TASK.title)).toBeInTheDocument();
    expect(screen.getByText("High")).toBeInTheDocument();
    expect(screen.getByText("Overdue")).toBeInTheDocument();

    await user.click(screen.getByRole("checkbox", { name: /Mark .* as completed/i }));
    expect(onToggleComplete).toHaveBeenCalledWith(SAMPLE_TASK);

    await user.click(screen.getByRole("button", { name: /Edit /i }));
    expect(onEdit).toHaveBeenCalledWith(SAMPLE_TASK);

    await user.click(screen.getByRole("button", { name: /Delete /i }));
    expect(onDelete).toHaveBeenCalledWith(SAMPLE_TASK);
  });

  it("TaskItem renders completed state with line-through and no Overdue label", () => {
    render(
      <ul>
        <TaskItem
          task={{ ...SAMPLE_TASK, completed: true }}
          timeZone="Asia/Kolkata"
          onToggleComplete={vi.fn()}
          onEdit={vi.fn()}
          onDelete={vi.fn()}
        />
      </ul>,
    );

    expect(screen.getByText(SAMPLE_TASK.title)).toHaveClass("line-through");
    expect(screen.queryByText("Overdue")).not.toBeInTheDocument();
  });

  it("DeleteConfirmDialog puts Cancel first, focuses Cancel, and handles confirm error (FR-UI-006)", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const onConfirm = vi.fn().mockRejectedValueOnce(new Error("boom")).mockResolvedValueOnce(undefined);

    render(<DeleteConfirmDialog task={SAMPLE_TASK} onClose={onClose} onConfirm={onConfirm} />);

    const dialog = screen.getByRole("dialog");
    const buttons = within(dialog).getAllByRole("button");
    expect(buttons[0]).toHaveTextContent("Cancel");
    expect(buttons[1]).toHaveTextContent("Delete task");
    expect(buttons[0]).toHaveFocus();

    await user.click(buttons[1]);
    expect(await screen.findByRole("alert")).toHaveTextContent(/Could not delete task/i);
    expect(onClose).not.toHaveBeenCalled();

    await user.click(buttons[1]);
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });

  it("TaskFilters updates search, clears search, and changes filters/sort (FR-UI-003)", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();

    const { rerender } = render(
      <TaskFilters filters={{ ...DEFAULT_TASK_FILTERS, q: "milk" }} onChange={onChange} />,
    );

    await user.click(screen.getByRole("button", { name: "Clear search" }));
    expect(onChange).toHaveBeenCalledWith({ ...DEFAULT_TASK_FILTERS, q: "" });

    rerender(<TaskFilters filters={DEFAULT_TASK_FILTERS} onChange={onChange} />);
    await user.click(screen.getByRole("button", { name: "High" }));
    expect(onChange).toHaveBeenCalledWith({ ...DEFAULT_TASK_FILTERS, priority: "HIGH" });

    await user.selectOptions(screen.getByLabelText("Sort tasks"), "dueDate");
    expect(onChange).toHaveBeenCalledWith({
      ...DEFAULT_TASK_FILTERS,
      sortBy: "dueDate",
      sortOrder: "asc",
    });
  });

  it("TaskWorkspace shows loading skeletons, empty state, and error + Retry (FR-UI-005)", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.spyOn(globalThis, "fetch");

    fetchMock.mockImplementationOnce(
      () => new Promise(() => {}),
    );
    const { unmount } = renderWithFreshSwr(<TaskWorkspace timeZone="Asia/Kolkata" />);
    expect(screen.getByLabelText("Loading tasks")).toBeInTheDocument();
    unmount();

    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ tasks: [] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    const emptyRender = renderWithFreshSwr(<TaskWorkspace timeZone="Asia/Kolkata" />);
    expect(await screen.findByText("You're all clear.")).toBeInTheDocument();
    emptyRender.unmount();

    fetchMock
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: { code: "INTERNAL", message: "Server down" } }), {
          status: 500,
          headers: { "Content-Type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ tasks: [SAMPLE_TASK] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );

    renderWithFreshSwr(<TaskWorkspace timeZone="Asia/Kolkata" />);
    expect(await screen.findByText(/Tasks couldn't load/i)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText(SAMPLE_TASK.title)).toBeInTheDocument();
  });

  it("TaskWorkspace shows empty-filter state with Clear filters and preserves quick-add input on failure", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.spyOn(globalThis, "fetch");

    fetchMock.mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      if (init?.method === "POST" && url === "/api/tasks") {
        return new Response(
          JSON.stringify({ error: { code: "INTERNAL", message: "Could not save task." } }),
          { status: 500, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("priority=HIGH")) {
        return new Response(JSON.stringify({ tasks: [] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response(JSON.stringify({ tasks: [SAMPLE_TASK] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    renderWithFreshSwr(<TaskWorkspace timeZone="Asia/Kolkata" />);
    expect(await screen.findByText(SAMPLE_TASK.title)).toBeInTheDocument();

    const quickAdd = screen.getByLabelText("Task title");
    await user.type(quickAdd, "Buy milk");
    await user.click(screen.getByRole("button", { name: "Add task" }));
    expect(await screen.findByText("Could not save task.")).toBeInTheDocument();
    expect(quickAdd).toHaveValue("Buy milk");

    await user.click(screen.getByRole("button", { name: "High" }));
    expect(await screen.findByText("No tasks match these filters.")).toBeInTheDocument();
    await user.click(screen.getAllByRole("button", { name: "Clear filters" })[0]!);
    expect(await screen.findByText(SAMPLE_TASK.title)).toBeInTheDocument();
  });

  it("ThemeToggle defaults to system and persists manual light/dark selection (FR-UI-009)", async () => {
    const user = userEvent.setup();
    render(<ThemeToggle />);

    expect(screen.getByRole("button", { name: "System theme" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    await user.click(screen.getByRole("button", { name: "Dark theme" }));
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe("dark");

    await user.click(screen.getByRole("button", { name: "Light theme" }));
    expect(document.documentElement.dataset.theme).toBe("light");
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe("light");
  });

  it("ThemeToggle mobile cycling button cycles system -> dark -> light -> system (QA-02, QA-06)", async () => {
    const user = userEvent.setup();
    render(<ThemeToggle />);

    const cycleButton = screen.getByRole("button", { name: /Theme: System theme\. Switch to Dark theme/i });
    expect(cycleButton).toHaveClass("h-11", "w-11");

    await user.click(cycleButton);
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe("dark");

    await user.click(screen.getByRole("button", { name: /Theme: Dark theme\. Switch to Light theme/i }));
    expect(document.documentElement.dataset.theme).toBe("light");
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe("light");

    await user.click(screen.getByRole("button", { name: /Theme: Light theme\. Switch to System theme/i }));
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe("system");
  });

  it("TaskItem and TaskFilters include 44px mobile touch target classes (QA-06, QA-09)", () => {
    render(
      <>
        <ul>
          <TaskItem
            task={SAMPLE_TASK}
            timeZone="Asia/Kolkata"
            onToggleComplete={vi.fn()}
            onEdit={vi.fn()}
            onDelete={vi.fn()}
          />
        </ul>
        <TaskFilters filters={DEFAULT_TASK_FILTERS} onChange={vi.fn()} />
      </>,
    );

    expect(screen.getByRole("checkbox", { name: /Mark .* as completed/i })).toHaveClass("h-11", "w-11");
    expect(screen.getByRole("button", { name: /Edit /i })).toHaveClass("h-11", "w-11");
    expect(screen.getByRole("button", { name: /Delete /i })).toHaveClass("h-11", "w-11");
    expect(screen.getByRole("button", { name: "High" })).toHaveClass("min-h-11");
  });

  it("TaskFilters restores previous status when clicking Any date after Overdue (QA-12)", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();

    const { rerender } = render(
      <TaskFilters filters={DEFAULT_TASK_FILTERS} onChange={onChange} />,
    );

    await user.click(screen.getByRole("button", { name: "Overdue" }));
    expect(onChange).toHaveBeenLastCalledWith({
      ...DEFAULT_TASK_FILTERS,
      dueDate: "overdue",
      status: "pending",
    });

    rerender(
      <TaskFilters
        filters={{ ...DEFAULT_TASK_FILTERS, dueDate: "overdue", status: "pending" }}
        onChange={onChange}
      />,
    );
    await user.click(screen.getByRole("button", { name: "Today" }));
    expect(onChange).toHaveBeenLastCalledWith({
      ...DEFAULT_TASK_FILTERS,
      dueDate: "today",
      status: "pending",
    });

    rerender(
      <TaskFilters
        filters={{ ...DEFAULT_TASK_FILTERS, dueDate: "today", status: "pending" }}
        onChange={onChange}
      />,
    );
    await user.click(screen.getByRole("button", { name: "Any date" }));
    expect(onChange).toHaveBeenLastCalledWith({
      ...DEFAULT_TASK_FILTERS,
      dueDate: "all",
      status: "all",
    });

    // Explicit status choice clears saved restore target.
    await user.click(screen.getByRole("button", { name: "Overdue" }));
    rerender(
      <TaskFilters
        filters={{ ...DEFAULT_TASK_FILTERS, dueDate: "overdue", status: "pending" }}
        onChange={onChange}
      />,
    );
    await user.click(screen.getByRole("button", { name: "Pending" }));
    await user.click(screen.getByRole("button", { name: "Any date" }));
    expect(onChange).toHaveBeenLastCalledWith({
      ...DEFAULT_TASK_FILTERS,
      dueDate: "all",
      status: "pending",
    });
  });

  it("TaskWorkspace debounces search requests and aborts superseded fetches (QA-11)", async () => {
    const user = userEvent.setup();
    const signalsByUrl: Array<{ url: string; signal?: AbortSignal | null }> = [];
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      signalsByUrl.push({ url, signal: init?.signal });
      if (url.includes("q=alpha")) {
        return await new Promise<Response>((_, reject) => {
          init?.signal?.addEventListener("abort", () => {
            reject(new DOMException("Aborted", "AbortError"));
          });
        });
      }
      return new Response(JSON.stringify({ tasks: [SAMPLE_TASK] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    renderWithFreshSwr(<TaskWorkspace timeZone="Asia/Kolkata" />);
    expect(await screen.findByText(SAMPLE_TASK.title)).toBeInTheDocument();

    const searchInput = screen.getByLabelText("Search tasks");
    const initialCalls = fetchMock.mock.calls.length;

    await user.type(searchInput, "alpha");
    // No extra per-keystroke fetch should have fired immediately.
    expect(fetchMock.mock.calls.length).toBe(initialCalls);

    await waitFor(
      () => {
        expect(signalsByUrl.some((entry) => entry.url.includes("q=alpha"))).toBe(true);
      },
      { timeout: 1000 },
    );
    const alphaEntry = signalsByUrl.find((entry) => entry.url.includes("q=alpha"));
    expect(alphaEntry?.signal?.aborted).toBe(false);

    // Clearing search triggers a new fetch and aborts the superseded in-flight request.
    await user.click(screen.getByRole("button", { name: "Clear search" }));
    await waitFor(() => {
      expect(alphaEntry?.signal?.aborted).toBe(true);
    });
  });

  it("TaskWorkspace shows 'Unable to load tasks' instead of '0 tasks' on initial load error", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ error: { code: "INTERNAL", message: "Boom" } }), {
        status: 500,
        headers: { "Content-Type": "application/json" },
      }),
    );

    renderWithFreshSwr(<TaskWorkspace timeZone="Asia/Kolkata" />);
    expect(await screen.findByText("Unable to load tasks")).toBeInTheDocument();
    expect(screen.queryByText("0 tasks")).not.toBeInTheDocument();
  });

  it("TaskFormDialog links inline validation error via aria-describedby and focuses first invalid field", async () => {
    const user = userEvent.setup();
    render(
      <TaskFormDialog
        open={true}
        task={null}
        timeZone="Asia/Kolkata"
        onClose={vi.fn()}
        onCreate={vi.fn()}
        onUpdate={vi.fn()}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Create task" }));

    const titleInput = screen.getByLabelText(/Title/);
    const errorMessage = await screen.findByText("Title is required.");
    expect(errorMessage).toHaveAttribute("id", "task-title-error");
    expect(titleInput).toHaveAttribute("aria-invalid", "true");
    expect(titleInput).toHaveAttribute("aria-describedby", "task-title-error");
    expect(titleInput).toHaveFocus();
  });

  it("QuickAddForm expands optional details inline without losing title or creating duplicates", async () => {
    const user = userEvent.setup();
    const onQuickAdd = vi.fn().mockResolvedValue(undefined);
    render(<QuickAddForm timeZone="Asia/Kolkata" onQuickAdd={onQuickAdd} />);

    const input = screen.getByLabelText("Task title");
    await user.type(input, "Prepare launch deck");

    const toggle = screen.getByRole("button", { name: /More details/i });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    await user.click(toggle);

    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(input).toHaveValue("Prepare launch deck");

    await user.type(screen.getByLabelText("Description"), "Include pricing slide");
    await user.selectOptions(screen.getByLabelText("Priority"), "HIGH");
    await user.click(screen.getByRole("button", { name: "Add task" }));

    await waitFor(() => {
      expect(onQuickAdd).toHaveBeenCalledTimes(1);
      expect(onQuickAdd).toHaveBeenCalledWith({
        title: "Prepare launch deck",
        description: "Include pricing slide",
        dueDate: null,
        priority: "HIGH",
      });
    });

    // Empty submit links error via aria-describedby
    fireEvent.submit(input.closest("form")!);
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveAttribute("id", "quick-add-error");
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toHaveAttribute("aria-describedby", "quick-add-error");
  });

  it("TaskFilters shows active filter chips, mobile toggle panel, and Clear filters", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();

    render(
      <TaskFilters
        filters={{ ...DEFAULT_TASK_FILTERS, status: "pending", priority: "HIGH" }}
        onChange={onChange}
      />,
    );

    expect(screen.getByRole("button", { name: "Remove filter Status: Pending" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Remove filter Priority: High" })).toBeInTheDocument();

    const filtersToggle = screen.getByRole("button", { name: /^Filters/i });
    await user.click(filtersToggle);
    expect(filtersToggle).toHaveAttribute("aria-expanded", "true");
    expect(document.getElementById("mobile-filters-panel")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Clear all" }));
    expect(onChange).toHaveBeenLastCalledWith(DEFAULT_TASK_FILTERS);
  });

  it("TaskFormDialog closes on Escape even when an input is focused", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(
      <TaskFormDialog
        open={true}
        task={SAMPLE_TASK}
        timeZone="Asia/Kolkata"
        onClose={onClose}
        onCreate={vi.fn()}
        onUpdate={vi.fn()}
      />,
    );

    const titleInput = screen.getByLabelText(/Title/);
    expect(titleInput).toHaveFocus();
    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
