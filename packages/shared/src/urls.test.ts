import { describe, expect, it } from "vitest";
import { extractUrlsFromText, splitLinesIntoDraftItems } from "./urls";
import { formatClockSeconds, formatDurationMinutes } from "./time";

describe("extractUrlsFromText", () => {
  it("extracts a glued URL without losing query parameters or surrounding text", () => {
    const raw = "Readhttps://example.test/path?a=1&b=2 now";
    const result = extractUrlsFromText(raw);

    expect(result.originalText).toBe(raw);
    expect(result.cleanedText).toBe("Read now");
    expect(result.candidates).toHaveLength(1);
    expect(result.candidates[0]?.url).toBe("https://example.test/path?a=1&b=2");
    expect(result.candidates[0]?.ambiguousBoundary).toBe(true);
    expect(result.candidates[0]?.audience).toBe("private");
  });

  it("extracts multiple URLs, trims trailing sentence punctuation, and preserves newlines", () => {
    const raw = [
      "Morning dictation notes",
      "",
      "Check https://example.test/one?ref=a.",
      "Also review https://example.test/wiki/Item_(v2), then send notes.",
    ].join("\n");

    const result = extractUrlsFromText(raw);
    expect(result.originalText).toBe(raw);
    expect(result.candidates.map((c) => c.url)).toEqual([
      "https://example.test/one?ref=a",
      "https://example.test/wiki/Item_(v2)",
    ]);
    expect(result.candidates.every((c) => !c.ambiguousBoundary)).toBe(true);
    expect(result.cleanedText).toContain("Morning dictation notes\n\nCheck.");
    expect(result.cleanedText).toContain("Also review, then send notes.");
  });

  it("returns original text unchanged when no URL is present", () => {
    const raw = "Call plumber\nCheck invoice number 42";
    const result = extractUrlsFromText(raw);
    expect(result.candidates).toHaveLength(0);
    expect(result.cleanedText).toBe(raw);
    expect(result.originalText).toBe(raw);
  });

  it("splits multiline text only when explicitly requested", () => {
    const items = splitLinesIntoDraftItems("1. Draft brief\n\n- Check backups\n2) Send notes");
    expect(items).toEqual(["Draft brief", "Check backups", "Send notes"]);
  });
});

describe("time formatters", () => {
  it("formats durations cleanly", () => {
    expect(formatDurationMinutes(0)).toBe("0m");
    expect(formatDurationMinutes(25)).toBe("25m");
    expect(formatDurationMinutes(60)).toBe("1h");
    expect(formatDurationMinutes(95)).toBe("1h 35m");
  });

  it("formats clock seconds in MM:SS and HH:MM:SS", () => {
    expect(formatClockSeconds(0)).toBe("00:00");
    expect(formatClockSeconds(1500)).toBe("25:00");
    expect(formatClockSeconds(3665)).toBe("01:01:05");
  });
});
