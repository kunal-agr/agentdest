"use client";

import { useChat } from "@ai-sdk/react";
import {
  DefaultChatTransport,
  getToolName,
  isTextUIPart,
  isToolUIPart,
  type UIMessage,
} from "ai";
import {
  AlertCircle,
  LoaderCircle,
  MessageSquare,
  PanelLeft,
  RotateCcw,
  Send,
  Square,
  Volume2,
} from "lucide-react";
import { type FormEvent, type KeyboardEvent, useCallback, useEffect, useRef, useState } from "react";
import useSWR from "swr";
import { ConversationSidebar } from "@/components/chat/ConversationSidebar";
import { DeleteConversationDialog } from "@/components/chat/DeleteConversationDialog";
import { MarkdownMessage } from "@/components/chat/MarkdownMessage";
import { MicPrivacyDialog } from "@/components/chat/MicPrivacyDialog";
import { isNearBottom, shouldAutoScrollToBottom } from "@/components/chat/scroll";
import { ToolCallCard } from "@/components/chat/ToolCallCard";
import { TracePanel } from "@/components/chat/TracePanel";
import { useSpeechRecognition } from "@/components/chat/useSpeechRecognition";
import {
  useSpeechSynthesis,
  VOICE_PREVIEW_MESSAGE_ID,
} from "@/components/chat/useSpeechSynthesis";
import { VoiceButton } from "@/components/chat/VoiceButton";
import { VoiceSettingsPopover } from "@/components/chat/VoiceSettingsPopover";
import { Button } from "@/components/ui/Button";
import {
  formatConfirmationFollowUpMessage,
  type ConfirmationResolutionEvent,
} from "@/lib/confirmations-api";
import {
  CONVERSATIONS_LIST_KEY,
  type ConversationDto,
  deleteConversation,
  fetchConversation,
  fetchConversations,
  getFriendlyErrorMessage,
  type MessageDto,
  renameConversation,
} from "@/lib/conversations-api";
import { markdownToSpeechText } from "@/lib/speech-text";
import { useSubmitGuard } from "@/lib/use-submit-guard";

export const DAILY_LIMIT_MESSAGE =
  "You've reached your daily AI limit. You can keep managing tasks in Classic mode, or try again after your limit resets.";
export const RATE_LIMIT_RETRY_COOLDOWN_SECONDS = 15;
export const MUTATING_TOOL_ERROR_HINT =
  "Some task changes may have already completed. Please check Classic mode before sending again to avoid duplicates.";
export const MAX_CACHED_CHAT_SLOTS = 5;

export interface ChatSlotState {
  key: number;
  conversationId: string | undefined;
  initialMessages: UIMessage[];
  lastUsedAt: number;
  inFlight: boolean;
  hasCooldown: boolean;
}

/**
 * Evicts the least-recently-used idle slots only when `slots.length > maxSlots`.
 * Never evicts the active slot, an in-flight (submitted/streaming) slot, or a slot
 * with an active rate-limit cooldown.
 */
export function evictIdleSlots(
  slots: ChatSlotState[],
  activeSlotKey: number,
  maxSlots: number = MAX_CACHED_CHAT_SLOTS,
): ChatSlotState[] {
  if (slots.length <= maxSlots) return slots;

  const evictable = slots
    .filter((slot) => slot.key !== activeSlotKey && !slot.inFlight && !slot.hasCooldown)
    .sort((a, b) => a.lastUsedAt - b.lastUsedAt);

  const toRemove = new Set<number>();
  let remaining = slots.length;
  for (const candidate of evictable) {
    if (remaining <= maxSlots) break;
    toRemove.add(candidate.key);
    remaining -= 1;
  }

  if (toRemove.size === 0) return slots;
  return slots.filter((slot) => !toRemove.has(slot.key));
}

const MUTATING_TOOL_NAMES = new Set([
  "createTask",
  "updateTask",
  "completeTask",
  "bulkCreateTasks",
  "bulkUpdateTasks",
]);

const EXAMPLE_PROMPTS = [
  "Add task submit quarterly report tomorrow at 3pm",
  "kal 5 baje milk lana add kar",
  "Show my pending high priority tasks",
] as const;

interface ParsedApiError {
  code?: string;
  message: string;
  reason?: string;
  resetAt?: string;
  retryable?: boolean;
  toolsExecuted?: boolean;
}

interface DailyCapState {
  message: string;
  resetAt?: string;
}

function parseChatError(error: Error): ParsedApiError {
  const raw = error.message?.trim();
  if (!raw) {
    return {
      message: "Something went wrong while sending your message. Please try again.",
    };
  }
  try {
    const parsed = JSON.parse(raw) as {
      code?: unknown;
      message?: unknown;
      retryable?: unknown;
      toolsExecuted?: unknown;
      error?: {
        code?: unknown;
        message?: unknown;
        details?: { reason?: unknown; resetAt?: unknown };
      };
    };
    // Typed SSE stream error shape emitted by runAgentStream
    if (typeof parsed.code === "string" && typeof parsed.message === "string") {
      return {
        code: parsed.code,
        message:
          parsed.message.trim().length > 0
            ? parsed.message
            : "Something went wrong while sending your message. Please try again.",
        retryable: typeof parsed.retryable === "boolean" ? parsed.retryable : undefined,
        toolsExecuted:
          typeof parsed.toolsExecuted === "boolean" ? parsed.toolsExecuted : undefined,
      };
    }
    // Standard API JSON error envelope { error: { code, message, details } }
    const code = typeof parsed.error?.code === "string" ? parsed.error.code : undefined;
    const message =
      typeof parsed.error?.message === "string" && parsed.error.message.trim().length > 0
        ? parsed.error.message
        : "Something went wrong while sending your message. Please try again.";
    const reason =
      typeof parsed.error?.details?.reason === "string" ? parsed.error.details.reason : undefined;
    const resetAt =
      typeof parsed.error?.details?.resetAt === "string"
        ? parsed.error.details.resetAt
        : undefined;
    return { code, message, reason, resetAt };
  } catch {
    return { message: raw };
  }
}

function formatResetTime(iso: string, timeZone: string): string | null {
  try {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return null;
    return new Intl.DateTimeFormat("en-US", {
      timeZone,
      hour: "numeric",
      minute: "2-digit",
      month: "short",
      day: "numeric",
    }).format(date);
  } catch {
    return null;
  }
}

function isOkEnvelope(output: unknown): boolean {
  return (
    output !== null &&
    typeof output === "object" &&
    (output as { ok?: unknown }).ok === true
  );
}

function toUIMessages(messages: MessageDto[]): UIMessage[] {
  return messages.map((msg) => ({
    id: msg.id,
    role: msg.role,
    parts: (Array.isArray(msg.parts) ? msg.parts : []) as UIMessage["parts"],
  }));
}

function collectCompletedMutatingToolCallIds(messages: UIMessage[]): Set<string> {
  const ids = new Set<string>();
  for (const message of messages) {
    if (message.role !== "assistant") continue;
    for (const part of message.parts) {
      if (!isToolUIPart(part) || part.state !== "output-available") continue;
      if (!MUTATING_TOOL_NAMES.has(getToolName(part))) continue;
      if (isOkEnvelope(part.output)) {
        ids.add(part.toolCallId);
      }
    }
  }
  return ids;
}

function collectConfirmationRefreshCounts(messages: UIMessage[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const message of messages) {
    if (message.role !== "assistant") continue;
    for (const part of message.parts) {
      if (!isToolUIPart(part) || part.state !== "output-available") continue;
      if (getToolName(part) !== "cancelPendingAction") continue;
      if (!isOkEnvelope(part.output)) continue;
      const data = (part.output as { data?: { confirmationId?: unknown } }).data;
      if (typeof data?.confirmationId === "string" && data.confirmationId) {
        counts[data.confirmationId] = (counts[data.confirmationId] ?? 0) + 1;
      }
    }
  }
  return counts;
}

interface ManagedTransport {
  transport: DefaultChatTransport<UIMessage>;
  activate: () => void;
  dispose: () => void;
}

function createChatTransport(options: {
  initialConversationId?: string;
  onConversationCreated: (id: string) => void;
}): ManagedTransport {
  let activeConversationId = options.initialConversationId;
  let disposed = false;
  const activeControllers = new Set<AbortController>();

  const transport = new DefaultChatTransport<UIMessage>({
    api: "/api/chat",
    fetch: async (input, init) => {
      if (disposed) {
        throw new Error("Unable to send message right now. Please try again.");
      }

      const controller = new AbortController();
      activeControllers.add(controller);

      const upstreamSignal = init?.signal;
      const forwardAbort = () => controller.abort(upstreamSignal?.reason);
      if (upstreamSignal) {
        if (upstreamSignal.aborted) {
          controller.abort(upstreamSignal.reason);
        } else {
          upstreamSignal.addEventListener("abort", forwardAbort, { once: true });
        }
      }

      try {
        const response = await fetch(input, { ...init, signal: controller.signal });
        if (disposed) {
          // Discard body and headers so a late response can never affect a new conversation.
          void response.body?.cancel();
          throw new DOMException("Conversation switched", "AbortError");
        }
        const returnedConversationId = response.headers.get("x-conversation-id");
        if (returnedConversationId && !activeConversationId) {
          activeConversationId = returnedConversationId;
          options.onConversationCreated(returnedConversationId);
        }
        return response;
      } finally {
        activeControllers.delete(controller);
        if (upstreamSignal) {
          upstreamSignal.removeEventListener("abort", forwardAbort);
        }
      }
    },
    prepareSendMessagesRequest: ({ messages }) => {
      const lastUserMessage = [...messages].reverse().find((msg) => msg.role === "user");
      const textParts = (lastUserMessage?.parts ?? [])
        .filter(isTextUIPart)
        .map((part) => ({ type: "text" as const, text: part.text }));

      return {
        body: {
          ...(activeConversationId ? { conversationId: activeConversationId } : {}),
          message: {
            ...(lastUserMessage?.id ? { id: lastUserMessage.id } : {}),
            role: "user" as const,
            parts: textParts,
          },
        },
      };
    },
  });

  return {
    transport,
    activate: () => {
      disposed = false;
    },
    dispose: () => {
      disposed = true;
      for (const controller of activeControllers) {
        controller.abort();
      }
      activeControllers.clear();
    },
  };
}

interface ConversationChatProps {
  slotKey: number;
  conversationId?: string;
  initialMessages: UIMessage[];
  timeZone: string;
  isVisible: boolean;
  isActive: boolean;
  dailyCap: DailyCapState | null;
  onDailyCapReached: (state: DailyCapState) => void;
  onConversationCreated: (slotKey: number, id: string) => void;
  onSlotStatusChange: (
    slotKey: number,
    state: { inFlight: boolean; hasCooldown: boolean },
  ) => void;
  onTasksMutated: () => void;
  speechSupported: boolean;
  hasSpeechVoice: boolean;
  autoRead: boolean;
  speakingMessageId: string | null;
  onSpeak: (messageId: string, text: string) => void;
  onStopSpeech: () => void;
  micSupported: boolean;
  micListening: boolean;
  micInterimTranscript: string;
  micError: string | null;
  onMicClick: () => void;
  onStopMic: () => void;
  onClearMicError: () => void;
  onRegisterMicTarget: (slotKey: number, handler: ((text: string) => void) | null) => void;
  voiceSettingsSlot: React.ReactNode;
}

function ConversationChat({
  slotKey,
  conversationId,
  initialMessages,
  timeZone,
  isVisible,
  isActive,
  dailyCap,
  onDailyCapReached,
  onConversationCreated,
  onSlotStatusChange,
  onTasksMutated,
  speechSupported,
  hasSpeechVoice,
  autoRead,
  speakingMessageId,
  onSpeak,
  onStopSpeech,
  micSupported,
  micListening,
  micInterimTranscript,
  micError,
  onMicClick,
  onStopMic,
  onClearMicError,
  onRegisterMicTarget,
  voiceSettingsSlot,
}: ConversationChatProps) {
  const handleCreated = useCallback(
    (id: string) => {
      onConversationCreated(slotKey, id);
    },
    [onConversationCreated, slotKey],
  );
  const [managedTransport] = useState(() =>
    createChatTransport({
      initialConversationId: conversationId,
      onConversationCreated: handleCreated,
    }),
  );
  const [input, setInput] = useState("");
  const [sendError, setSendError] = useState<string | null>(null);
  const [retryCooldown, setRetryCooldown] = useState(0);
  const pendingFollowUpRef = useRef(false);
  const lastSubmittedTextRef = useRef<string | null>(null);
  const clearErrorRef = useRef<() => void>(() => {});
  const autoReadHandledIdsRef = useRef<Set<string>>(
    new Set(initialMessages.filter((m) => m.role === "assistant").map((m) => m.id)),
  );
  const isSlotVisibleRef = useRef(isVisible && isActive);
  const autoReadRef = useRef(autoRead);
  const speechSupportedRef = useRef(speechSupported && hasSpeechVoice);
  const onSpeakRef = useRef(onSpeak);
  const { isSubmitting, run: runSubmitGuard } = useSubmitGuard();

  const { messages, sendMessage, stop, regenerate, status, error, clearError } = useChat({
    transport: managedTransport.transport,
    messages: initialMessages,
    onFinish: ({ message }) => {
      pendingFollowUpRef.current = false;
      lastSubmittedTextRef.current = null;
      if (message.role !== "assistant") return;
      if (autoReadHandledIdsRef.current.has(message.id)) return;
      autoReadHandledIdsRef.current.add(message.id);
      if (!speechSupportedRef.current || !autoReadRef.current || !isSlotVisibleRef.current) {
        return;
      }
      const assistantText = message.parts
        .filter(isTextUIPart)
        .map((part) => part.text)
        .join("\n\n");
      if (!markdownToSpeechText(assistantText)) return;
      onSpeakRef.current(message.id, assistantText);
    },
    onError: (err) => {
      const parsed = parseChatError(err);
      if (pendingFollowUpRef.current && parsed.code === "RATE_LIMITED") {
        // Card already shows the authoritative Confirmed/Cancelled state; avoid alarming errors on 429 follow-ups.
        pendingFollowUpRef.current = false;
        lastSubmittedTextRef.current = null;
        queueMicrotask(() => clearErrorRef.current());
        return;
      }
      pendingFollowUpRef.current = false;
      if (parsed.code === "CONFLICT" && lastSubmittedTextRef.current) {
        // Preserve the user's typed text when a concurrent chat request is rejected with 409.
        const savedText = lastSubmittedTextRef.current;
        lastSubmittedTextRef.current = null;
        setInput((prev) => (prev.length > 0 ? prev : savedText));
        return;
      }
      lastSubmittedTextRef.current = null;
      if (parsed.code === "PROVIDER_RATE_LIMITED") {
        setRetryCooldown(RATE_LIMIT_RETRY_COOLDOWN_SECONDS);
      }
      if (parsed.code === "RATE_LIMITED" && parsed.reason === "DAILY_CAP") {
        onDailyCapReached({
          message: DAILY_LIMIT_MESSAGE,
          resetAt: parsed.resetAt,
        });
      }
    },
  });

  useEffect(() => {
    clearErrorRef.current = clearError;
  }, [clearError]);

  const hasRetryCooldown = retryCooldown > 0;
  useEffect(() => {
    if (!hasRetryCooldown) return;
    const timer = window.setInterval(() => {
      setRetryCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [hasRetryCooldown]);

  // Activate on mount/StrictMode remount; dispose transport and abort in-flight stream on unmount.
  useEffect(() => {
    managedTransport.activate();
    return () => {
      managedTransport.dispose();
      void stop();
    };
  }, [managedTransport, stop]);

  const mutatedToolCallIdsRef = useRef<Set<string>>(
    collectCompletedMutatingToolCallIds(initialMessages),
  );
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  // Tracks whether the user *was* at the bottom before new streamed content arrived.
  const wasAtBottomRef = useRef(true);

  const isBusy = status === "submitted" || status === "streaming";
  const isSlotVisible = isVisible && isActive;

  useEffect(() => {
    isSlotVisibleRef.current = isSlotVisible;
    autoReadRef.current = autoRead;
    speechSupportedRef.current = speechSupported && hasSpeechVoice;
    onSpeakRef.current = onSpeak;
  }, [isSlotVisible, autoRead, speechSupported, hasSpeechVoice, onSpeak]);

  // Register this slot as the active transcript target (never auto-sends).
  useEffect(() => {
    if (!isSlotVisible) {
      onRegisterMicTarget(slotKey, null);
      return;
    }
    const handleTranscript = (text: string) => {
      const cleaned = text.trim();
      if (!cleaned) return;
      onClearMicError();
      setInput((prev) => {
        const next = prev.trim().length > 0 ? `${prev.trimEnd()} ${cleaned}` : cleaned;
        return next.slice(0, 4000);
      });
      textareaRef.current?.focus();
    };
    onRegisterMicTarget(slotKey, handleTranscript);
    return () => {
      onRegisterMicTarget(slotKey, null);
    };
  }, [isSlotVisible, slotKey, onRegisterMicTarget, onClearMicError]);

  useEffect(() => {
    onSlotStatusChange(slotKey, { inFlight: isBusy, hasCooldown: hasRetryCooldown });
  }, [slotKey, isBusy, hasRetryCooldown, onSlotStatusChange]);

  const parsedError = error ? parseChatError(error) : null;
  const visibleError = parsedError ?? (sendError ? { message: sendError } : null);
  const isDailyCapError =
    parsedError?.code === "RATE_LIMITED" && parsedError.reason === "DAILY_CAP";
  const effectiveDailyCap =
    dailyCap ??
    (isDailyCapError
      ? { message: DAILY_LIMIT_MESSAGE, resetAt: parsedError.resetAt }
      : null);

  // Derive polite status announcements only for the active, visible slot.
  const confirmationRefreshById = collectConfirmationRefreshCounts(messages);
  const hasAssistantReply = messages.some((m) => m.role === "assistant");
  const statusAnnouncement = !isSlotVisible
    ? ""
    : status === "submitted"
      ? "AgentDest is working."
      : status === "ready" && hasAssistantReply
        ? "Response complete."
        : status === "error"
          ? "An error occurred while generating a response."
          : "";

  // Revalidate task list after any new successful mutating tool call completes.
  useEffect(() => {
    let mutated = false;
    for (const message of messages) {
      if (message.role !== "assistant") continue;
      for (const part of message.parts) {
        if (!isToolUIPart(part) || part.state !== "output-available") continue;
        const toolName = getToolName(part);
        if (!MUTATING_TOOL_NAMES.has(toolName)) continue;
        if (mutatedToolCallIdsRef.current.has(part.toolCallId)) continue;
        if (isOkEnvelope(part.output)) {
          mutatedToolCallIdsRef.current.add(part.toolCallId);
          mutated = true;
        }
      }
    }
    if (mutated) {
      onTasksMutated();
    }
  }, [messages, onTasksMutated]);

  function scrollToBottom() {
    const el = scrollContainerRef.current;
    if (!el) return;
    if (typeof el.scrollTo === "function") {
      el.scrollTo({ top: el.scrollHeight });
    } else {
      el.scrollTop = el.scrollHeight;
    }
  }

  // Auto-scroll to bottom on new content only when this slot is visible and user was at the bottom.
  useEffect(() => {
    if (!shouldAutoScrollToBottom({ isVisible: isSlotVisible, wasAtBottom: wasAtBottomRef.current })) {
      return;
    }
    scrollToBottom();
  }, [messages, status, isSlotVisible]);

  // Resize textarea up to max 5 lines (CSS max-h-32 caps height).
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 128)}px`;
  }, [input]);

  function handleScroll() {
    const el = scrollContainerRef.current;
    if (!el) return;
    wasAtBottomRef.current = isNearBottom({
      scrollHeight: el.scrollHeight,
      scrollTop: el.scrollTop,
      clientHeight: el.clientHeight,
    });
  }

  async function handleSubmit(event?: FormEvent) {
    event?.preventDefault();
    const trimmed = input.trim();
    if (!isSlotVisible || !trimmed || isBusy || isSubmitting || effectiveDailyCap) return;
    await runSubmitGuard(async () => {
      onStopSpeech();
      onStopMic();
      clearError();
      setSendError(null);
      wasAtBottomRef.current = true;
      scrollToBottom();
      lastSubmittedTextRef.current = trimmed;
      setInput("");
      try {
        await sendMessage({ text: trimmed });
      } catch (err) {
        // Preserve unsent text and surface a friendly client-side error with Retry.
        lastSubmittedTextRef.current = null;
        setInput((prev) => (prev.length > 0 ? prev : trimmed));
        const message =
          err instanceof Error && err.message.trim().length > 0
            ? parseChatError(err).message
            : "Something went wrong while sending your message. Please try again.";
        setSendError(message);
      }
    });
  }

  const handleConfirmationResolved = useCallback(
    (event: ConfirmationResolutionEvent) => {
      if (event.status === "CONFIRMED") {
        onTasksMutated();
      }
      if (isBusy) return;
      const text = formatConfirmationFollowUpMessage(event);
      pendingFollowUpRef.current = true;
      void sendMessage({ text }).catch(() => {
        pendingFollowUpRef.current = false;
      });
    },
    [isBusy, onTasksMutated, sendMessage],
  );

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void handleSubmit();
    }
  }

  const formattedReset = effectiveDailyCap?.resetAt
    ? formatResetTime(effectiveDailyCap.resetAt, timeZone)
    : null;

  return (
    <div
      hidden={!isActive}
      aria-hidden={!isActive}
      inert={!isActive}
      data-slot-active={isActive ? "true" : "false"}
      className={
        isActive
          ? "mx-auto flex min-h-0 w-full max-w-[760px] flex-1 flex-col overflow-hidden px-4 py-4 sm:px-6 sm:py-6"
          : "hidden"
      }
    >
      <div className="sr-only" aria-live="polite">
        {statusAnnouncement}
      </div>

      <div
        ref={scrollContainerRef}
        onScroll={handleScroll}
        role="log"
        aria-label="Conversation messages"
        className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto pr-2.5 pb-4 sm:pr-3"
      >
        {messages.length === 0 ? (
          <div className="my-auto flex flex-col items-start gap-3 py-8 [@media(max-height:500px)]:my-0 [@media(max-height:500px)]:gap-1.5 [@media(max-height:500px)]:py-2">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-sm border border-line bg-subtle text-muted [@media(max-height:500px)]:hidden">
              <MessageSquare className="h-[18px] w-[18px]" strokeWidth={1.8} aria-hidden="true" />
            </span>
            <div>
              <p className="font-display text-lg font-semibold text-ink [@media(max-height:500px)]:text-sm">
                Tell AgentDest what you want to get done.
              </p>
              <p className="mt-1 text-sm text-muted [@media(max-height:500px)]:hidden">
                You can write in English or Hinglish. Try one of these:
              </p>
            </div>
            <ul className="flex flex-wrap gap-2 text-sm text-muted [@media(max-height:500px)]:gap-1.5">
              {EXAMPLE_PROMPTS.map((prompt) => (
                <li key={prompt}>
                  <button
                    type="button"
                    onClick={() => {
                      if (effectiveDailyCap || isBusy || isSubmitting) return;
                      setInput(prompt);
                      textareaRef.current?.focus();
                    }}
                    disabled={Boolean(effectiveDailyCap) || isBusy || isSubmitting}
                    className="inline-flex min-h-11 cursor-pointer items-center rounded-sm border border-line bg-surface px-3 py-2 text-left text-sm leading-relaxed text-ink transition-colors hover:border-line-strong hover:bg-subtle disabled:cursor-not-allowed disabled:text-faint sm:min-h-0 sm:py-1.5 [@media(max-height:500px)]:min-h-8 [@media(max-height:500px)]:px-2 [@media(max-height:500px)]:py-1 [@media(max-height:500px)]:text-xs [@media(max-height:500px)]:leading-snug"
                  >
                    &ldquo;{prompt}&rdquo;
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {messages.map((message) => {
          const isUser = message.role === "user";

          if (isUser) {
            const text = message.parts
              .filter(isTextUIPart)
              .map((part) => part.text)
              .join("");

            return (
              <div
                key={message.id}
                className="ml-auto max-w-[78%] rounded-[14px] bg-brand-soft px-3.5 py-2.5 text-sm leading-[22px] whitespace-pre-wrap text-ink"
              >
                {text}
              </div>
            );
          }

          const isLastMessage = message.id === messages[messages.length - 1]?.id;
          const showTrace = !(isBusy && isLastMessage);
          const assistantText = message.parts
            .filter(isTextUIPart)
            .map((part) => part.text)
            .join("\n\n");
          const canSpeakText =
            showTrace && markdownToSpeechText(assistantText).length > 0;
          const isSpeakingThis = speakingMessageId === message.id;

          const speakerLabel = !speechSupported
            ? "Read aloud isn't supported in this browser."
            : !hasSpeechVoice
              ? "No en-IN or hi-IN voice is available in this browser."
              : isSpeakingThis
                ? "Stop reading"
                : "Read reply aloud";

          return (
            <div key={message.id} className="mr-auto w-full max-w-full space-y-2.5">
              <div className="flex items-center gap-1.5">
                <div className="text-xs font-medium text-muted">AgentDest</div>
                {canSpeakText ? (
                  <button
                    type="button"
                    disabled={!speechSupported || !hasSpeechVoice}
                    aria-label={speakerLabel}
                    title={speakerLabel}
                    onClick={() => {
                      if (!speechSupported || !hasSpeechVoice) return;
                      if (isSpeakingThis) {
                        onStopSpeech();
                      } else {
                        onSpeak(message.id, assistantText);
                      }
                    }}
                    className={`inline-flex h-11 w-11 items-center justify-center rounded-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:cursor-not-allowed disabled:text-faint sm:h-7 sm:w-7 ${
                      isSpeakingThis
                        ? "bg-subtle text-ink hover:bg-raised"
                        : "text-muted hover:bg-subtle hover:text-ink"
                    }`}
                  >
                    {isSpeakingThis ? (
                      <Square className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />
                    ) : (
                      <Volume2 className="h-4 w-4 sm:h-3.5 sm:w-3.5" strokeWidth={1.8} aria-hidden="true" />
                    )}
                  </button>
                ) : null}
              </div>
              {message.parts.map((part, index) => {
                if (isTextUIPart(part)) {
                  if (!part.text) return null;
                  return <MarkdownMessage key={`${message.id}-text-${index}`} content={part.text} />;
                }
                if (isToolUIPart(part)) {
                  return (
                    <ToolCallCard
                      key={part.toolCallId}
                      part={part}
                      confirmationRefreshById={confirmationRefreshById}
                      onConfirmationResolved={handleConfirmationResolved}
                    />
                  );
                }
                return null;
              })}
              {showTrace ? <TracePanel messageId={message.id} /> : null}
            </div>
          );
        })}

        {status === "submitted" ? (
          <div className="flex items-center gap-2 text-xs text-muted">
            <LoaderCircle className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            <span>Working…</span>
          </div>
        ) : null}
      </div>

      {effectiveDailyCap ? (
        <div
          role="alert"
          className="mb-3 rounded-sm border border-warning/40 bg-warning-bg px-3.5 py-2.5 text-xs leading-relaxed text-ink"
        >
          <div className="flex items-start gap-2">
            <AlertCircle
              className="mt-0.5 h-4 w-4 shrink-0 text-warning"
              strokeWidth={1.8}
              aria-hidden="true"
            />
            <div>
              <p>{effectiveDailyCap.message}</p>
              {formattedReset ? (
                <p className="mt-1 text-muted">Resets around {formattedReset}.</p>
              ) : null}
            </div>
          </div>
        </div>
      ) : visibleError ? (
        <div
          role="alert"
          className={`mb-3 flex flex-wrap items-center justify-between gap-2 rounded-sm border px-3 py-2 text-xs text-ink ${
            visibleError.code === "PROVIDER_RATE_LIMITED" ||
            visibleError.code === "PROVIDER_OVERLOADED"
              ? "border-warning/40 bg-warning-bg"
              : "border-danger/40 bg-danger-bg"
          }`}
        >
          <span className="flex items-start gap-1.5">
            <AlertCircle
              className={`mt-0.5 h-4 w-4 shrink-0 ${
                visibleError.code === "PROVIDER_RATE_LIMITED" ||
                visibleError.code === "PROVIDER_OVERLOADED"
                  ? "text-warning"
                  : "text-danger"
              }`}
              strokeWidth={1.8}
              aria-hidden="true"
            />
            <span className="space-y-1">
              <span className="block">{visibleError.message}</span>
              {visibleError.toolsExecuted ? (
                <span className="block text-muted">{MUTATING_TOOL_ERROR_HINT}</span>
              ) : null}
            </span>
          </span>
          {visibleError.toolsExecuted ? null : (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={isSubmitting || retryCooldown > 0}
              onClick={() => {
                if (isSubmitting || retryCooldown > 0) return;
                const shouldResendInput = Boolean(sendError && input.trim());
                if (shouldResendInput) {
                  clearError();
                  setSendError(null);
                  void handleSubmit();
                  return;
                }
                void runSubmitGuard(async () => {
                  clearError();
                  setSendError(null);
                  setRetryCooldown(0);
                  await regenerate();
                });
              }}
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              {retryCooldown > 0 ? `Retry (${retryCooldown}s)` : "Retry"}
            </Button>
          )}
        </div>
      ) : null}

      <div className="sticky bottom-0 bg-app pb-[env(safe-area-inset-bottom)]">
        {isSlotVisible && micError ? (
          <div
            role="alert"
            className="mb-2 flex items-start justify-between gap-2 rounded-sm border border-warning/40 bg-warning-bg px-3 py-2 text-xs text-ink"
          >
            <span className="flex items-start gap-1.5">
              <AlertCircle
                className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning"
                strokeWidth={1.8}
                aria-hidden="true"
              />
              <span>{micError}</span>
            </span>
            <button
              type="button"
              onClick={onClearMicError}
              className="inline-flex min-h-11 shrink-0 items-center rounded-sm px-2 text-xs font-medium text-muted underline-offset-2 hover:text-ink hover:underline sm:min-h-0 sm:px-0"
            >
              Dismiss
            </button>
          </div>
        ) : null}

        {isSlotVisible && micListening ? (
          <p
            aria-live="polite"
            className="mb-1.5 truncate px-1 text-xs text-muted"
          >
            {micInterimTranscript ? `Listening: ${micInterimTranscript}` : "Listening…"}
          </p>
        ) : null}

        <form
          onSubmit={(event) => void handleSubmit(event)}
          className={`flex min-h-[58px] flex-col gap-1.5 rounded-[14px] border border-line bg-surface p-2 focus-within:ring-2 focus-within:ring-focus sm:flex-row sm:items-end sm:gap-2 ${
            effectiveDailyCap ? "bg-subtle" : ""
          }`}
        >
          <label htmlFor={`agent-chat-input-${slotKey}`} className="sr-only">
            Message AgentDest
          </label>
          <textarea
            ref={textareaRef}
            id={`agent-chat-input-${slotKey}`}
            rows={1}
            value={input}
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={handleKeyDown}
            disabled={isBusy || isSubmitting || Boolean(effectiveDailyCap)}
            maxLength={4000}
            placeholder={
              effectiveDailyCap
                ? "Daily AI limit reached — switch to Classic mode to manage tasks."
                : "Message AgentDest…"
            }
            className={`max-h-32 min-h-[40px] w-full resize-none bg-transparent px-2 py-2 text-sm text-ink placeholder:text-faint focus:outline-none focus-visible:outline-none disabled:cursor-not-allowed disabled:text-muted sm:flex-1 ${
              input.length === 0 ? "overflow-y-hidden" : "overflow-y-auto"
            }`}
          />

          <div className="flex shrink-0 items-center justify-end gap-1.5">
            {voiceSettingsSlot}

            <VoiceButton
              supported={micSupported}
              listening={isSlotVisible && micListening}
              disabled={isBusy || isSubmitting || Boolean(effectiveDailyCap)}
              onClick={onMicClick}
            />

            {isBusy ? (
              <Button
                type="button"
                variant="secondary"
                size="icon"
                onClick={() => void stop()}
                aria-label="Stop generating"
              >
                <Square className="h-4 w-4" aria-hidden="true" />
              </Button>
            ) : (
              <Button
                type="submit"
                variant="primary"
                size="icon"
                disabled={!input.trim() || isSubmitting || Boolean(effectiveDailyCap)}
                aria-label="Send message"
              >
                <Send className="h-4 w-4" aria-hidden="true" />
              </Button>
            )}
          </div>
        </form>
        <p className="mt-1.5 hidden text-center text-[11px] text-faint sm:block">
          Enter to send · Shift+Enter for new line
        </p>
      </div>
    </div>
  );
}

export interface ChatPanelProps {
  timeZone: string;
  isVisible: boolean;
  onTasksMutated: () => void;
}

export function ChatPanel({ timeZone, isVisible, onTasksMutated }: ChatPanelProps) {
  const {
    data: conversations = [],
    isLoading: isListLoading,
    error: listError,
    mutate: mutateConversations,
  } = useSWR<ConversationDto[]>(CONVERSATIONS_LIST_KEY, fetchConversations, {
    revalidateOnFocus: false,
  });

  const {
    supported: speechSupported,
    voicesReady: speechVoicesReady,
    voices: speechVoices,
    settings: voiceSettings,
    speakingMessageId,
    updateSettings: updateVoiceSettings,
    speak: speakMessage,
    previewVoice,
    stop: stopSpeech,
  } = useSpeechSynthesis();

  const [micNoticeOpen, setMicNoticeOpen] = useState(false);
  const [micInterimTranscript, setMicInterimTranscript] = useState("");
  const micTargetRef = useRef<{ slotKey: number; handler: (text: string) => void } | null>(null);

  const registerMicTarget = useCallback(
    (slotKey: number, handler: ((text: string) => void) | null) => {
      if (handler) {
        micTargetRef.current = { slotKey, handler };
      } else if (micTargetRef.current?.slotKey === slotKey) {
        micTargetRef.current = null;
      }
    },
    [],
  );

  const handleFinalTranscript = useCallback((text: string) => {
    micTargetRef.current?.handler(text);
  }, []);

  const {
    supported: micSupported,
    listening: micListening,
    error: micError,
    clearError: clearMicError,
    start: startMic,
    stop: stopMic,
  } = useSpeechRecognition({
    lang: voiceSettings.recognitionLang,
    onFinalTranscript: handleFinalTranscript,
    onInterimTranscript: setMicInterimTranscript,
    onStart: stopSpeech,
  });

  const handleMicClick = useCallback(() => {
    if (!micSupported) return;
    if (micListening) {
      stopMic();
      return;
    }
    if (!voiceSettings.micNoticeAccepted) {
      setMicNoticeOpen(true);
      return;
    }
    stopSpeech();
    startMic();
  }, [micSupported, micListening, voiceSettings.micNoticeAccepted, stopMic, stopSpeech, startMic]);

  const handleAcceptMicNotice = useCallback(() => {
    updateVoiceSettings({ micNoticeAccepted: true });
    setMicNoticeOpen(false);
    stopSpeech();
    startMic();
  }, [updateVoiceSettings, stopSpeech, startMic]);

  // Per-user daily cap state lives above all chat slots so New chat / switching never clears it.
  const [dailyCap, setDailyCap] = useState<DailyCapState | null>(null);
  const [slots, setSlots] = useState<ChatSlotState[]>([
    {
      key: 0,
      conversationId: undefined,
      initialMessages: [],
      lastUsedAt: 0,
      inFlight: false,
      hasCooldown: false,
    },
  ]);
  const [activeSlotKey, setActiveSlotKey] = useState(0);
  const [selectedConversationId, setSelectedConversationId] = useState<string | undefined>(
    undefined,
  );
  const [loadingConversation, setLoadingConversation] = useState(false);
  const [loadError, setLoadError] = useState<{ id: string; message: string } | null>(null);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [deletingConversation, setDeletingConversation] = useState<ConversationDto | null>(null);

  const drawerTriggerRef = useRef<HTMLButtonElement | null>(null);
  const loadSeqRef = useRef(0);
  const loadAbortRef = useRef<AbortController | null>(null);
  const slotSeqRef = useRef(0);
  const slotClockRef = useRef(0);
  const activeSlotKeyRef = useRef(0);
  const slotsRef = useRef<ChatSlotState[]>(slots);

  useEffect(() => {
    activeSlotKeyRef.current = activeSlotKey;
  }, [activeSlotKey]);

  useEffect(() => {
    slotsRef.current = slots;
  }, [slots]);

  const cancelPendingLoad = useCallback(() => {
    loadSeqRef.current += 1;
    loadAbortRef.current?.abort();
    loadAbortRef.current = null;
  }, []);

  useEffect(() => {
    return () => {
      cancelPendingLoad();
    };
  }, [cancelPendingLoad]);

  // Stop speech and mic when Agent mode is hidden or the active slot changes.
  useEffect(() => {
    if (!isVisible) {
      stopSpeech();
      stopMic();
    }
  }, [isVisible, stopSpeech, stopMic]);

  useEffect(() => {
    stopSpeech();
    stopMic();
  }, [activeSlotKey, stopSpeech, stopMic]);

  const handleSlotStatusChange = useCallback(
    (slotKey: number, state: { inFlight: boolean; hasCooldown: boolean }) => {
      setSlots((prev) => {
        let changed = false;
        const next = prev.map((slot) => {
          if (slot.key !== slotKey) return slot;
          if (slot.inFlight === state.inFlight && slot.hasCooldown === state.hasCooldown) {
            return slot;
          }
          changed = true;
          return {
            ...slot,
            inFlight: state.inFlight,
            hasCooldown: state.hasCooldown,
          };
        });
        if (!changed) return prev;
        return evictIdleSlots(next, activeSlotKeyRef.current, MAX_CACHED_CHAT_SLOTS);
      });
    },
    [],
  );

  const handleNewChat = useCallback(() => {
    stopSpeech();
    stopMic();
    cancelPendingLoad();
    setLoadingConversation(false);
    setLoadError(null);
    setSelectedConversationId(undefined);

    const currentActive = slotsRef.current.find((s) => s.key === activeSlotKeyRef.current);
    if (currentActive && !currentActive.conversationId && !currentActive.inFlight) {
      return;
    }

    slotSeqRef.current += 1;
    slotClockRef.current += 1;
    const newKey = slotSeqRef.current;
    const usedAt = slotClockRef.current;

    activeSlotKeyRef.current = newKey;
    setActiveSlotKey(newKey);
    setSlots((prev) => {
      const next: ChatSlotState[] = [
        ...prev,
        {
          key: newKey,
          conversationId: undefined,
          initialMessages: [],
          lastUsedAt: usedAt,
          inFlight: false,
          hasCooldown: false,
        },
      ];
      return evictIdleSlots(next, newKey, MAX_CACHED_CHAT_SLOTS);
    });
  }, [cancelPendingLoad, stopSpeech, stopMic]);

  const handleSelectConversation = useCallback(
    async (id: string) => {
      stopSpeech();
      stopMic();
      cancelPendingLoad();
      setLoadError(null);
      setSelectedConversationId(id);

      // Returning to a live slot shows its in-memory state immediately with NO DB refetch.
      const existing = slotsRef.current.find((slot) => slot.conversationId === id);
      if (existing) {
        setLoadingConversation(false);
        slotClockRef.current += 1;
        const usedAt = slotClockRef.current;
        activeSlotKeyRef.current = existing.key;
        setActiveSlotKey(existing.key);
        setSlots((prev) => {
          const updated = prev.map((slot) =>
            slot.key === existing.key ? { ...slot, lastUsedAt: usedAt } : slot,
          );
          return evictIdleSlots(updated, existing.key, MAX_CACHED_CHAT_SLOTS);
        });
        return;
      }

      const seq = loadSeqRef.current;
      const controller = new AbortController();
      loadAbortRef.current = controller;
      setLoadingConversation(true);

      try {
        const conversation = await fetchConversation(id, controller.signal);
        if (seq !== loadSeqRef.current) return;

        slotSeqRef.current += 1;
        slotClockRef.current += 1;
        const newKey = slotSeqRef.current;
        const usedAt = slotClockRef.current;

        activeSlotKeyRef.current = newKey;
        setActiveSlotKey(newKey);
        setSlots((prev) => {
          const alreadyAdded = prev.find((slot) => slot.conversationId === conversation.id);
          if (alreadyAdded) {
            return evictIdleSlots(
              prev.map((slot) =>
                slot.key === alreadyAdded.key ? { ...slot, lastUsedAt: usedAt } : slot,
              ),
              activeSlotKeyRef.current,
              MAX_CACHED_CHAT_SLOTS,
            );
          }
          const pruned = prev.filter(
            (slot) =>
              slot.key === newKey ||
              Boolean(slot.conversationId) ||
              slot.inFlight ||
              slot.hasCooldown,
          );
          const next: ChatSlotState[] = [
            ...pruned,
            {
              key: newKey,
              conversationId: conversation.id,
              initialMessages: toUIMessages(conversation.messages),
              lastUsedAt: usedAt,
              inFlight: false,
              hasCooldown: false,
            },
          ];
          return evictIdleSlots(next, newKey, MAX_CACHED_CHAT_SLOTS);
        });
      } catch (err) {
        if (controller.signal.aborted || seq !== loadSeqRef.current) return;
        setLoadError({
          id,
          message: getFriendlyErrorMessage(
            err,
            "Conversation couldn't load. Check your connection and try again.",
          ),
        });
      } finally {
        if (seq === loadSeqRef.current) {
          setLoadingConversation(false);
          loadAbortRef.current = null;
        }
      }
    },
    [cancelPendingLoad, stopSpeech, stopMic],
  );

  const handleConversationCreated = useCallback(
    (slotKey: number, id: string) => {
      // Bind conversationId on this specific slot WITHOUT changing its key so the stream continues.
      setSlots((prev) =>
        prev.map((slot) =>
          slot.key === slotKey ? { ...slot, conversationId: id } : slot,
        ),
      );
      if (slotKey === activeSlotKeyRef.current) {
        setSelectedConversationId(id);
      }
      void mutateConversations();
    },
    [mutateConversations],
  );

  const handleRenameConversation = useCallback(
    async (id: string, title: string) => {
      await renameConversation(id, title);
      await mutateConversations();
    },
    [mutateConversations],
  );

  const handleDeleteConfirm = useCallback(
    async (conversation: ConversationDto) => {
      await deleteConversation(conversation.id);
      await mutateConversations();
      if (conversation.id === selectedConversationId) {
        stopSpeech();
        stopMic();
      }

      // Remove any live slot for this conversation (unmounts & aborts any in-flight stream).
      const remaining = slotsRef.current.filter(
        (slot) => slot.conversationId !== conversation.id,
      );
      if (remaining.length === 0) {
        slotSeqRef.current += 1;
        slotClockRef.current += 1;
        const freshKey = slotSeqRef.current;
        activeSlotKeyRef.current = freshKey;
        setActiveSlotKey(freshKey);
        setSelectedConversationId(undefined);
        setSlots([
          {
            key: freshKey,
            conversationId: undefined,
            initialMessages: [],
            lastUsedAt: slotClockRef.current,
            inFlight: false,
            hasCooldown: false,
          },
        ]);
        return;
      }

      setSlots(remaining);
      if (conversation.id === selectedConversationId) {
        handleNewChat();
      }
    },
    [mutateConversations, selectedConversationId, handleNewChat, stopSpeech, stopMic],
  );

  const handleDailyCapReached = useCallback((state: DailyCapState) => {
    setDailyCap(state);
  }, []);

  const inFlightConversationIds = new Set(
    slots
      .filter((slot) => slot.inFlight && slot.conversationId)
      .map((slot) => slot.conversationId!),
  );

  const showOverlayState = loadingConversation || Boolean(loadError);

  return (
    <div className="flex min-h-0 flex-1 overflow-hidden">
      <ConversationSidebar
        conversations={conversations}
        isLoading={isListLoading}
        error={listError}
        selectedConversationId={selectedConversationId}
        inFlightConversationIds={inFlightConversationIds}
        timeZone={timeZone}
        isDrawerOpen={isDrawerOpen}
        triggerRef={drawerTriggerRef}
        onCloseDrawer={() => setIsDrawerOpen(false)}
        onRetryList={() => void mutateConversations()}
        onNewChat={handleNewChat}
        onSelectConversation={(id) => void handleSelectConversation(id)}
        onRenameConversation={handleRenameConversation}
        onRequestDeleteConversation={setDeletingConversation}
      />

      <main
        aria-hidden={isDrawerOpen || undefined}
        inert={isDrawerOpen || undefined}
        className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden"
      >
        <h1 className="sr-only">Agent Chat</h1>

        {/* Mobile sidebar trigger (desktop reclaims this row; Voice settings live in composer) */}
        <div className="flex items-center justify-between border-b border-line bg-surface px-4 py-1.5 md:hidden">
          <button
            ref={drawerTriggerRef}
            type="button"
            aria-label="Open conversations"
            aria-expanded={isDrawerOpen}
            onClick={() => setIsDrawerOpen(true)}
            className="inline-flex h-10 items-center gap-2 rounded-sm px-2.5 text-sm font-medium text-ink transition-colors hover:bg-subtle"
          >
            <PanelLeft className="h-[18px] w-[18px] text-muted" strokeWidth={1.8} aria-hidden="true" />
            <span>Conversations</span>
          </button>
        </div>

        {loadingConversation ? (
          <div
            className="mx-auto flex min-h-0 w-full max-w-[760px] flex-1 flex-col gap-4 px-4 py-6 sm:px-6"
            aria-label="Loading conversation"
          >
            <div className="ml-auto h-10 w-2/5 rounded-[14px] bg-subtle" aria-hidden="true" />
            <div className="h-16 w-4/5 rounded-[14px] bg-subtle" aria-hidden="true" />
            <div className="h-12 w-3/5 rounded-[14px] bg-subtle" aria-hidden="true" />
          </div>
        ) : loadError ? (
          <div className="mx-auto flex min-h-0 w-full max-w-[760px] flex-1 flex-col items-start justify-center px-4 py-6 sm:px-6">
            <div
              role="alert"
              className="w-full rounded-md border border-danger/40 bg-danger-bg p-4 text-sm text-ink"
            >
              <div className="flex items-start gap-2.5">
                <AlertCircle
                  className="mt-0.5 h-4 w-4 shrink-0 text-danger"
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
                <p>{loadError.message}</p>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => void handleSelectConversation(loadError.id)}
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  Retry
                </Button>
                <Button type="button" variant="ghost" size="sm" onClick={handleNewChat}>
                  Start new chat
                </Button>
              </div>
            </div>
          </div>
        ) : null}

        {slots.map((slot) => (
          <ConversationChat
            key={slot.key}
            slotKey={slot.key}
            conversationId={slot.conversationId}
            initialMessages={slot.initialMessages}
            timeZone={timeZone}
            isVisible={isVisible && !showOverlayState}
            isActive={!showOverlayState && slot.key === activeSlotKey}
            dailyCap={dailyCap}
            onDailyCapReached={handleDailyCapReached}
            onConversationCreated={handleConversationCreated}
            onSlotStatusChange={handleSlotStatusChange}
            onTasksMutated={onTasksMutated}
            speechSupported={speechSupported}
            hasSpeechVoice={speechVoices.length > 0}
            autoRead={voiceSettings.autoRead}
            speakingMessageId={speakingMessageId}
            onSpeak={speakMessage}
            onStopSpeech={stopSpeech}
            micSupported={micSupported}
            micListening={micListening}
            micInterimTranscript={micInterimTranscript}
            micError={micError}
            onMicClick={handleMicClick}
            onStopMic={stopMic}
            onClearMicError={clearMicError}
            onRegisterMicTarget={registerMicTarget}
            voiceSettingsSlot={
              slot.key === activeSlotKey && !showOverlayState ? (
                <VoiceSettingsPopover
                  supported={speechSupported}
                  voicesReady={speechVoicesReady}
                  micSupported={micSupported}
                  voices={speechVoices}
                  settings={voiceSettings}
                  isPreviewing={speakingMessageId === VOICE_PREVIEW_MESSAGE_ID}
                  onUpdateSettings={updateVoiceSettings}
                  onPreviewVoice={previewVoice}
                  onStopSpeech={stopSpeech}
                />
              ) : null
            }
          />
        ))}
      </main>

      <DeleteConversationDialog
        conversation={deletingConversation}
        onClose={() => setDeletingConversation(null)}
        onConfirm={handleDeleteConfirm}
      />

      <MicPrivacyDialog
        open={micNoticeOpen}
        onClose={() => setMicNoticeOpen(false)}
        onAccept={handleAcceptMicNotice}
      />
    </div>
  );
}
