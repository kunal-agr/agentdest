import { describe, expect, it } from "vitest";
import {
  chunkSpeechText,
  getVoicePreviewText,
  markdownToSpeechText,
  splitSpeechSentences,
} from "@/lib/speech-text";

describe("markdownToSpeechText (FR-VOICE-003)", () => {
  it("strips fenced code blocks and replaces them with a short spoken notice", () => {
    const input = [
      "Here is the result:",
      "```json",
      '{"ok": true, "secret": "never read"}',
      "```",
      "Done.",
    ].join("\n");

    const output = markdownToSpeechText(input);
    expect(output).toContain("Here is the result:");
    expect(output).toContain("code block omitted.");
    expect(output).toContain("Done.");
    expect(output).not.toContain("never read");
    expect(output).not.toContain("```");
  });

  it("strips inline code, links, bare URLs, headings, bullets, emphasis, and blockquotes", () => {
    const input = [
      "## Tasks for tomorrow",
      "- **Buy milk** at `5pm`",
      "1. Check [the docs](https://example.com/a(b)) or https://example.org/raw",
      "> *Note*: Hinglish bhi chalega!",
    ].join("\n");

    const output = markdownToSpeechText(input);
    expect(output).toContain("Tasks for tomorrow");
    expect(output).toContain("Buy milk at 5pm");
    expect(output).toContain("Check the docs");
    expect(output).toContain("Note: Hinglish bhi chalega!");
    expect(output).not.toContain("##");
    expect(output).not.toContain("**");
    expect(output).not.toContain("`");
    expect(output).not.toContain("https://");
    expect(output).not.toContain(">");
  });

  it("returns empty string for blank or symbol-only markdown", () => {
    expect(markdownToSpeechText("")).toBe("");
    expect(markdownToSpeechText("   \n---\n   ")).toBe("");
  });
});

describe("chunkSpeechText (FR-VOICE-003)", () => {
  it("returns empty array for empty or whitespace input", () => {
    expect(chunkSpeechText("")).toEqual([]);
    expect(chunkSpeechText("   \n  ")).toEqual([]);
  });

  it("keeps short text in a single chunk", () => {
    expect(chunkSpeechText("Added task buy milk for tomorrow.", 180)).toEqual([
      "Added task buy milk for tomorrow.",
    ]);
  });

  it("splits long text along sentence boundaries within maxChars", () => {
    const text =
      "First sentence is complete here. Second sentence adds a few more details for the user. Third sentence wraps everything up nicely. Fourth sentence ensures another chunk.";
    const chunks = chunkSpeechText(text, 80);

    expect(chunks.length).toBeGreaterThanOrEqual(3);
    for (const chunk of chunks) {
      expect(chunk.length).toBeLessThanOrEqual(80);
    }
    expect(chunks.join(" ")).toBe(text);
  });

  it("falls back to word splitting for a single long sentence", () => {
    const text =
      "One very long sentence without any punctuation breaks that keeps going and going until it definitely exceeds the chunk limit set by the caller";
    const chunks = chunkSpeechText(text, 40);

    expect(chunks.length).toBeGreaterThan(2);
    for (const chunk of chunks) {
      expect(chunk.length).toBeLessThanOrEqual(40);
    }
    expect(chunks.join(" ")).toBe(text);
  });

  it("hard-splits an unbroken token longer than maxChars", () => {
    const unbroken = "a".repeat(65);
    const chunks = chunkSpeechText(unbroken, 25);
    expect(chunks).toEqual(["a".repeat(25), "a".repeat(25), "a".repeat(15)]);
  });
});

describe("splitSpeechSentences and getVoicePreviewText", () => {
  it("splits short text into individual sentences for natural pauses", () => {
    expect(splitSpeechSentences("First sentence. Second sentence! Third one?")).toEqual([
      "First sentence.",
      "Second sentence!",
      "Third one?",
    ]);
  });

  it("splits Devanagari sentences on danda", () => {
    expect(splitSpeechSentences("नमस्ते! मैं एजेंटडेस्क हूँ। आज के काम तैयार हैं।")).toEqual([
      "नमस्ते!",
      "मैं एजेंटडेस्क हूँ।",
      "आज के काम तैयार हैं।",
    ]);
  });

  it("returns locale-appropriate preview copy", () => {
    expect(getVoicePreviewText("en-IN")).toContain("AgentDesk");
    expect(getVoicePreviewText("hi-IN")).toContain("एजेंटडेस्क");
  });
});
