export type Priority = 1 | 2 | 3 | 4;

export type LayoutView = "list" | "board" | "calendar" | "table";

export type GroupByOption = "section" | "label" | "priority";

export type ShowcaseDataState =
  | "loaded"
  | "loading"
  | "empty"
  | "error"
  | "overflow";

export type LinkAudience = "private" | "shared";

export interface ExtractedLinkCandidate {
  id: string;
  url: string;
  rawMatch: string;
  startIndex: number;
  endIndex: number;
  ambiguousBoundary: boolean;
  audience: LinkAudience;
}

export interface UrlExtractionResult {
  cleanedText: string;
  originalText: string;
  candidates: ExtractedLinkCandidate[];
}

export interface ShowcaseTask {
  readOnly?: boolean;
  id: string;
  title: string;
  projectId: string;
  projectName: string;
  section: string;
  priority: Priority;
  completed: boolean;
  dueLabel?: string;
  dueTime?: string;
  overdue?: boolean;
  deadlineLabel?: string;
  durationMinutes?: number;
  labels: string[];
  shared?: boolean;
  assigneeName?: string;
  hasPrivateLink?: boolean;
  subtasks: ShowcaseTask[];
}

export interface ProjectTreeNode {
  id: string;
  name: string;
  kind: "personal" | "folder" | "project";
  visibility?: "personal" | "restricted" | "team";
  taskCount: number;
  children?: ProjectTreeNode[];
}

export type FocusMode = "countdown" | "stopwatch";

export interface FocusSessionRecord {
  id: string;
  taskId: string;
  taskTitle: string;
  mode: FocusMode;
  durationSeconds: number;
  plannedSeconds?: number;
  completedAtIso: string;
  completedLabel: string;
  audience: "private";
}
