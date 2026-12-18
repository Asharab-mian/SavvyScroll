import { describe, expect, it } from "vitest";
import {
  acceptedFriendIds,
  connectedIds,
  deriveRelationship,
  findFriendship,
  mutualFriendIds,
  otherUserId,
  type FriendshipRow,
} from "@/lib/friends";

function row(id: string, user_id: string, friend_id: string, status: string): FriendshipRow {
  return { id, user_id, friend_id, status };
}

describe("friendship helpers", () => {
  it("resolves the other participant", () => {
    expect(otherUserId(row("1", "me", "alice", "accepted"), "me")).toBe("alice");
    expect(otherUserId(row("1", "alice", "me", "accepted"), "me")).toBe("alice");
  });

  it("derives the relationship state on a profile", () => {
    expect(deriveRelationship([], "me", "alice")).toBe("none");
    expect(deriveRelationship([row("1", "me", "alice", "pending")], "me", "alice")).toBe("pending");
    expect(deriveRelationship([row("1", "alice", "me", "pending")], "me", "alice")).toBe(
      "incoming",
    );
    expect(deriveRelationship([row("1", "alice", "me", "accepted")], "me", "alice")).toBe(
      "accepted",
    );
    expect(deriveRelationship([row("1", "me", "alice", "rejected")], "me", "alice")).toBe(
      "rejected",
    );
    expect(deriveRelationship([row("1", "me", "me", "accepted")], "me", "me")).toBe("none");
  });

  it("prefers accepted over pending when duplicate rows exist", () => {
    const rows = [row("1", "me", "alice", "pending"), row("2", "alice", "me", "accepted")];
    expect(deriveRelationship(rows, "me", "alice")).toBe("accepted");
    expect(findFriendship(rows, "me", "alice")?.id).toBe("1");
  });

  it("lists accepted friends in either direction", () => {
    const rows = [
      row("1", "me", "alice", "accepted"),
      row("2", "bob", "me", "accepted"),
      row("3", "me", "carol", "pending"),
      row("4", "me", "dave", "rejected"),
    ];
    expect(acceptedFriendIds(rows, "me").sort()).toEqual(["alice", "bob"]);
  });

  it("computes mutual friends", () => {
    expect(mutualFriendIds(["alice", "bob", "carol"], ["bob", "carol", "dave"]).sort()).toEqual([
      "bob",
      "carol",
    ]);
    expect(mutualFriendIds([], ["bob"])).toEqual([]);
  });

  it("hides accepted and pending connections from discover", () => {
    const rows = [
      row("1", "me", "alice", "accepted"),
      row("2", "bob", "me", "pending"),
      row("3", "me", "carol", "rejected"),
    ];
    expect(Array.from(connectedIds(rows, "me")).sort()).toEqual(["alice", "bob"]);
  });
});
