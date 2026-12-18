import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowLeft, Loader2, MessageCircle, RefreshCw, Search, Users } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Logo } from "@/components/Logo";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useUnreadMessages } from "@/hooks/useUnreadMessages";
import { formatConversationTime } from "@/lib/dm";
import { repairText } from "@/lib/text";

interface PeerProfile {
  id: string;
  username: string | null;
  full_name: string | null;
  display_name: string | null;
  avatar_url: string | null;
}

interface ChatMessage {
  id: string;
  sender_id: string;
  receiver_id: string;
  content: string;
  created_at: string | null;
}

export const Route = createFileRoute("/messages/")({
  component: MessagesInboxPage,
  head: () => ({
    meta: [
      { title: "Messages — SavvyScroll" },
      {
        name: "description",
        content: "Your SavvyScroll direct messages and study conversations.",
      },
    ],
  }),
});

function nameOf(peer: PeerProfile | null) {
  return repairText(peer?.full_name || peer?.display_name || peer?.username || "Learner");
}

function initialsOf(name: string) {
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

function MessagesInboxPage() {
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();
  const { unreadByUser, totalUnread } = useUnreadMessages();

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [peers, setPeers] = useState<Record<string, PeerProfile>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!authLoading && !user) {
      void navigate({ to: "/", replace: true });
    }
  }, [authLoading, user, navigate]);

  const load = useCallback(
    async (silent = false) => {
      if (!user?.id) return;
      if (!silent) setLoading(true);
      setError(null);

      const me = user.id;
      const { data, error: messagesError } = await supabase
        .from("messages")
        .select("id, sender_id, receiver_id, content, created_at")
        .or(`sender_id.eq.${me},receiver_id.eq.${me}`)
        .order("created_at", { ascending: false })
        .limit(300);

      if (messagesError) {
        console.error("Inbox load error:", messagesError);
        setError("We couldn't load your conversations.");
        setLoading(false);
        return;
      }

      const rows = (data ?? []) as ChatMessage[];
      setMessages(rows);

      const peerIds = Array.from(
        new Set(
          rows
            .map((row) => (row.sender_id === me ? row.receiver_id : row.sender_id))
            .filter(Boolean),
        ),
      );

      if (peerIds.length > 0) {
        const { data: profileRows, error: profilesError } = await supabase
          .from("profiles")
          .select("id, username, full_name, display_name, avatar_url")
          .in("id", peerIds);

        if (!profilesError) {
          const map: Record<string, PeerProfile> = {};
          for (const profile of (profileRows ?? []) as PeerProfile[]) {
            map[profile.id] = profile;
          }
          setPeers(map);
        }
      } else {
        setPeers({});
      }

      setLoading(false);
    },
    [user?.id],
  );

  useEffect(() => {
    if (authLoading || !user?.id) return;
    void load();
  }, [authLoading, user?.id, load, reloadKey]);

  // Live updates: new messages (in either direction) refresh the inbox.
  useEffect(() => {
    if (!user?.id) return;
    const me = user.id;
    let refreshTimer: number | undefined;

    const scheduleRefresh = () => {
      window.clearTimeout(refreshTimer);
      refreshTimer = window.setTimeout(() => void load(true), 150);
    };

    const channel = supabase
      .channel(`inbox-${me}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "messages", filter: `receiver_id=eq.${me}` },
        scheduleRefresh,
      )
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "messages", filter: `sender_id=eq.${me}` },
        scheduleRefresh,
      )
      .subscribe();

    return () => {
      window.clearTimeout(refreshTimer);
      void supabase.removeChannel(channel);
    };
  }, [user?.id, load]);

  const conversations = useMemo(() => {
    if (!user?.id) return [];
    const latestByPeer = new Map<string, ChatMessage>();
    for (const message of messages) {
      const peerId = message.sender_id === user.id ? message.receiver_id : message.sender_id;
      if (!peerId || latestByPeer.has(peerId)) continue;
      latestByPeer.set(peerId, message);
    }

    return Array.from(latestByPeer.entries())
      .map(([peerId, lastMessage]) => ({
        peerId,
        lastMessage,
        peer: peers[peerId] ?? null,
        unread: unreadByUser[peerId] ?? 0,
      }))
      .sort((a, b) => {
        const aTime = a.lastMessage.created_at ? Date.parse(a.lastMessage.created_at) : 0;
        const bTime = b.lastMessage.created_at ? Date.parse(b.lastMessage.created_at) : 0;
        return bTime - aTime;
      });
  }, [messages, peers, unreadByUser, user?.id]);

  const searchTokens = searchTerm.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const visibleConversations = conversations.filter((conversation) => {
    if (searchTokens.length === 0) return true;
    const haystack = [
      nameOf(conversation.peer),
      conversation.peer?.username ?? "",
      conversation.lastMessage.content ?? "",
    ]
      .join(" ")
      .toLowerCase();
    return searchTokens.every((token) => haystack.includes(token));
  });

  if (authLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas">
        <Loader2 className="h-6 w-6 animate-spin text-muted-rose" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-canvas font-sans text-ink">
      <header className="border-b border-line bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex h-16 w-full max-w-3xl items-center gap-3 px-4 sm:px-6">
          <Link
            to="/feed"
            className="rounded-lg p-1.5 text-charcoal transition-colors hover:bg-brand-soft hover:text-brand"
            aria-label="Back to feed"
          >
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <Link to="/feed" className="flex items-center gap-2.5">
            <Logo size={28} className="shrink-0" />
            <span className="font-serif text-lg font-bold text-matte-black">
              Savvy<span className="text-muted-rose">Scroll</span>
            </span>
          </Link>
          <span className="ml-auto flex items-center gap-2 text-sm text-slate-gray">
            <MessageCircle className="h-4 w-4 text-muted-rose" />
            {totalUnread > 0 ? `${totalUnread} unread` : "All caught up"}
          </span>
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl px-4 py-6 sm:px-6">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="font-serif text-2xl font-bold text-matte-black">Messages</h1>
            <p className="mt-0.5 text-sm text-slate-gray">Your one-to-one study conversations.</p>
          </div>
          <Button
            asChild
            variant="outline"
            size="sm"
            className="gap-2 border-brand-line text-brand hover:bg-brand-soft hover:text-brand"
          >
            <Link to="/friends">
              <Users className="h-4 w-4" />
              Find friends
            </Link>
          </Button>
        </div>

        <div className="relative mb-4">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-gray" />
          <Input
            value={searchTerm}
            onChange={(event) => setSearchTerm(event.target.value)}
            placeholder="Search conversations"
            aria-label="Search conversations"
            className="border-line bg-white pl-9 shadow-sm focus:border-brand focus:ring-brand-soft"
          />
        </div>

        {loading ? (
          <div className="space-y-2">
            {[...Array(4)].map((_, index) => (
              <div
                key={index}
                className="flex animate-pulse items-center gap-3 rounded-xl border border-line bg-white p-4 shadow-sm"
              >
                <div className="h-11 w-11 rounded-full bg-alabaster" />
                <div className="flex-1 space-y-2">
                  <div className="h-4 w-32 rounded bg-alabaster" />
                  <div className="h-3 w-48 rounded bg-alabaster" />
                </div>
              </div>
            ))}
          </div>
        ) : error ? (
          <div className="rounded-2xl border border-line bg-white p-10 text-center shadow-sm">
            <p className="text-sm text-slate-gray">{error}</p>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setReloadKey((value) => value + 1)}
              className="mt-3 gap-2 border-brand-line text-brand hover:bg-brand-soft hover:text-brand"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Try again
            </Button>
          </div>
        ) : visibleConversations.length === 0 ? (
          <div className="rounded-2xl border-2 border-dashed border-brand-line bg-white p-12 text-center shadow-sm">
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-brand-soft text-brand">
              <MessageCircle className="h-7 w-7" />
            </div>
            <p className="font-serif text-xl font-semibold text-matte-black">
              {conversations.length === 0 ? "No conversations yet" : "No conversations match"}
            </p>
            <p className="mx-auto mt-2 max-w-sm text-sm text-slate-gray">
              {conversations.length === 0
                ? "Open a learner's profile or pick someone from the online sidebar to start a study chat."
                : "Try a different name or keyword."}
            </p>
            {conversations.length === 0 && (
              <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
                <Button asChild className="gap-2 bg-brand text-white hover:bg-brand-hover">
                  <Link to="/friends">Find friends</Link>
                </Button>
                <Button
                  asChild
                  variant="outline"
                  className="gap-2 border-line hover:bg-brand-soft hover:text-brand"
                >
                  <Link to="/feed">Browse the feed</Link>
                </Button>
              </div>
            )}
          </div>
        ) : (
          <ul className="space-y-2">
            {visibleConversations.map(({ peerId, peer, lastMessage, unread }) => {
              const name = nameOf(peer);
              const mine = lastMessage.sender_id === user?.id;
              return (
                <li key={peerId}>
                  <Link
                    to="/messages/$userId"
                    params={{ userId: peerId }}
                    className={`flex items-center gap-3 rounded-xl border bg-white p-4 shadow-sm transition-all duration-200 ease-out hover:border-brand-line hover:shadow-md ${
                      unread > 0 ? "border-brand-line" : "border-line"
                    }`}
                  >
                    <Avatar className="h-11 w-11 shrink-0">
                      <AvatarImage
                        src={peer?.avatar_url ?? undefined}
                        alt={name}
                        className="object-cover"
                      />
                      <AvatarFallback className="bg-brand-soft text-sm font-bold text-brand">
                        {initialsOf(name)}
                      </AvatarFallback>
                    </Avatar>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <span
                          className={`truncate text-sm ${
                            unread > 0
                              ? "font-bold text-matte-black"
                              : "font-semibold text-matte-black"
                          }`}
                        >
                          {name}
                        </span>
                        <span className="shrink-0 text-[11px] text-slate-gray">
                          {formatConversationTime(lastMessage.created_at)}
                        </span>
                      </div>
                      <div className="mt-0.5 flex items-center gap-2">
                        <p
                          className={`min-w-0 flex-1 truncate text-sm ${
                            unread > 0 ? "font-medium text-charcoal" : "text-slate-gray"
                          }`}
                        >
                          {mine ? "You: " : ""}
                          {repairText(lastMessage.content)}
                        </p>
                        {unread > 0 && (
                          <span
                            className="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-brand px-1.5 text-[10px] font-semibold text-white"
                            aria-label={`${unread} unread ${unread === 1 ? "message" : "messages"}`}
                          >
                            {unread > 9 ? "9+" : unread}
                          </span>
                        )}
                      </div>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </main>
    </div>
  );
}
