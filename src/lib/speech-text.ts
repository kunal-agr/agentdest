const CODE_BLOCK_REPLACEMENT = " code block omitted. ";

/**
 * Converts assistant markdown into clean, plain English/Hinglish text suitable
 * for browser text-to-speech. Strips code blocks, links/URLs, headings, list
 * markers, emphasis, blockquotes, and table borders without logging text.
 */
export function markdownToSpeechText(markdown: string): string {
  if (!markdown) return "";

  let text = markdown;

  // Replace fenced code blocks (```...``` and ~~~...~~~) so raw code/JSON is never read aloud.
  text = text.replace(/```[\s\S]*?```/g, CODE_BLOCK_REPLACEMENT);
  text = text.replace(/~~~[\s\S]*?~~~/g, CODE_BLOCK_REPLACEMENT);
  // Handle an unclosed trailing code fence safely.
  text = text.replace(/```[\s\S]*$/g, CODE_BLOCK_REPLACEMENT);
  text = text.replace(/~~~[\s\S]*$/g, CODE_BLOCK_REPLACEMENT);

  // Images: drop completely (ChatPanel does not render images anyway).
  text = text.replace(/!\[[^\]]*\]\([^)]*\)/g, " ");

  // Markdown links: keep readable label, drop URL.
  text = text.replace(/\[([^\]]+)\]\((?:[^()]+|\([^()]*\))*\)/g, "$1");

  // Bare URLs: omit noisy URL strings.
  text = text.replace(/\bhttps?:\/\/\S+/gi, " ");

  // Inline code: keep content, drop backticks.
  text = text.replace(/`([^`]*)`/g, "$1");

  // Remove HTML tags if any appear in raw text.
  text = text.replace(/<[^>]+>/g, " ");

  // Line-level markdown prefixes: headings, blockquotes, horizontal rules, table separators, lists.
  const lines = text.split(/\r?\n/);
  const cleanedLines = lines
    .map((rawLine) => {
      const trimmed = rawLine.trim();
      if (!trimmed) return "";
      if (/^([-*_])\1{2,}$/.test(trimmed)) return "";
      if (/^\|?[\s:|-]+\|?$/.test(trimmed) && trimmed.includes("-")) return "";

      let line = trimmed;
      line = line.replace(/^#{1,6}\s+/, "");
      line = line.replace(/^>+\s?/, "");
      line = line.replace(/^[-*+]\s+\[[ xX]\]\s+/, "");
      line = line.replace(/^[-*+]\s+/, "");
      line = line.replace(/^\d+[.)]\s+/, "");
      if (line.includes("|")) {
        line = line
          .replace(/^\|/, "")
          .replace(/\|$/, "")
          .replace(/\s*\|\s*/g, ", ");
      }
      return line.trim();
    })
    .filter((line) => line.length > 0);

  text = cleanedLines.join(". ");

  // Emphasis and strikethrough markers (keep inner text).
  text = text.replace(/\*\*\*([^*]+)\*\*\*/g, "$1");
  text = text.replace(/\*\*([^*]+)\*\*/g, "$1");
  text = text.replace(/\*([^*]+)\*/g, "$1");
  text = text.replace(/___([^_]+)___/g, "$1");
  text = text.replace(/__([^_]+)__/g, "$1");
  text = text.replace(/(?<!\w)_([^_]+)_(?!\w)/g, "$1");
  text = text.replace(/~~([^~]+)~~/g, "$1");

  // Clean up duplicate punctuation and whitespace.
  text = text.replace(/\s*([.!?,;:])\s*/g, "$1 ");
  text = text.replace(/\.{2,}/g, ".");
  text = text.replace(/\.\s*\./g, ".");
  text = text.replace(/\s+([,.;!?])/g, "$1");
  text = text.replace(/\s+/g, " ").trim();

  return text;
}

export const DEFAULT_SPEECH_CHUNK_SIZE = 180;

/**
 * Returns a short, natural preview sample sentence matching the voice locale
 * so users can listen and compare available `en-IN` / `hi-IN` voices.
 */
export function getVoicePreviewText(lang: string | null | undefined): string {
  const norm = (lang ?? "").toLowerCase().replace(/_/g, "-");
  if (norm === "hi-in") {
    return "नमस्ते! मैं एजेंटडेस्क हूँ। आज के आपके काम तैयार हैं।";
  }
  return "Hello! I am AgentDesk. You have three tasks due today, and your top priority is ready.";
}

/**
 * Splits cleaned speech text into individual sentence-level segments so playback
 * can insert short natural pauses between sentences. Overly long sentences are
 * still split along clause/word boundaries within `maxChars`.
 */
export function splitSpeechSentences(
  text: string,
  maxChars: number = DEFAULT_SPEECH_CHUNK_SIZE,
): string[] {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (!normalized) return [];

  const limit = Math.max(20, Math.floor(maxChars));
  const sentences = splitKeepingDelimiters(normalized, /(?<=[.!?।])\s+/);
  const out: string[] = [];

  for (const sentence of sentences) {
    const part = sentence.trim();
    if (!part) continue;
    if (part.length <= limit) {
      out.push(part);
    } else {
      out.push(...splitLongSegment(part, limit));
    }
  }

  return out;
}

/**
 * Splits cleaned speech text into chunks of at most `maxChars` characters so
 * browser TTS engines (especially Chrome/Android) do not truncate long replies.
 */
export function chunkSpeechText(
  text: string,
  maxChars: number = DEFAULT_SPEECH_CHUNK_SIZE,
): string[] {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (!normalized) return [];

  const limit = Math.max(20, Math.floor(maxChars));
  if (normalized.length <= limit) return [normalized];

  const chunks: string[] = [];
  const sentences = splitKeepingDelimiters(normalized, /(?<=[.!?])\s+/);

  let current = "";
  for (const sentence of sentences) {
    const part = sentence.trim();
    if (!part) continue;

    if (!current) {
      if (part.length <= limit) {
        current = part;
      } else {
        chunks.push(...splitLongSegment(part, limit));
      }
      continue;
    }

    if (current.length + 1 + part.length <= limit) {
      current = `${current} ${part}`;
    } else {
      chunks.push(current);
      if (part.length <= limit) {
        current = part;
      } else {
        current = "";
        chunks.push(...splitLongSegment(part, limit));
      }
    }
  }

  if (current) {
    chunks.push(current);
  }

  return chunks;
}

function splitKeepingDelimiters(text: string, separator: RegExp): string[] {
  return text.split(separator).filter((segment) => segment.trim().length > 0);
}

function splitLongSegment(segment: string, limit: number): string[] {
  const clauses = splitKeepingDelimiters(segment, /(?<=[,;:])\s+/);
  const out: string[] = [];
  let current = "";

  for (const clause of clauses) {
    const trimmed = clause.trim();
    if (!trimmed) continue;

    if (!current) {
      if (trimmed.length <= limit) {
        current = trimmed;
      } else {
        out.push(...splitByWords(trimmed, limit));
      }
      continue;
    }

    if (current.length + 1 + trimmed.length <= limit) {
      current = `${current} ${trimmed}`;
    } else {
      out.push(current);
      if (trimmed.length <= limit) {
        current = trimmed;
      } else {
        current = "";
        out.push(...splitByWords(trimmed, limit));
      }
    }
  }

  if (current) {
    out.push(current);
  }

  return out;
}

function splitByWords(text: string, limit: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const out: string[] = [];
  let current = "";

  for (const word of words) {
    if (!current) {
      if (word.length <= limit) {
        current = word;
      } else {
        // Hard-split a single unbroken token longer than limit.
        for (let i = 0; i < word.length; i += limit) {
          out.push(word.slice(i, i + limit));
        }
      }
      continue;
    }

    if (current.length + 1 + word.length <= limit) {
      current = `${current} ${word}`;
    } else {
      out.push(current);
      if (word.length <= limit) {
        current = word;
      } else {
        current = "";
        for (let i = 0; i < word.length; i += limit) {
          out.push(word.slice(i, i + limit));
        }
      }
    }
  }

  if (current) {
    out.push(current);
  }

  return out;
}
