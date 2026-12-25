"use client";

import {
  AlertCircle,
  Check,
  LoaderCircle,
  MoreHorizontal,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from "lucide-react";
import {
  type KeyboardEvent as ReactKeyboardEvent,
  type RefObject,
  useEffect,
  useRef,
  useState,
} from "react";
import { Button } from "@/components/ui/Button";
import {
  type ConversationDto,
  getFriendlyErrorMessage,
} from "@/lib/conversations-api";
import { formatRelativeDate } from "@/lib/dates";
import { conversationTitleSchema } from "@/validation/conversation.schema";

export interface ConversationSidebarProps {
  conversations: ConversationDto[];
  isLoading: boolean;
  error: unknown;
  selectedConversationId?: string;
  inFlightConversationIds?: ReadonlySet<string>;
  timeZone: string;
  isDrawerOpen: boolean;
  triggerRef: RefObject<HTMLButtonElement | null>;
  onCloseDrawer: () => void;
  onRetryList: () => void;
  onNewChat: () => void;
  onSelectConversation: (id: string) => void;
  onRenameConversation: (id: string, title: string) => Promise<void>;
  onRequestDeleteConversation: (conversation: ConversationDto) => void;
}

const SKELETON_ROWS = [0, 1, 2, 3, 4];

function displayTitle(title: string | null): string {
  const trimmed = title?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : "Untitled conversation";
}

interface SidebarContentProps {
  conversations: ConversationDto[];
  isLoading: boolean;
  error: unknown;
  selectedConversationId?: string;
  inFlightConversationIds?: ReadonlySet<string>;
  timeZone: string;
  showCloseButton: boolean;
  closeButtonRef?: RefObject<HTMLButtonElement | null>;
  onCloseDrawer: () => void;
  onRetryList: () => void;
  onNewChat: () => void;
  onSelectConversation: (id: string) => void;
  onRenameConversation: (id: string, title: string) => Promise<void>;
  onRequestDeleteConversation: (conversation: ConversationDto) => void;
}

function SidebarContent({
  conversations,
  isLoading,
  error,
  selectedConversationId,
  inFlightConversationIds,
  timeZone,
  showCloseButton,
  closeButtonRef,
  onCloseDrawer,
  onRetryList,
  onNewChat,
  onSelectConversation,
  onRenameConversation,
  onRequestDeleteConversation,
}: SidebarContentProps) {
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  const [renameError, setRenameError] = useState<string | null>(null);
  const [renameSaving, setRenameSaving] = useState(false);

  const menuContainerRef = useRef<HTMLDivElement | null>(null);
  const menuTriggerRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const menuItemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const renameInputRef = useRef<HTMLInputElement | null>(null);
  const rowButtonRefs = useRef<Map<string, HTMLButtonElement>>(new Map());

  // Focus first menu item whenever an overflow menu opens.
  useEffect(() => {
    if (!openMenuId) return;
    menuItemRefs.current[0]?.focus();
  }, [openMenuId]);

  // Close overflow menu on outside click.
  useEffect(() => {
    if (!openMenuId) return;

    function handlePointerDown(event: PointerEvent) {
      if (
        menuContainerRef.current &&
        !menuContainerRef.current.contains(event.target as Node)
      ) {
        setOpenMenuId(null);
      }
    }

    document.addEventListener("pointerdown", handlePointerDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
    };
  }, [openMenuId]);

  // Focus and select inline rename input when entering rename mode.
  useEffect(() => {
    if (!renamingId) return;
    const input = renameInputRef.current;
    if (input) {
      input.focus();
      input.select();
    }
  }, [renamingId]);

  function closeMenuAndRestoreFocus(conversationId: string) {
    setOpenMenuId(null);
    menuTriggerRefs.current.get(conversationId)?.focus();
  }

  function handleMenuTriggerKeyDown(
    event: ReactKeyboardEvent<HTMLButtonElement>,
    conversationId: string,
  ) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      setOpenMenuId(conversationId);
    }
  }

  function handleMenuKeyDown(
    event: ReactKeyboardEvent<HTMLDivElement>,
    conversationId: string,
  ) {
    const items = menuItemRefs.current.filter(
      (el): el is HTMLButtonElement => el !== null,
    );
    if (items.length === 0) return;

    const currentIndex = items.findIndex((el) => el === document.activeElement);

    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      closeMenuAndRestoreFocus(conversationId);
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      const nextIndex = currentIndex === -1 ? 0 : (currentIndex + 1) % items.length;
      items[nextIndex]?.focus();
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      const prevIndex =
        currentIndex === -1
          ? items.length - 1
          : (currentIndex - 1 + items.length) % items.length;
      items[prevIndex]?.focus();
      return;
    }
    if (event.key === "Home") {
      event.preventDefault();
      items[0]?.focus();
      return;
    }
    if (event.key === "End") {
      event.preventDefault();
      items[items.length - 1]?.focus();
    }
  }

  function startRename(conversation: ConversationDto) {
    setOpenMenuId(null);
    setRenamingId(conversation.id);
    setRenameDraft(conversation.title ?? "");
    setRenameError(null);
  }

  function cancelRename(conversationId: string) {
    setRenamingId(null);
    setRenameDraft("");
    setRenameError(null);
    requestAnimationFrame(() => {
      rowButtonRefs.current.get(conversationId)?.focus();
    });
  }

  async function submitRename(conversationId: string) {
    if (renameSaving) return;
    const parsed = conversationTitleSchema.safeParse(renameDraft);
    if (!parsed.success) {
      setRenameError(parsed.error.issues[0]?.message ?? "Title must be 1 to 200 characters.");
      renameInputRef.current?.focus();
      return;
    }

    setRenameSaving(true);
    setRenameError(null);
    try {
      await onRenameConversation(conversationId, parsed.data);
      setRenamingId(null);
      setRenameDraft("");
      requestAnimationFrame(() => {
        rowButtonRefs.current.get(conversationId)?.focus();
      });
    } catch (err) {
      setRenameError(
        getFriendlyErrorMessage(err, "Could not rename conversation. Please try again."),
      );
      renameInputRef.current?.focus();
    } finally {
      setRenameSaving(false);
    }
  }

  return (
    <div className="flex h-full min-h-0 flex-col bg-surface">
      <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3">
        <h2 className="font-display text-sm font-semibold text-ink">Conversations</h2>
        {showCloseButton ? (
          <button
            ref={closeButtonRef}
            type="button"
            aria-label="Close conversations"
            onClick={onCloseDrawer}
            className="inline-flex h-10 w-10 items-center justify-center rounded-sm text-muted transition-colors duration-150 hover:bg-subtle hover:text-ink"
          >
            <X className="h-[18px] w-[18px]" strokeWidth={1.8} aria-hidden="true" />
          </button>
        ) : null}
      </div>

      <div className="px-3 pt-3 pb-2">
        <button
          type="button"
          onClick={() => {
            setOpenMenuId(null);
            onNewChat();
            if (showCloseButton) onCloseDrawer();
          }}
          className="flex h-10 w-full items-center justify-center gap-2 rounded-sm border border-line-strong bg-surface px-3 text-sm font-medium text-ink transition-colors duration-150 hover:border-lime hover:bg-raised"
        >
          <Plus className="h-4 w-4 text-brand" strokeWidth={1.8} aria-hidden="true" />
          <span>New chat</span>
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-4">
        {isLoading ? (
          <ul className="space-y-1 px-1" aria-label="Loading conversations">
            {SKELETON_ROWS.map((row) => (
              <li
                key={row}
                className="flex h-[44px] items-center rounded-[10px] bg-subtle px-3"
                aria-hidden="true"
              >
                <div className="h-3 w-3/4 rounded-xs bg-line/60" />
              </li>
            ))}
          </ul>
        ) : error ? (
          <div
            role="alert"
            className="mx-1 mt-2 rounded-sm border border-danger/40 bg-danger-bg p-3 text-xs text-ink"
          >
            <div className="flex items-start gap-2">
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0 text-danger"
                strokeWidth={1.8}
                aria-hidden="true"
              />
              <p>Conversations couldn&apos;t load. Check your connection and try again.</p>
            </div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="mt-2.5 w-full"
              onClick={onRetryList}
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Retry
            </Button>
          </div>
        ) : conversations.length === 0 ? (
          <p className="px-3 py-6 text-sm text-muted">No conversations yet</p>
        ) : (
          <ul className="space-y-0.5" aria-label="Recent conversations">
            {conversations.map((conversation) => {
              const isSelected = conversation.id === selectedConversationId;
              const isMenuOpen = openMenuId === conversation.id;
              const isRenaming = renamingId === conversation.id;
              const title = displayTitle(conversation.title);
              const relativeDate = formatRelativeDate(conversation.updatedAt, timeZone);

              if (isRenaming) {
                return (
                  <li key={conversation.id} className="rounded-[10px] bg-raised px-2 py-1.5">
                    <form
                      onSubmit={(event) => {
                        event.preventDefault();
                        void submitRename(conversation.id);
                      }}
                    >
                      <label htmlFor={`rename-conv-${conversation.id}`} className="sr-only">
                        Rename conversation
                      </label>
                      <div className="space-y-1.5">
                        <input
                          ref={renameInputRef}
                          id={`rename-conv-${conversation.id}`}
                          type="text"
                          value={renameDraft}
                          onChange={(event) => {
                            setRenameDraft(event.target.value);
                            if (renameError) setRenameError(null);
                          }}
                          onKeyDown={(event) => {
                            if (event.key === "Escape") {
                              event.preventDefault();
                              event.stopPropagation();
                              cancelRename(conversation.id);
                            }
                          }}
                          disabled={renameSaving}
                          aria-invalid={Boolean(renameError)}
                          aria-describedby={
                            renameError ? `rename-error-${conversation.id}` : undefined
                          }
                          className="h-9 w-full min-w-0 rounded-sm border border-line-strong bg-surface px-2.5 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-focus"
                        />
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            aria-label="Cancel rename"
                            disabled={renameSaving}
                            onClick={() => cancelRename(conversation.id)}
                            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-sm text-muted transition-colors hover:bg-subtle hover:text-ink disabled:cursor-not-allowed sm:h-8 sm:w-8"
                          >
                            <X className="h-4 w-4" strokeWidth={1.8} aria-hidden="true" />
                          </button>
                          <button
                            type="submit"
                            aria-label="Save title"
                            disabled={renameSaving}
                            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-sm bg-brand text-brand-ink transition-colors hover:bg-lime-hover disabled:cursor-not-allowed disabled:bg-subtle disabled:text-muted sm:h-8 sm:w-8"
                          >
                            <Check className="h-4 w-4" strokeWidth={1.8} aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                      {renameError ? (
                        <p
                          id={`rename-error-${conversation.id}`}
                          role="alert"
                          className="mt-1 px-0.5 text-xs text-danger"
                        >
                          {renameError}
                        </p>
                      ) : null}
                    </form>
                  </li>
                );
              }

              return (
                <li
                  key={conversation.id}
                  ref={isMenuOpen ? (el) => { menuContainerRef.current = el as unknown as HTMLDivElement | null; } : undefined}
                  className={`group relative flex h-[44px] items-center rounded-[10px] transition-colors duration-[var(--duration-fast)] ${
                    isSelected ? "bg-brand-soft" : "hover:bg-subtle"
                  }`}
                >
                  {isSelected ? (
                    <span
                      aria-hidden="true"
                      className="absolute left-0 top-2 bottom-2 w-[3px] rounded-full bg-brand"
                    />
                  ) : null}

                  <button
                    ref={(el) => {
                      if (el) rowButtonRefs.current.set(conversation.id, el);
                      else rowButtonRefs.current.delete(conversation.id);
                    }}
                    type="button"
                    aria-current={isSelected ? "true" : undefined}
                    onClick={() => {
                      setOpenMenuId(null);
                      onSelectConversation(conversation.id);
                      if (showCloseButton) onCloseDrawer();
                    }}
                    className="flex h-full min-w-0 flex-1 items-center gap-2 rounded-[10px] pr-1 pl-3 text-left"
                  >
                    <span
                      className={`min-w-0 flex-1 truncate text-sm ${
                        isSelected ? "font-medium text-ink" : "text-ink"
                      }`}
                      title={title}
                    >
                      {title}
                    </span>
                    {inFlightConversationIds?.has(conversation.id) ? (
                      <LoaderCircle
                        className="h-3.5 w-3.5 shrink-0 animate-spin text-muted"
                        aria-label="Responding"
                      />
                    ) : relativeDate ? (
                      <span className="shrink-0 text-[11px] text-faint">{relativeDate}</span>
                    ) : null}
                  </button>

                  <button
                    ref={(el) => {
                      if (el) menuTriggerRefs.current.set(conversation.id, el);
                      else menuTriggerRefs.current.delete(conversation.id);
                    }}
                    type="button"
                    aria-label={`More options for ${title}`}
                    aria-haspopup="menu"
                    aria-expanded={isMenuOpen}
                    onClick={(event) => {
                      event.stopPropagation();
                      setOpenMenuId((prev) =>
                        prev === conversation.id ? null : conversation.id,
                      );
                    }}
                    onKeyDown={(event) => handleMenuTriggerKeyDown(event, conversation.id)}
                    className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-sm text-muted transition-colors duration-150 hover:bg-subtle hover:text-ink ${
                      isMenuOpen || isSelected
                        ? "opacity-100"
                        : "opacity-75 lg:opacity-0 lg:group-hover:opacity-100 lg:group-focus-within:opacity-100 [@media(hover:none)]:opacity-100"
                    }`}
                  >
                    <MoreHorizontal
                      className="h-4 w-4"
                      strokeWidth={1.8}
                      aria-hidden="true"
                    />
                  </button>

                  {isMenuOpen ? (
                    <div
                      role="menu"
                      aria-label={`Actions for ${title}`}
                      onKeyDown={(event) => handleMenuKeyDown(event, conversation.id)}
                      className="absolute right-1 top-11 z-20 w-40 rounded-[13px] border border-line bg-raised p-1 shadow-[var(--shadow-popover)]"
                    >
                      <button
                        ref={(el) => {
                          menuItemRefs.current[0] = el;
                        }}
                        type="button"
                        role="menuitem"
                        onClick={() => startRename(conversation)}
                        className="flex h-10 w-full items-center gap-2 rounded-sm px-2.5 text-left text-sm text-ink transition-colors hover:bg-subtle"
                      >
                        <Pencil className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
                        <span>Rename</span>
                      </button>
                      <button
                        ref={(el) => {
                          menuItemRefs.current[1] = el;
                        }}
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setOpenMenuId(null);
                          onRequestDeleteConversation(conversation);
                        }}
                        className="flex h-10 w-full items-center gap-2 rounded-sm px-2.5 text-left text-sm text-danger transition-colors hover:bg-danger-bg"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Delete</span>
                      </button>
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}

export function ConversationSidebar(props: ConversationSidebarProps) {
  const { isDrawerOpen, onCloseDrawer, triggerRef } = props;
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const drawerPanelRef = useRef<HTMLElement | null>(null);
  const wasOpenRef = useRef(false);

  // Move focus into drawer when opened, and restore focus to trigger when closed.
  useEffect(() => {
    if (isDrawerOpen) {
      wasOpenRef.current = true;
      closeButtonRef.current?.focus();
    } else if (wasOpenRef.current) {
      wasOpenRef.current = false;
      triggerRef.current?.focus();
    }
  }, [isDrawerOpen, triggerRef]);

  // Close mobile drawer on Escape and trap Tab / Shift+Tab focus inside it.
  useEffect(() => {
    if (!isDrawerOpen) return;

    const FOCUSABLE_SELECTOR = [
      'a[href]',
      'button:not([disabled])',
      'input:not([disabled])',
      'select:not([disabled])',
      'textarea:not([disabled])',
      '[tabindex]:not([tabindex="-1"])',
    ].join(",");

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onCloseDrawer();
        return;
      }

      if (event.key === "Tab") {
        const panel = drawerPanelRef.current;
        if (!panel) return;
        const focusable = Array.from(
          panel.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
        ).filter(
          (el) =>
            !el.hasAttribute("hidden") &&
            el.getAttribute("aria-hidden") !== "true" &&
            window.getComputedStyle(el).display !== "none" &&
            window.getComputedStyle(el).visibility !== "hidden",
        );
        if (focusable.length === 0) {
          event.preventDefault();
          return;
        }
        const first = focusable[0]!;
        const last = focusable[focusable.length - 1]!;
        const active = document.activeElement as HTMLElement | null;

        if (event.shiftKey) {
          if (!active || !panel.contains(active) || active === first) {
            event.preventDefault();
            last.focus();
          }
        } else if (!active || !panel.contains(active) || active === last) {
          event.preventDefault();
          first.focus();
        }
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isDrawerOpen, onCloseDrawer]);

  return (
    <>
      {/* Desktop persistent sidebar (260px) */}
      <aside
        aria-label="Conversations"
        className="hidden h-full min-h-0 w-[260px] shrink-0 border-r border-line md:flex md:flex-col"
      >
        <SidebarContent {...props} showCloseButton={false} />
      </aside>

      {/* Mobile slide-over drawer */}
      {isDrawerOpen ? (
        <div
          className="fixed inset-0 z-40 flex md:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Conversations"
        >
          <div
            data-testid="conversation-drawer-backdrop"
            onClick={onCloseDrawer}
            className="fixed inset-0 bg-[var(--overlay)]"
            aria-hidden="true"
          />
          <aside
            ref={drawerPanelRef}
            className="relative z-10 flex h-full w-[min(88vw,320px)] flex-col border-r border-line bg-surface shadow-panel"
          >
            <SidebarContent
              {...props}
              showCloseButton={true}
              closeButtonRef={closeButtonRef}
            />
          </aside>
        </div>
      ) : null}
    </>
  );
}
