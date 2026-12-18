import { supabase } from "@/integrations/supabase/client";

export type FriendshipState = "pending" | "accepted" | "rejected";

export interface FriendshipRow {
  id: string;
  user_id: string;
  friend_id: string;
  status: string;
  created_at?: string | null;
}

export type Relationship = "none" | "pending" | "incoming" | "accepted" | "rejected";

/** The other participant in a friendship row. */
export function otherUserId(row: Pick<FriendshipRow, "user_id" | "friend_id">, me: string): string {
  return row.user_id === me ? row.friend_id : row.user_id;
}

/** Find the most relevant friendship row between the current user and a peer. */
export function findFriendship(
  rows: FriendshipRow[],
  me: string,
  peerId: string,
): FriendshipRow | undefined {
  return rows.find(
    (row) =>
      (row.user_id === me && row.friend_id === peerId) ||
      (row.user_id === peerId && row.friend_id === me),
  );
}

/**
 * Resolve the relationship shown on a profile. An accepted friendship wins,
 * then an outgoing pending request, then an incoming one, then a rejection.
 */
export function deriveRelationship(
  rows: FriendshipRow[],
  me: string,
  peerId: string,
): Relationship {
  if (!me || !peerId || me === peerId) return "none";

  const relevant = rows.filter(
    (row) =>
      (row.user_id === me && row.friend_id === peerId) ||
      (row.user_id === peerId && row.friend_id === me),
  );

  if (relevant.some((row) => row.status === "accepted")) return "accepted";

  const outgoing = relevant.find((row) => row.user_id === me);
  if (outgoing?.status === "pending") return "pending";

  const incoming = relevant.find((row) => row.user_id === peerId);
  if (incoming?.status === "pending") return "incoming";

  if (relevant.some((row) => row.status === "rejected")) return "rejected";

  return "none";
}

/** Ids of everyone the current user is accepted friends with. */
export function acceptedFriendIds(rows: FriendshipRow[], me: string): string[] {
  const ids = new Set<string>();
  for (const row of rows) {
    if (row.status !== "accepted") continue;
    if (row.user_id === me) ids.add(row.friend_id);
    else if (row.friend_id === me) ids.add(row.user_id);
  }
  return Array.from(ids);
}

/** Ids present in both accepted-friend lists. */
export function mutualFriendIds(mine: string[], theirs: string[]): string[] {
  const theirSet = new Set(theirs);
  return Array.from(new Set(mine.filter((id) => theirSet.has(id))));
}

/** Ids that should be hidden from the "discover people" list. */
export function connectedIds(rows: FriendshipRow[], me: string): Set<string> {
  const ids = new Set<string>();
  for (const row of rows) {
    if (row.status === "accepted" || row.status === "pending") {
      ids.add(otherUserId(row, me));
    }
  }
  return ids;
}

/**
 * Send a friend request, reusing a previously rejected request from this user
 * instead of creating a duplicate row.
 */
export async function sendFriendRequest(me: string, peerId: string): Promise<void> {
  if (me === peerId) throw new Error("You cannot add yourself.");

  const { error } = await supabase
    .from("friendships")
    .insert({ user_id: me, friend_id: peerId, status: "pending" });

  if (!error) return;

  if (error.code !== "23505") throw error;

  // The peer already sent us a pending request: accept it instead.
  const { data: incoming } = await supabase
    .from("friendships")
    .select("id, status")
    .eq("user_id", peerId)
    .eq("friend_id", me)
    .maybeSingle();

  if (incoming?.status === "pending") {
    const { error: acceptError } = await supabase
      .from("friendships")
      .update({ status: "accepted" })
      .eq("id", incoming.id);
    if (acceptError) throw acceptError;
    return;
  }

  if (incoming?.status === "accepted") return;

  // Retry our own rejected request.
  const { data: outgoing } = await supabase
    .from("friendships")
    .select("id, status")
    .eq("user_id", me)
    .eq("friend_id", peerId)
    .maybeSingle();

  if (outgoing?.status === "rejected") {
    const { error: retryError } = await supabase
      .from("friendships")
      .update({ status: "pending" })
      .eq("id", outgoing.id);
    if (retryError) throw retryError;
    return;
  }

  throw error;
}

/** Accept or reject a pending request addressed to the current user. */
export async function respondToFriendRequest(
  requestId: string,
  status: "accepted" | "rejected",
): Promise<void> {
  const { error } = await supabase
    .from("friendships")
    .update({ status })
    .eq("id", requestId)
    .eq("status", "pending");
  if (error) throw error;
}

/** Accept the pending request from a specific peer. */
export async function acceptIncomingRequest(me: string, peerId: string): Promise<void> {
  const { error } = await supabase
    .from("friendships")
    .update({ status: "accepted" })
    .eq("user_id", peerId)
    .eq("friend_id", me)
    .eq("status", "pending");
  if (error) throw error;
}

/** Remove a friendship or cancel a request. */
export async function removeFriendship(id: string): Promise<void> {
  const { error } = await supabase.from("friendships").delete().eq("id", id);
  if (error) throw error;
}
