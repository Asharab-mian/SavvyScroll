export interface TutorChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  imageDataUrl?: string;
}

export interface TutorConversation {
  id: string;
  createdAt: number;
  updatedAt: number;
  messages: TutorChatMessage[];
}

const STORAGE_KEY = "savvyscroll:tutor:conversations";

function isTutorChatMessage(value: unknown): value is TutorChatMessage {
  if (!value || typeof value !== "object") return false;
  const row = value as Record<string, unknown>;
  if (typeof row["id"] !== "string" || typeof row["content"] !== "string") return false;
  return row["role"] === "user" || row["role"] === "assistant";
}

function isTutorConversation(value: unknown): value is TutorConversation {
  if (!value || typeof value !== "object") return false;
  const row = value as Record<string, unknown>;
  if (typeof row["id"] !== "string") return false;
  if (typeof row["createdAt"] !== "number" || typeof row["updatedAt"] !== "number") return false;
  if (!Array.isArray(row["messages"])) return false;
  return row["messages"].every(isTutorChatMessage);
}

export function loadTutorConversations(): TutorConversation[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isTutorConversation);
  } catch {
    return [];
  }
}

export function saveTutorConversations(conversations: TutorConversation[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(conversations));
  } catch {
    // Storage can be unavailable (private mode, quota, etc.). Ignore silently.
  }
}

export function upsertTutorConversation(conversation: TutorConversation): void {
  const conversations = loadTutorConversations();
  const index = conversations.findIndex((item) => item.id === conversation.id);
  if (index >= 0) {
    conversations[index] = conversation;
  } else {
    conversations.push(conversation);
  }
  saveTutorConversations(conversations);
}

export function getMostRecentTutorConversation(): TutorConversation | null {
  const conversations = loadTutorConversations();
  if (conversations.length === 0) return null;
  return conversations.reduce((latest, current) =>
    current.updatedAt > latest.updatedAt ? current : latest,
  );
}
