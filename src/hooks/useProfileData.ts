import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { ensureProfile } from "@/lib/profileBootstrap";
import { acceptedFriendIds, mutualFriendIds, type FriendshipRow } from "@/lib/friends";
import { repairText } from "@/lib/text";

export interface ProfileRow {
  id: string;
  username: string | null;
  full_name: string | null;
  display_name: string | null;
  avatar_url: string | null;
  bio: string | null;
  current_study_topic: string | null;
  study_interests: string[] | null;
  is_ai_bot: boolean | null;
  last_seen: string | null;
}

export interface ThreadPost {
  id: string;
  author_id: string;
  title: string;
  image_url: string | null;
  image_urls?: string[] | null;
  category?: string | null;
  subject_tag: string | null;
  tags?: string[] | null;
  thread_content: string | null;
  is_approved: boolean | null;
  created_at: string | null;
}

export interface ProfileStats {
  posts: number;
  friends: number;
  threads: number;
}

export interface MutualFriend {
  id: string;
  username: string | null;
  full_name: string | null;
  display_name: string | null;
  avatar_url: string | null;
}

export type FriendshipStatus =
  "none" | "pending" | "incoming" | "accepted" | "rejected" | "blocked";

const PROFILE_COLUMNS =
  "id, username, full_name, display_name, avatar_url, bio, current_study_topic, study_interests, is_ai_bot, last_seen";

interface UseProfileDataResult {
  profile: ProfileRow | null;
  posts: ThreadPost[];
  stats: ProfileStats;
  isOwnProfile: boolean;
  friendshipStatus: FriendshipStatus;
  mutualFriends: MutualFriend[];
  mutualFriendCount: number;
  loading: boolean;
  error: string | null;
  notFound: boolean;
  refresh: () => Promise<void>;
  setFriendshipStatus: (status: FriendshipStatus) => void;
}

/**
 * Loads a learner profile either for the signed-in user (no username) or for a
 * public username, together with stats, threads and friendship status.
 * Keeps the view in sync through Supabase Realtime.
 */
export function useProfileData(username?: string): UseProfileDataResult {
  const { user, loading: authLoading } = useAuth();

  const [profile, setProfile] = useState<ProfileRow | null>(null);
  const [posts, setPosts] = useState<ThreadPost[]>([]);
  const [stats, setStats] = useState<ProfileStats>({ posts: 0, friends: 0, threads: 0 });
  const [friendshipStatus, setFriendshipStatus] = useState<FriendshipStatus>("none");
  const [mutualFriends, setMutualFriends] = useState<MutualFriend[]>([]);
  const [mutualFriendCount, setMutualFriendCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);

  const isOwnProfile = Boolean(user && profile && user.id === profile.id);

  const load = useCallback(
    async (silent = false) => {
      if (authLoading) return;
      if (!username && !user) {
        setProfile(null);
        setLoading(false);
        return;
      }

      if (!silent) setLoading(true);
      setError(null);
      setNotFound(false);

      try {
        let profileQuery = supabase.from("profiles").select(PROFILE_COLUMNS);
        profileQuery = username
          ? profileQuery.eq("username", username)
          : profileQuery.eq("id", user!.id);

        const { data: profileRow, error: profileError } = await profileQuery.maybeSingle();

        if (profileError) throw profileError;

        let row = (profileRow as ProfileRow | null) ?? null;

        // Self-heal: the signed-in learner should always have a profile row.
        // `ensureProfile` creates one from the account details when it is missing.
        if (!row && !username && user) {
          const created = await ensureProfile(user, { force: true });
          row = (created as ProfileRow | null) ?? null;
        }

        if (!row) {
          setProfile(null);
          setPosts([]);
          setStats({ posts: 0, friends: 0, threads: 0 });
          setMutualFriends([]);
          setMutualFriendCount(0);
          setNotFound(true);
          return;
        }

        const own = Boolean(user && user.id === row.id);

        const postsQuery = supabase
          .from("posts")
          .select("*")
          .eq("author_id", row.id)
          .order("created_at", { ascending: false });

        const [
          { data: postRows, error: postsError },
          { count: totalPosts },
          { count: approvedPosts },
          { count: friendCount },
        ] = await Promise.all([
          own ? postsQuery : postsQuery.eq("is_approved", true),
          own
            ? supabase
                .from("posts")
                .select("id", { count: "exact", head: true })
                .eq("author_id", row.id)
            : supabase
                .from("posts")
                .select("id", { count: "exact", head: true })
                .eq("author_id", row.id)
                .eq("is_approved", true),
          supabase
            .from("posts")
            .select("id", { count: "exact", head: true })
            .eq("author_id", row.id)
            .eq("is_approved", true),
          supabase
            .from("friendships")
            .select("id", { count: "exact", head: true })
            .eq("status", "accepted")
            .or(`user_id.eq.${row.id},friend_id.eq.${row.id}`),
        ]);

        if (postsError) throw postsError;

        let status: FriendshipStatus = "none";
        let mutual: MutualFriend[] = [];
        let mutualCount = 0;

        if (user && !own) {
          const [
            { data: outgoing },
            { data: incoming },
            { data: myFriendships },
            { data: theirFriendships },
          ] = await Promise.all([
            supabase
              .from("friendships")
              .select("status")
              .eq("user_id", user.id)
              .eq("friend_id", row.id)
              .maybeSingle(),
            supabase
              .from("friendships")
              .select("status")
              .eq("user_id", row.id)
              .eq("friend_id", user.id)
              .maybeSingle(),
            supabase
              .from("friendships")
              .select("user_id, friend_id")
              .eq("status", "accepted")
              .or(`user_id.eq.${user.id},friend_id.eq.${user.id}`),
            supabase
              .from("friendships")
              .select("user_id, friend_id")
              .eq("status", "accepted")
              .or(`user_id.eq.${row.id},friend_id.eq.${row.id}`),
          ]);

          if (outgoing?.status === "accepted" || incoming?.status === "accepted")
            status = "accepted";
          else if (outgoing?.status === "pending") status = "pending";
          else if (incoming?.status === "pending") status = "incoming";
          else if (outgoing?.status === "rejected" || incoming?.status === "rejected")
            status = "rejected";
          else if (outgoing?.status === "blocked" || incoming?.status === "blocked")
            status = "blocked";

          const mine = acceptedFriendIds(
            (myFriendships ?? []) as Pick<
              FriendshipRow,
              "user_id" | "friend_id" | "status" | "id"
            >[],
            user.id,
          );
          const theirs = acceptedFriendIds(
            (theirFriendships ?? []) as Pick<
              FriendshipRow,
              "user_id" | "friend_id" | "status" | "id"
            >[],
            row.id,
          );
          const sharedIds = mutualFriendIds(mine, theirs);
          mutualCount = sharedIds.length;

          if (sharedIds.length > 0) {
            const { data: sharedProfiles } = await supabase
              .from("profiles")
              .select("id, username, full_name, display_name, avatar_url")
              .in("id", sharedIds.slice(0, 5));
            mutual = (sharedProfiles ?? []) as MutualFriend[];
          }
        }

        setProfile({
          ...row,
          full_name: row.full_name ? repairText(row.full_name) : row.full_name,
          display_name: row.display_name ? repairText(row.display_name) : row.display_name,
          bio: row.bio ? repairText(row.bio) : row.bio,
        });
        setPosts(
          ((postRows ?? []) as ThreadPost[]).map((post) => ({
            ...post,
            title: repairText(post.title ?? ""),
            thread_content: post.thread_content ? repairText(post.thread_content) : null,
            ...(post.tags ? { tags: post.tags.map((tag) => repairText(tag)) } : {}),
          })),
        );
        setStats({
          posts: totalPosts ?? 0,
          friends: friendCount ?? 0,
          threads: approvedPosts ?? 0,
        });
        setFriendshipStatus(status);
        setMutualFriends(mutual);
        setMutualFriendCount(mutualCount);
      } catch (loadError) {
        console.error("Profile load error:", loadError);
        setError("We couldn't load this profile. Please try again.");
      } finally {
        setLoading(false);
      }
    },
    [authLoading, user, username],
  );

  useEffect(() => {
    void load();
  }, [load]);

  // Live updates for profile edits and new/removed threads.
  useEffect(() => {
    if (!profile?.id) return;

    const channel = supabase
      .channel(`profile-live-${profile.id}`)
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "profiles", filter: `id=eq.${profile.id}` },
        () => void load(true),
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "posts", filter: `author_id=eq.${profile.id}` },
        () => void load(true),
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "friendships",
          filter: `user_id=eq.${profile.id}`,
        },
        () => void load(true),
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "friendships",
          filter: `friend_id=eq.${profile.id}`,
        },
        () => void load(true),
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [profile?.id, load]);

  return {
    profile,
    posts,
    stats,
    isOwnProfile,
    friendshipStatus,
    mutualFriends,
    mutualFriendCount,
    loading,
    error,
    notFound,
    refresh: () => load(true),
    setFriendshipStatus,
  };
}
