import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  DM_READ_EVENT,
  countUnreadBySender,
  formatClockTime,
  formatConversationTime,
  formatDayLabel,
  getReadMarkers,
  isNearBottom,
  isSameDay,
  isUnread,
  mergeMessage,
  setReadMarker,
  totalUnread,
  type MessageRow,
} from "@/lib/dm";

const now = Date.now();
const iso = (offsetMs: number) => new Date(now + offsetMs).toISOString();

describe("dm read markers", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("counts unread messages per sender and totals them", () => {
    const messages: MessageRow[] = [
      { sender_id: "alice", created_at: iso(-30_000) },
      { sender_id: "alice", created_at: iso(-10_000) },
      { sender_id: "bob", created_at: iso(-5_000) },
    ];

    const markers = { alice: now - 20_000 };
    const counts = countUnreadBySender(messages, markers);

    expect(counts).toEqual({ alice: 1, bob: 1 });
    expect(totalUnread(counts)).toBe(2);
  });

  it("treats messages without a timestamp as read", () => {
    expect(isUnread({ sender_id: "alice", created_at: null }, {}, "alice")).toBe(false);
  });

  it("advances read markers but never moves them backwards", () => {
    const listener = vi.fn();
    window.addEventListener(DM_READ_EVENT, listener);

    setReadMarker("alice", 200);
    setReadMarker("alice", 100);
    expect(getReadMarkers()["alice"]).toBe(200);
    expect(listener).toHaveBeenCalledTimes(1);

    window.removeEventListener(DM_READ_EVENT, listener);
  });
});

describe("message ordering", () => {
  it("deduplicates by id and sorts by created_at", () => {
    const older = {
      id: "1",
      sender_id: "alice",
      content: "older",
      created_at: iso(-20_000),
    };
    const newer = {
      id: "2",
      sender_id: "bob",
      content: "newer",
      created_at: iso(-5_000),
    };

    const merged = mergeMessage([newer], older);
    expect(merged.map((message) => message.id)).toEqual(["1", "2"]);

    const replaced = mergeMessage(merged, { ...older, content: "edited" });
    expect(replaced).toHaveLength(2);
    expect(replaced[0]?.content).toBe("edited");
  });
});

describe("time formatting", () => {
  it("recognises the same calendar day", () => {
    const morning = new Date(2026, 0, 5, 8, 0, 0);
    const evening = new Date(2026, 0, 5, 22, 0, 0);
    const nextDay = new Date(2026, 0, 6, 0, 5, 0);

    expect(isSameDay(morning, evening)).toBe(true);
    expect(isSameDay(morning, nextDay)).toBe(false);
  });

  it("labels today and yesterday in the conversation list and separators", () => {
    const today = new Date();
    const yesterday = new Date();
    yesterday.setDate(today.getDate() - 1);

    expect(formatConversationTime(today.toISOString())).toBe(formatClockTime(today.toISOString()));
    expect(formatConversationTime(yesterday.toISOString())).toBe("Yesterday");
    expect(formatDayLabel(today.toISOString())).toBe("Today");
    expect(formatDayLabel(yesterday.toISOString())).toBe("Yesterday");
  });
});

describe("isNearBottom", () => {
  it("returns true when the scroll position is within the threshold", () => {
    const element = {
      scrollHeight: 1000,
      scrollTop: 850,
      clientHeight: 120,
    } as unknown as HTMLElement;
    expect(isNearBottom(element)).toBe(true);

    const scrolledUp = {
      scrollHeight: 1000,
      scrollTop: 100,
      clientHeight: 120,
    } as unknown as HTMLElement;
    expect(isNearBottom(scrolledUp)).toBe(false);
  });
});
