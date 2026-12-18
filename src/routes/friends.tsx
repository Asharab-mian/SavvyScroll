import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import {
  Bookmark,
  BookOpen,
  Clock,
  Home,
  LogOut,
  Menu,
  MessageCircle,
  Plus,
  Search,
  User,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Logo } from "@/components/Logo";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useUnreadMessages } from "@/hooks/useUnreadMessages";
import {
  connectedIds,
  otherUserId,
  removeFriendship,
  respondToFriendRequest,
  sendFriendRequest,
  type FriendshipRow,
} from "@/lib/friends";
import { toast } from "sonner";

export const Route = createFileRoute("/friends")({
  component: FriendsPage,
  head: () => ({
    meta: [
      { title: "Friends — SavvyScroll" },
      {
        name: "description",
        content:
          "Manage your study circle: add friends, respond to requests, and message your friends.",
      },
    ],
  }),
});

interface ProfileRow {
  id: string;
  username: string | null;
  full_name: string | null;
  display_name: string | null;
  avatar_url: string | null;
  last_seen?: string | null;
}

interface SelfProfile {
  username: string | null;
  full_name: string | null;
  display_name: string | null;
  avatar_url: string | null;
  current_study_topic: string | null;
}

const NAV_ITEMS = [
  { icon: Home, label: "Home Feed", to: "/feed" },
  { icon: BookOpen, label: "Virtual Study Tutor", to: "/tutor" },
  { icon: Plus, label: "Create Post", to: "/create" },
  { icon: Bookmark, label: "Saved Library", to: "/saved" },
  { icon: User, label: "User Profile", to: "/profile" },
  { icon: Users, label: "Add Friends", to: "/friends" },
  { icon: MessageCircle, label: "Messages", to: "/messages" },
];

type TabId = "friends" | "requests" | "discover";

const ONLINE_WINDOW_MS = 10 * 60 * 1000;

function displayNameOf(profile: ProfileRow): string {
  return profile.full_name || profile.display_name || profile.username || "Learner";
}

function initialsOf(name: string): string {
  return (
    name
      .trim()
      .split(/\s+/)
      .map((part) => part.charAt(0))
      .join("")
      .slice(0, 2)
      .toUpperCase() || "L"
  );
}

function isOnline(lastSeen: string | null | undefined): boolean {
  if (!lastSeen) return false;
  return Date.now() - new Date(lastSeen).getTime() < ONLINE_WINDOW_MS;
}

function AvatarBlock({ profile }: { profile: ProfileRow }) {
  return (
    <div className="relative shrink-0">
      <Avatar className="h-10 w-10 shrink-0">
        <AvatarImage src={profile.avatar_url ?? undefined} alt={displayNameOf(profile)} />
        <AvatarFallback className="bg-soft-blush text-sm font-bold text-muted-rose">
          {initialsOf(displayNameOf(profile))}
        </AvatarFallback>
      </Avatar>
      {isOnline(profile.last_seen) && (
        <span
          className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full border-2 border-white bg-muted-rose"
          title="Online now"
        />
      )}
    </div>
  );
}

function ProfileIdentity({ profile }: { profile: ProfileRow }) {
  const name = displayNameOf(profile);
  const handle = profile.username ? `@${profile.username}` : "Learner";

  const content = (
    <>
      <span className="block truncate text-sm font-semibold text-matte-black">{name}</span>
      <span className="block truncate text-xs text-slate-gray">{handle}</span>
    </>
  );

  if (!profile.username) {
    return <div className="min-w-0 flex-1">{content}</div>;
  }

  return (
    <Link
      to="/profile/$username"
      params={{ username: profile.username }}
      className="min-w-0 flex-1 rounded-md transition-colors hover:text-muted-rose"
    >
      {content}
    </Link>
  );
}

function errorCodeOf(error: unknown): string {
  if (typeof error === "object" && error && "code" in error) {
    return String((error as { code?: string }).code ?? "");
  }
  return "";
}

function FriendsPage() {
  const { user, loading: authLoading, signOut } = useAuth();
  const navigate = useNavigate();
  const { unreadByUser, totalUnread } = useUnreadMessages();

  const [profiles, setProfiles] = useState<ProfileRow[]>([]);
  const [friendships, setFriendships] = useState<FriendshipRow[]>([]);
  const [searchTerm, setSearchTerm] = useState("");
  const [selfProfile, setSelfProfile] = useState<SelfProfile | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<TabId>("friends");
  const [loading, setLoading] = useState(true);
  const [actionKey, setActionKey] = useState<string | null>(null);

  // Load the signed-in user's profile for the sidebar card.
  useEffect(() => {
    if (!user?.id) return;
    let cancelled = false;
    void (async () => {
      const { data } = await supabase
        .from("profiles")
        .select("username, full_name, display_name, avatar_url, current_study_topic")
        .eq("id", user.id)
        .maybeSingle();
      if (!cancelled) setSelfProfile((data as SelfProfile | null) ?? null);
    })();
    return () => {
      cancelled = true;
    };
  }, [user?.id]);

  const loadData = useCallback(
    async (silent = false) => {
      if (!user?.id) return;
      if (!silent) setLoading(true);

      const [profilesResult, friendshipsResult] = await Promise.all([
        supabase
          .from("profiles")
          .select("id, username, full_name, display_name, avatar_url, last_seen")
          .neq("id", user.id)
          .order("last_seen", { ascending: false, nullsFirst: false })
          .limit(200),
        supabase
          .from("friendships")
          .select("id, user_id, friend_id, status, created_at")
          .or(`user_id.eq.${user.id},friend_id.eq.${user.id}`),
      ]);

      if (profilesResult.error) {
        console.error("Friends load error:", profilesResult.error.message);
      } else {
        setProfiles(((profilesResult.data ?? []) as ProfileRow[]).slice());
      }

      if (friendshipsResult.error) {
        console.error("Friends load error:", friendshipsResult.error.message);
      } else {
        setFriendships(((friendshipsResult.data ?? []) as FriendshipRow[]).slice());
      }

      setLoading(false);
    },
    [user?.id],
  );

  useEffect(() => {
    if (authLoading || !user?.id) return;
    void loadData();
  }, [authLoading, user?.id, loadData]);

  // Live friend request / acceptance updates.
  useEffect(() => {
    if (!user?.id) return;
    const me = user.id;

    const channel = supabase
      .channel(`friendships-live-${me}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "friendships" }, (payload) => {
        const row = (payload.new ?? payload.old) as Partial<FriendshipRow> | null;
        if (row?.user_id && row?.friend_id && row.user_id !== me && row.friend_id !== me) {
          return;
        }
        void loadData(true);
      })
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [user?.id, loadData]);

  const me = user?.id ?? null;

  const incomingRequests = me
    ? friendships.filter((row) => row.friend_id === me && row.status === "pending")
    : [];
  const outgoingPending = me
    ? friendships.filter((row) => row.user_id === me && row.status === "pending")
    : [];
  const friends = me
    ? friendships.filter(
        (row) => row.status === "accepted" && (row.user_id === me || row.friend_id === me),
      )
    : [];

  // Everyone with an existing connection (accepted, pending or rejected) is
  // hidden from the discover list.
  const hiddenIds = me ? connectedIds(friendships, me) : new Set<string>();
  if (me) {
    for (const row of friendships) {
      if (row.status === "rejected") hiddenIds.add(otherUserId(row, me));
    }
  }

  const profileById = new Map(profiles.map((profile) => [profile.id, profile]));

  const searchTokens = searchTerm.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const visibleProfiles = profiles.filter((profile) => {
    if (hiddenIds.has(profile.id)) return false;
    if (searchTokens.length === 0) return true;
    const name = `${displayNameOf(profile)} ${profile.username ?? ""}`.toLowerCase();
    return searchTokens.every((token) => name.includes(token));
  });

  const runAction = async (key: string, action: () => Promise<void>, successMessage: string) => {
    if (actionKey) return;
    setActionKey(key);
    try {
      await action();
      toast.success(successMessage);
      await loadData(true);
    } catch (error) {
      console.error("Friend action error:", error);
      const code = errorCodeOf(error);
      if (code === "23505") {
        toast.info("A friendship or request already exists.");
        await loadData(true);
      } else if (code === "42501") {
        toast.error("You don't have permission to do that.");
      } else {
        toast.error("Something went wrong. Please try again.");
      }
    } finally {
      setActionKey(null);
    }
  };

  const metadata = (user?.user_metadata ?? {}) as Record<string, unknown>;
  const metadataName = [metadata["full_name"], metadata["display_name"], metadata["name"]].find(
    (value): value is string => typeof value === "string" && value.trim().length > 0,
  );
  const selfName =
    selfProfile?.full_name ||
    selfProfile?.display_name ||
    metadataName ||
    user?.email?.split("@")[0] ||
    "Learner";
  const selfHandle = selfProfile?.username ? `@${selfProfile.username}` : (user?.email ?? "");
  const selfAvatar =
    selfProfile?.avatar_url ??
    (typeof metadata["avatar_url"] === "string" ? metadata["avatar_url"] : undefined);
  const selfInitials = initialsOf(selfName);

  const handleSignOut = async () => {
    await signOut();
    await navigate({ to: "/login", replace: true });
  };

  const renderProfileRow = (profile: ProfileRow, action: ReactNode) => (
    <li
      key={profile.id}
      className="flex items-center gap-3 rounded-xl border border-line bg-white p-3 shadow-sm transition-all duration-200 ease-out hover:border-brand-line hover:shadow-md"
    >
      <AvatarBlock profile={profile} />
      <ProfileIdentity profile={profile} />
      <div className="shrink-0">{action}</div>
    </li>
  );

  const tabs: { id: TabId; label: string; count?: number; alert?: boolean }[] = [
    { id: "friends", label: "My Friends", count: friends.length },
    {
      id: "requests",
      label: "Requests",
      count: incomingRequests.length + outgoingPending.length,
      alert: incomingRequests.length > 0,
    },
    { id: "discover", label: "Discover", count: visibleProfiles.length },
  ];

  const unreadBadge = totalUnread > 0 && (
    <span className="ml-auto flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-brand px-1.5 text-[10px] font-semibold text-white">
      {totalUnread > 9 ? "9+" : totalUnread}
    </span>
  );

  return (
    <div className="min-h-screen bg-canvas font-sans text-ink lg:flex">
      {/* Left Sidebar */}
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-r border-line bg-white px-5 py-6 lg:flex">
        <Link to="/feed" className="mb-10 flex items-center gap-2.5 px-2">
          <Logo size={36} className="shrink-0" />
          <span className="font-serif text-2xl font-bold text-matte-black">
            Savvy<span className="text-muted-rose">Scroll</span>
          </span>
        </Link>

        <nav className="mb-8 flex flex-col gap-0.5">
          {NAV_ITEMS.map((item) => {
            const active = item.to === "/friends";
            return (
              <Link
                key={item.label}
                to={item.to}
                className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-left text-[15px] font-medium transition-all duration-150 ease-out ${
                  active
                    ? "bg-brand text-white shadow-sm"
                    : "text-charcoal hover:bg-brand-soft hover:text-brand"
                }`}
              >
                <item.icon
                  className={`h-5 w-5 shrink-0 ${active ? "text-white" : "text-slate-gray"}`}
                />
                {item.label}
                {item.to === "/messages" && totalUnread > 0 ? (
                  <span
                    className={`ml-auto flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full px-1.5 text-[10px] font-semibold ${
                      active ? "bg-white text-brand" : "bg-brand text-white"
                    }`}
                  >
                    {totalUnread > 9 ? "9+" : totalUnread}
                  </span>
                ) : (
                  active && <span className="ml-auto h-1.5 w-1.5 rounded-full bg-white/80" />
                )}
              </Link>
            );
          })}
        </nav>

        <div className="mt-auto space-y-4 border-t border-line pt-6">
          <Link
            to={user ? "/profile" : "/login"}
            className="flex items-center gap-3 rounded-xl border border-line p-3 transition-all duration-150 ease-out hover:border-brand-line hover:bg-brand-soft/40"
          >
            <Avatar className="h-10 w-10 shrink-0">
              <AvatarImage src={selfAvatar ?? undefined} alt={selfName} className="object-cover" />
              <AvatarFallback className="bg-brand text-sm font-bold text-white">
                {selfInitials}
              </AvatarFallback>
            </Avatar>
            <div className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold text-matte-black">
                {user ? selfName : "Sign in"}
              </span>
              <span className="block truncate text-xs text-slate-gray">
                {user ? selfHandle || "View your profile" : "Save your progress"}
              </span>
            </div>
          </Link>

          {user && (
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="flex w-full items-center justify-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-slate-gray transition-all duration-150 ease-out hover:bg-brand-soft hover:text-brand"
            >
              <LogOut className="h-4 w-4" />
              Sign out
            </button>
          )}
        </div>
      </aside>

      {/* Main Content */}
      <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-6 lg:px-6">
        {/* Mobile top bar */}
        <div className="mb-5 flex items-center justify-between lg:hidden">
          <Link to="/feed" className="flex items-center gap-2">
            <Logo size={28} className="shrink-0" />
            <span className="font-serif text-xl font-bold text-matte-black">
              Savvy<span className="text-muted-rose">Scroll</span>
            </span>
          </Link>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Open menu"
            className="flex h-10 w-10 items-center justify-center rounded-lg border border-line bg-white text-ink shadow-sm transition-all duration-150 ease-out hover:border-brand-line hover:bg-brand-soft"
          >
            <Menu className="h-5 w-5" />
          </button>
        </div>

        {/* Header */}
        <div className="mb-5 flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-soft-blush text-muted-rose">
              <Users className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h1 className="font-serif text-2xl font-bold text-matte-black">Friends</h1>
              <p className="mt-0.5 text-sm text-slate-gray">
                Add friends, respond to requests, and message the people in your circle.
              </p>
            </div>
          </div>
        </div>

        {authLoading || (loading && user) ? (
          <div className="space-y-6">
            {[...Array(2)].map((_, i) => (
              <div
                key={i}
                className="animate-pulse space-y-4 rounded-2xl border border-hairline-gray bg-white p-5"
              >
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded-full bg-alabaster" />
                  <div className="flex-1 space-y-2">
                    <div className="h-4 w-24 rounded bg-alabaster" />
                    <div className="h-3 w-16 rounded bg-alabaster" />
                  </div>
                </div>
                <div className="h-5 w-3/4 rounded bg-alabaster" />
              </div>
            ))}
          </div>
        ) : !user ? (
          <div className="rounded-2xl border-2 border-dashed border-brand-line bg-white p-12 text-center shadow-sm">
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-brand-soft text-brand">
              <Users className="h-7 w-7" />
            </div>
            <p className="font-serif text-xl font-semibold text-matte-black">
              Sign in to manage your friends
            </p>
            <p className="mx-auto mt-2 max-w-sm text-sm text-slate-gray">
              Add friends, respond to requests, and message the people in your circle.
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
              <Button
                onClick={() => void navigate({ to: "/login" })}
                className="gap-2 bg-brand text-white hover:bg-brand-hover"
              >
                Sign in
              </Button>
              <Button
                variant="outline"
                onClick={() => void navigate({ to: "/feed" })}
                className="gap-2 border-line hover:bg-brand-soft hover:text-brand"
              >
                Browse the feed
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-5">
            {/* Tabs */}
            <div className="flex gap-1 rounded-xl border border-line bg-white p-1 shadow-sm">
              {tabs.map((tab) => {
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium transition-all duration-150 ease-out ${
                      active
                        ? "bg-brand text-white shadow-sm"
                        : "text-slate-gray hover:bg-brand-soft hover:text-brand"
                    }`}
                  >
                    {tab.label}
                    {typeof tab.count === "number" && tab.count > 0 && (
                      <span
                        className={`flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[10px] font-semibold ${
                          active
                            ? "bg-white/20 text-white"
                            : tab.alert
                              ? "bg-brand text-white"
                              : "bg-brand-soft text-brand"
                        }`}
                      >
                        {tab.count > 99 ? "99+" : tab.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* My Friends */}
            {activeTab === "friends" && (
              <section className="space-y-2">
                {friends.length === 0 && (
                  <div className="rounded-2xl border border-dashed border-brand-line bg-white p-8 text-center shadow-sm">
                    <p className="text-sm text-slate-gray">
                      No friends yet. Find someone in Discover and send a request.
                    </p>
                    <Button
                      size="sm"
                      onClick={() => setActiveTab("discover")}
                      className="mt-4 gap-2 bg-brand text-white hover:bg-brand-hover"
                    >
                      <UserPlus className="h-4 w-4" />
                      Find friends
                    </Button>
                  </div>
                )}
                <ul className="space-y-2">
                  {friends.map((row) => {
                    const otherId = me ? otherUserId(row, me) : row.friend_id;
                    const profile = profileById.get(otherId);
                    if (!profile) return null;
                    const unread = unreadByUser[otherId] ?? 0;
                    return renderProfileRow(
                      profile,
                      <div className="flex items-center gap-1.5">
                        <Button
                          asChild
                          size="sm"
                          variant="outline"
                          className="gap-1.5 border-brand-line text-brand hover:bg-brand-soft hover:text-brand"
                        >
                          <Link
                            to="/messages/$userId"
                            params={{ userId: otherId }}
                            aria-label={`Message ${displayNameOf(profile)}`}
                          >
                            <MessageCircle className="h-3.5 w-3.5" />
                            Message
                            {unread > 0 && (
                              <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-muted-rose px-1 text-[9px] font-semibold text-white">
                                {unread > 9 ? "9+" : unread}
                              </span>
                            )}
                          </Link>
                        </Button>
                        <button
                          type="button"
                          onClick={() =>
                            void runAction(
                              `remove-${row.id}`,
                              () => removeFriendship(row.id),
                              "Removed from friends",
                            )
                          }
                          disabled={actionKey === `remove-${row.id}`}
                          aria-label={`Remove ${displayNameOf(profile)} from friends`}
                          title="Remove friend"
                          className="flex h-8 w-8 items-center justify-center rounded-md text-slate-gray transition-colors hover:bg-brand-soft hover:text-brand disabled:opacity-50"
                        >
                          <UserMinus className="h-4 w-4" />
                        </button>
                      </div>,
                    );
                  })}
                </ul>
              </section>
            )}

            {/* Requests */}
            {activeTab === "requests" && (
              <section className="space-y-5">
                {incomingRequests.length === 0 && outgoingPending.length === 0 && (
                  <div className="rounded-2xl border border-dashed border-brand-line bg-white p-8 text-center shadow-sm">
                    <p className="text-sm text-slate-gray">No pending friend requests right now.</p>
                  </div>
                )}

                {incomingRequests.length > 0 && (
                  <div>
                    <h2 className="mb-3 font-serif text-lg font-semibold text-matte-black">
                      Incoming requests
                    </h2>
                    <ul className="space-y-2">
                      {incomingRequests.map((row) => {
                        const profile = profileById.get(row.user_id);
                        if (!profile) return null;
                        return renderProfileRow(
                          profile,
                          <div className="flex shrink-0 gap-2">
                            <Button
                              size="sm"
                              className="gap-1.5 bg-brand text-white hover:bg-brand-hover"
                              disabled={actionKey === `respond-${row.id}`}
                              onClick={() =>
                                void runAction(
                                  `respond-${row.id}`,
                                  () => respondToFriendRequest(row.id, "accepted"),
                                  "Friend request accepted",
                                )
                              }
                            >
                              <UserCheck className="h-3.5 w-3.5" />
                              Accept
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              className="border-hairline-gray hover:bg-soft-blush"
                              disabled={actionKey === `respond-${row.id}`}
                              onClick={() =>
                                void runAction(
                                  `respond-${row.id}`,
                                  () => respondToFriendRequest(row.id, "rejected"),
                                  "Friend request declined",
                                )
                              }
                            >
                              Decline
                            </Button>
                          </div>,
                        );
                      })}
                    </ul>
                  </div>
                )}

                {outgoingPending.length > 0 && (
                  <div>
                    <h2 className="mb-3 font-serif text-lg font-semibold text-matte-black">
                      Sent requests
                    </h2>
                    <ul className="space-y-2">
                      {outgoingPending.map((row) => {
                        const profile = profileById.get(row.friend_id);
                        if (!profile) return null;
                        return renderProfileRow(
                          profile,
                          <div className="flex shrink-0 items-center gap-2">
                            <span className="flex items-center gap-1 text-xs font-medium text-slate-gray">
                              <Clock className="h-3.5 w-3.5" />
                              Pending
                            </span>
                            <Button
                              size="sm"
                              variant="outline"
                              className="border-hairline-gray hover:bg-soft-blush"
                              disabled={actionKey === `cancel-${row.id}`}
                              onClick={() =>
                                void runAction(
                                  `cancel-${row.id}`,
                                  () => removeFriendship(row.id),
                                  "Friend request cancelled",
                                )
                              }
                            >
                              Cancel
                            </Button>
                          </div>,
                        );
                      })}
                    </ul>
                  </div>
                )}
              </section>
            )}

            {/* Discover */}
            {activeTab === "discover" && (
              <section>
                <div className="relative mb-3">
                  <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-gray" />
                  <Input
                    value={searchTerm}
                    onChange={(event) => setSearchTerm(event.target.value)}
                    placeholder="Search people by name or username"
                    aria-label="Search people"
                    className="border-line bg-white pl-9 focus:border-brand focus:ring-brand-soft"
                  />
                </div>
                <ul className="space-y-2">
                  {visibleProfiles.length === 0 && (
                    <li className="rounded-xl border border-line bg-white p-6 text-center text-sm text-slate-gray shadow-sm">
                      No people match your search.
                    </li>
                  )}
                  {visibleProfiles.map((profile) =>
                    renderProfileRow(
                      profile,
                      <Button
                        size="sm"
                        className="gap-1.5 bg-brand text-white hover:bg-brand-hover"
                        disabled={actionKey === `add-${profile.id}`}
                        onClick={() =>
                          void runAction(
                            `add-${profile.id}`,
                            () => sendFriendRequest(user.id, profile.id),
                            "Friend request sent",
                          )
                        }
                      >
                        <UserPlus className="h-3.5 w-3.5" />
                        Add Friend
                      </Button>,
                    ),
                  )}
                </ul>
              </section>
            )}
          </div>
        )}
      </main>

      {/* Mobile Menu Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="absolute inset-0 bg-matte-black/40 backdrop-blur-sm"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="absolute right-0 top-0 flex h-full w-72 max-w-[80%] flex-col border-l border-line bg-white p-5 shadow-xl">
            <div className="mb-6 flex items-center justify-between">
              <span className="font-serif text-xl font-bold text-matte-black">
                Savvy<span className="text-muted-rose">Scroll</span>
              </span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close menu"
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-line text-charcoal transition-colors hover:bg-brand-soft"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="mb-6 flex flex-col gap-1">
              {NAV_ITEMS.map((item) => (
                <Link
                  key={item.label}
                  to={item.to}
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-left text-[15px] font-medium transition-all duration-150 ease-out hover:bg-brand-soft hover:text-brand"
                >
                  <item.icon className="h-5 w-5 shrink-0" />
                  {item.label}
                  {item.to === "/messages" && unreadBadge}
                </Link>
              ))}
            </nav>
          </div>
        </div>
      )}
    </div>
  );
}
