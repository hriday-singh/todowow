import type { ExtractedLinkCandidate, UrlExtractionResult } from "./types";

const URL_PATTERN = /https?:\/\/[^\s<>"'`]+/gi;
const TRAILING_PUNCTUATION = /[.,;:!?]+$/;

function trimTrailingPunctuation(raw: string): string {
  let result = raw.replace(TRAILING_PUNCTUATION, "");
  while (result.endsWith(")")) {
    const opens = (result.match(/\(/g) ?? []).length;
    const closes = (result.match(/\)/g) ?? []).length;
    if (closes > opens) {
      result = result.slice(0, -1).replace(TRAILING_PUNCTUATION, "");
    } else {
      break;
    }
  }
  return result;
}

function isValidHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export function extractUrlsFromText(input: string): UrlExtractionResult {
  const candidates: ExtractedLinkCandidate[] = [];
  const replacements: Array<{ start: number; end: number; hadGluedBefore: boolean; hadGluedAfter: boolean }> = [];

  URL_PATTERN.lastIndex = 0;
  let match: RegExpExecArray | null = URL_PATTERN.exec(input);
  let index = 0;

  while (match !== null) {
    const startIndex = match.index;
    const rawToken = match[0];
    const cleanUrl = trimTrailingPunctuation(rawToken);
    if (isValidHttpUrl(cleanUrl)) {
      const endIndex = startIndex + cleanUrl.length;
      const charBefore = startIndex > 0 ? input[startIndex - 1] : "";
      const charAfter = endIndex < input.length ? input[endIndex] : "";
      const gluedBefore = Boolean(charBefore && !/\s|[([{"'<]/.test(charBefore));
      const gluedAfter = Boolean(charAfter && !/\s|[.,;:!?\])}"'>]/.test(charAfter));

      index += 1;
      candidates.push({
        id: `link-${index}-${startIndex}`,
        url: cleanUrl,
        rawMatch: cleanUrl,
        startIndex,
        endIndex,
        ambiguousBoundary: gluedBefore || gluedAfter,
        audience: "private",
      });
      replacements.push({
        start: startIndex,
        end: endIndex,
        hadGluedBefore: gluedBefore,
        hadGluedAfter: gluedAfter,
      });
    }
    match = URL_PATTERN.exec(input);
  }

  if (candidates.length === 0) {
    return {
      cleanedText: input,
      originalText: input,
      candidates: [],
    };
  }

  // Rebuild cleanedText preserving newlines and surrounding words.
  let cleanedText = "";
  let cursor = 0;
  for (const rep of replacements) {
    const before = input.slice(cursor, rep.start);
    cleanedText += before;
    const afterChar = rep.end < input.length ? input[rep.end] : "";
    const beforeChar = cleanedText.length > 0 ? cleanedText[cleanedText.length - 1] : "";
    const needsSpace =
      beforeChar !== "" &&
      afterChar !== "" &&
      !/\s/.test(beforeChar) &&
      !/\s|[.,;:!?\])}"']/.test(afterChar);
    if (needsSpace) {
      cleanedText += " ";
    }
    cursor = rep.end;
  }
  cleanedText += input.slice(cursor);

  // Collapse double horizontal spaces and remove stray space left before punctuation while keeping newlines intact.
  cleanedText = cleanedText
    .split("\n")
    .map((line) =>
      line
        .replace(/[ \t]{2,}/g, " ")
        .replace(/[ \t]+([.,;:!?])/g, "$1")
        .replace(/^[ \t]+|[ \t]+$/g, ""),
    )
    .join("\n");

  return {
    cleanedText,
    originalText: input,
    candidates,
  };
}

export function splitLinesIntoDraftItems(input: string): string[] {
  return input
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*(?:[-*]|\d+[.)])\s+/, "").trim())
    .filter((line) => line.length > 0);
}
