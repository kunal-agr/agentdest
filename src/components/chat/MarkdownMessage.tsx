"use client";

import ReactMarkdown, { type Components } from "react-markdown";

export interface MarkdownMessageProps {
  content: string;
}

function sanitizeHttpUrl(url: string): string {
  const trimmed = url.trim();
  if (!trimmed) return "";
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.toString();
    }
    return "";
  } catch {
    return "";
  }
}

const MARKDOWN_COMPONENTS: Components = {
  a: ({ href, children }) => {
    const safeHref = typeof href === "string" ? sanitizeHttpUrl(href) : "";
    if (!safeHref) {
      return <span>{children}</span>;
    }
    return (
      <a
        href={safeHref}
        target="_blank"
        rel="noopener noreferrer"
        className="text-info underline decoration-info/50 underline-offset-2 transition-colors hover:decoration-info"
      >
        {children}
      </a>
    );
  },
  p: ({ children }) => <p className="mb-2 last:mb-0">{children}</p>,
  h1: ({ children }) => (
    <h3 className="mt-3 mb-1.5 font-display text-base font-semibold text-ink first:mt-0">
      {children}
    </h3>
  ),
  h2: ({ children }) => (
    <h3 className="mt-3 mb-1.5 font-display text-base font-semibold text-ink first:mt-0">
      {children}
    </h3>
  ),
  h3: ({ children }) => (
    <h4 className="mt-2.5 mb-1 font-display text-[15px] font-semibold text-ink first:mt-0">
      {children}
    </h4>
  ),
  ul: ({ children }) => <ul className="mb-2 ml-5 list-disc space-y-1 last:mb-0">{children}</ul>,
  ol: ({ children }) => (
    <ol className="mb-2 ml-5 list-decimal space-y-1 last:mb-0">{children}</ol>
  ),
  li: ({ children }) => <li className="leading-[22px]">{children}</li>,
  blockquote: ({ children }) => (
    <blockquote className="mb-2 border-l-2 border-line-strong pl-3 text-muted last:mb-0">
      {children}
    </blockquote>
  ),
  code: ({ children, className }) => {
    const isBlock = typeof className === "string" && className.includes("language-");
    if (isBlock) {
      return <code className="font-mono text-xs text-ink">{children}</code>;
    }
    return (
      <code className="rounded-xs border border-line bg-subtle px-1 py-0.5 font-mono text-xs text-ink">
        {children}
      </code>
    );
  },
  pre: ({ children }) => (
    <pre className="mb-2 overflow-x-auto rounded-sm border border-line bg-subtle p-3 font-mono text-xs leading-relaxed text-ink last:mb-0">
      {children}
    </pre>
  ),
  strong: ({ children }) => <strong className="font-semibold text-ink">{children}</strong>,
  em: ({ children }) => <em className="italic">{children}</em>,
};

/**
 * Renders assistant markdown safely via react-markdown (no raw HTML, no plugins,
 * no img elements, http/https links only, no dangerouslySetInnerHTML).
 */
export function MarkdownMessage({ content }: MarkdownMessageProps) {
  return (
    <div className="text-sm leading-[22px] break-words text-ink">
      <ReactMarkdown
        disallowedElements={["img"]}
        urlTransform={sanitizeHttpUrl}
        components={MARKDOWN_COMPONENTS}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
