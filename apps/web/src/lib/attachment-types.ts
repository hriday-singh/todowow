import type { ProjectScope } from "@todowow/shared";

export const DEFAULT_ATTACHMENT_LIMIT = 25_000_000;

export interface AttachmentTarget {
  scope: ProjectScope;
  taskId: string | null;
}

export interface Attachment {
  id: string;
  name: string;
  size: number;
  type: string;
  canRemove: boolean;
}

export interface AttachmentItem extends Attachment {
  status: "saved" | "pending" | "failed";
  error?: string;
}

export interface AttachmentControls {
  items: AttachmentItem[];
  loading: boolean;
  limit: number;
  error: string | null;
  add: (file: File) => Promise<void>;
  retry: (id: string) => Promise<void>;
  remove: (id: string) => Promise<void>;
  read: (id: string, preview: boolean) => Promise<Blob>;
  loadMore?: () => Promise<void>;
}
