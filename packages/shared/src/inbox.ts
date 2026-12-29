/** Personal Inbox only. A project write requires a separate access grant. */
export interface InboxScope {
  ownerId: string;
  generation: string;
}

export interface InboxTask {
  id: string;
  text: string;
  completed: boolean;
  privateUrls?: string[];
}

export type InboxOperation = { id: string; taskId: string } & (
  | { kind: "create"; text: string; privateUrls?: string[] }
  | { kind: "complete" }
);

export interface InboxPage {
  tasks: InboxTask[];
  cursor: string | null;
  more: boolean;
}

export function validPrivateUrls(urls: unknown, text: string): urls is string[] {
  if (!Array.isArray(urls) || !urls.length || urls.length > 100) return false;
  let length = text.length;
  return urls.every(url => {
    if (!validInboxText(url) || /\s/.test(url) || !/^https?:\/\//i.test(url)) return false;
    length += url.length;
    return length <= 65_536 && URL.canParse(url);
  });
}

export function validInboxText(value: unknown): value is string {
  // Reject strings that would be truncated or changed by SQLite UTF-8 conversion.
  return typeof value === "string" && value.length <= 65_536 && value.trim().length > 0 &&
    !value.includes("\0") && !/[\ud800-\udfff]/u.test(value);
}
