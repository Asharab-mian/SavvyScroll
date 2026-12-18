import { beforeEach, describe, expect, it } from "vitest";
import {
  getMostRecentTutorConversation,
  loadTutorConversations,
  upsertTutorConversation,
  type TutorConversation,
} from "@/lib/tutorHistory";

function makeConversation(
  id: string,
  messages: { id: string; role: "user" | "assistant"; content: string }[],
): TutorConversation {
  return {
    id,
    createdAt: Date.now() - 1000,
    updatedAt: Date.now() - 1000,
    messages: messages.map((message) => ({ ...message })),
  };
}

describe("tutorHistory", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("saves a conversation and loads it back", () => {
    const conversation = makeConversation("chat-1", [
      { id: "m1", role: "user", content: "Explain photosynthesis" },
      { id: "m2", role: "assistant", content: "Photosynthesis is..." },
    ]);

    upsertTutorConversation(conversation);

    const loaded = loadTutorConversations();
    expect(loaded).toHaveLength(1);
    expect(loaded[0]?.id).toBe("chat-1");
    expect(loaded[0]?.messages).toHaveLength(2);
    expect(loaded[0]?.messages[0]?.role).toBe("user");
    expect(loaded[0]?.messages[1]?.role).toBe("assistant");
  });

  it("keeps multiple conversations and returns the most recent one", () => {
    const older = makeConversation("chat-old", [
      { id: "m1", role: "user", content: "Old question" },
    ]);
    const newer: TutorConversation = {
      ...makeConversation("chat-new", [{ id: "m1", role: "user", content: "New question" }]),
      updatedAt: older.updatedAt + 5000,
    };

    upsertTutorConversation(older);
    upsertTutorConversation(newer);

    const loaded = loadTutorConversations();
    expect(loaded.map((conversation) => conversation.id)).toEqual(["chat-old", "chat-new"]);

    expect(getMostRecentTutorConversation()?.id).toBe("chat-new");
  });

  it("updates the stored messages of an existing conversation", () => {
    const conversation = makeConversation("chat-1", [
      { id: "m1", role: "user", content: "Question" },
    ]);
    upsertTutorConversation(conversation);

    const updated: TutorConversation = {
      ...conversation,
      updatedAt: Date.now(),
      messages: [
        { id: "m1", role: "user", content: "Question" },
        { id: "m2", role: "assistant", content: "Answer" },
      ],
    };
    upsertTutorConversation(updated);

    const loaded = loadTutorConversations();
    expect(loaded).toHaveLength(1);
    expect(loaded[0]?.messages).toHaveLength(2);
  });

  it("ignores corrupted stored data", () => {
    window.localStorage.setItem("savvyscroll:tutor:conversations", "not json");

    expect(loadTutorConversations()).toEqual([]);

    window.localStorage.setItem(
      "savvyscroll:tutor:conversations",
      JSON.stringify([{ id: "broken", messages: "nope" }]),
    );
    expect(loadTutorConversations()).toEqual([]);
  });
});
