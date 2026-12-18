const READ_KEY = "savvyscroll:dm:read";

/** Fired on `window` whenever a conversation is marked as read. */
export const DM_READ_EVENT = "savvyscroll:dm-read";

export interface MessageRow {
  id?: string;
  sender_id: string;
  receiver_id?: string;
  content?: string;
  created_at: string | null;
}

export type ReadMarkers = Record<string, number>;

/** Stable key for a one-to-one conversation, independent of message direction. */
export function conversationKey(a: string, b: string): string {
  return [a, b].sort().join(":");
}

export function getReadMarkers(): ReadMarkers {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(READ_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return {};
    return parsed as ReadMarkers;
  } catch {
    return {};
  }
}

/**
 * Persist the timestamp up to which the current user has read a peer's
 * messages. Markers only move forward so opening an older cached view can
 * never resurrect already-read messages.
 */
export function setReadMarker(peerId: string, timestamp: number): void {
  if (typeof window === "undefined") return;
  if (!Number.isFinite(timestamp)) return;
  try {
    const markers = getReadMarkers();
    const previous = markers[peerId];
    if (previous !== undefined && previous >= timestamp) return;
    markers[peerId] = timestamp;
    window.localStorage.setItem(READ_KEY, JSON.stringify(markers));
    window.dispatchEvent(new CustomEvent(DM_READ_EVENT));
  } catch {
    // Ignore storage failures.
  }
}

export function isUnread(message: MessageRow, markers: ReadMarkers, peerId: string): boolean {
  if (!message.created_at) return false;
  const readAt = markers[peerId];
  if (readAt === undefined) return true;
  return new Date(message.created_at).getTime() > readAt;
}

/** Count unread messages per sender for messages addressed to the current user. */
export function countUnreadBySender(
  messages: MessageRow[],
  markers: ReadMarkers,
): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const message of messages) {
    if (!isUnread(message, markers, message.sender_id)) continue;
    counts[message.sender_id] = (counts[message.sender_id] ?? 0) + 1;
  }
  return counts;
}

export function totalUnread(counts: Record<string, number>): number {
  return Object.values(counts).reduce((sum, count) => sum + count, 0);
}

/** Add or replace a message, keeping the list ordered by `created_at`. */
export function mergeMessage<T extends MessageRow>(messages: T[], incoming: T): T[] {
  const withoutDuplicate = messages.filter((message) => message.id !== incoming.id);
  return [...withoutDuplicate, incoming].sort((a, b) => messageTime(a) - messageTime(b));
}

export function messageTime(message: MessageRow): number {
  if (!message.created_at) return 0;
  return new Date(message.created_at).getTime();
}

export function formatClockTime(value: string | null): string {
  if (!value) return "";
  return new Date(value).toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  });
}

function startOfDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

export function isSameDay(a: string | Date, b: string | Date): boolean {
  const dateA = typeof a === "string" ? new Date(a) : a;
  const dateB = typeof b === "string" ? new Date(b) : b;
  return startOfDay(dateA) === startOfDay(dateB);
}

/** Short timestamp for conversation lists: time today, "Yesterday", weekday, or date. */
export function formatConversationTime(value: string | null): string {
  if (!value) return "";
  const date = new Date(value);
  const now = new Date();
  if (isSameDay(date, now)) return formatClockTime(value);

  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (isSameDay(date, yesterday)) return "Yesterday";

  const daysAgo = (startOfDay(now) - startOfDay(date)) / 86_400_000;
  if (daysAgo < 7) {
    return date.toLocaleDateString(undefined, { weekday: "short" });
  }
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

/** Separator label used between message groups in a conversation. */
export function formatDayLabel(value: string | null): string {
  if (!value) return "";
  const date = new Date(value);
  const now = new Date();
  if (isSameDay(date, now)) return "Today";

  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (isSameDay(date, yesterday)) return "Yesterday";

  return date.toLocaleDateString(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: date.getFullYear() === now.getFullYear() ? undefined : "numeric",
  });
}

/** Whether the viewport is close enough to the bottom to auto-scroll. */
export function isNearBottom(element: HTMLElement | null, threshold = 96): boolean {
  if (!element) return true;
  return element.scrollHeight - element.scrollTop - element.clientHeight < threshold;
}
