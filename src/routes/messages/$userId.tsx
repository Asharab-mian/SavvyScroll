import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, Loader2, MessageCircle, RefreshCw, Send, UserRound } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import {
  formatClockTime,
  formatDayLabel,
  isNearBottom,
  isSameDay,
  mergeMessage,
  setReadMarker,
} from "@/lib/dm";
import { ProfileMessage } from "@/components/profile";
import { repairText } from "@/lib/text";
import { toast } from "sonner";

interface PeerProfile {
  id: string;
  username: string | null;
  full_name: string | null;
  display_name: string | null;
  avatar_url: string | null;
  last_seen: string | null;
}

interface ChatMessage {
  id: string;
  sender_id: string;
  receiver_id: string;
  content: string;
  created_at: string | null;
}

const ONLINE_WINDOW_MS = 10 * 60 * 1000;
const MAX_MESSAGE_LENGTH = 2000;

export const Route = createFileRoute("/messages/$userId")({
  component: MessagesPage,
  head: () => ({
    meta: [{ title: "Study Chat — SavvyScroll" }],
  }),
});

function peerName(peer: PeerProfile | null) {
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

function MessagesPage() {
  const { userId } = Route.useParams();
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();

  const [peer, setPeer] = useState<PeerProfile | null>(null);
  const [peerLoading, setPeerLoading] = useState(true);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  const scrollRef = useRef<HTMLDivElement>(null);
  const stickToBottomRef = useRef(true);

  useEffect(() => {
    if (!authLoading && !user) {
      void navigate({ to: "/", replace: true });
    }
  }, [authLoading, user, navigate]);

  // Load peer profile.
  useEffect(() => {
    let cancelled = false;
    setPeerLoading(true);

    void (async () => {
      const { data, error: peerError } = await supabase
        .from("profiles")
        .select("id, username, full_name, display_name, avatar_url, last_seen")
        .eq("id", userId)
        .maybeSingle();

      if (cancelled) return;
      if (peerError) {
        console.error("Peer load error:", peerError);
      }
      setPeer((data as PeerProfile | null) ?? null);
      setPeerLoading(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [userId]);

  // Load conversation history.
  useEffect(() => {
    if (authLoading || !user) return;
    let cancelled = false;

    const loadConversation = async () => {
      setLoading(true);
      setError(null);

      const me = user.id;
      const { data, error: conversationError } = await supabase
        .from("messages")
        .select("id, sender_id, receiver_id, content, created_at")
        .or(
          `and(sender_id.eq.${me},receiver_id.eq.${userId}),and(sender_id.eq.${userId},receiver_id.eq.${me})`,
        )
        .order("created_at", { ascending: false })
        .limit(500);

      if (cancelled) return;

      if (conversationError) {
        console.error("Conversation load error:", conversationError);
        setError("We couldn't load this conversation.");
        setMessages([]);
      } else {
        // The query fetches the newest 500 messages; display them oldest-first.
        setMessages(((data ?? []) as ChatMessage[]).slice().reverse());
        stickToBottomRef.current = true;
      }
      setLoading(false);
    };

    void loadConversation();
    return () => {
      cancelled = true;
    };
  }, [authLoading, user, userId, reloadKey]);

  // Live incoming and outgoing messages for this conversation.
  useEffect(() => {
    if (!user) return;

    const channel = supabase
      .channel(`chat-${[user.id, userId].sort().join("-")}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "messages",
          filter: `receiver_id=eq.${user.id}`,
        },
        (payload) => {
          const row = payload.new as ChatMessage;
          if (row.sender_id !== userId) return;
          setMessages((prev) => mergeMessage(prev, row));
        },
      )
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "messages", filter: `sender_id=eq.${user.id}` },
        (payload) => {
          const row = payload.new as ChatMessage;
          if (row.receiver_id !== userId) return;
          setMessages((prev) => mergeMessage(prev, row));
        },
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [user, userId]);

  useEffect(() => {
    if (messages.length === 0) return;
    if (!stickToBottomRef.current) return;
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages.length]);

  // Mark the conversation as read so unread indicators everywhere update.
  useEffect(() => {
    if (!userId || messages.length === 0) return;
    let max: number | null = null;
    for (const message of messages) {
      if (!message.created_at) continue;
      const timestamp = new Date(message.created_at).getTime();
      if (max === null || timestamp > max) max = timestamp;
    }
    if (max !== null) setReadMarker(userId, max);
  }, [messages, userId]);

  const handleSend = useCallback(
    async (event: React.FormEvent) => {
      event.preventDefault();
      const content = draft.trim();
      if (!content || !user || sending) return;

      setSending(true);
      stickToBottomRef.current = true;
      try {
        const { data, error: sendError } = await supabase
          .from("messages")
          .insert({ sender_id: user.id, receiver_id: userId, content })
          .select("id, sender_id, receiver_id, content, created_at")
          .single();

        if (sendError) throw sendError;

        if (data) {
          setMessages((prev) => mergeMessage(prev, data as ChatMessage));
        }
        setDraft("");
      } catch (sendError) {
        console.error("Send message error:", sendError);
        const code =
          typeof sendError === "object" && sendError && "code" in sendError
            ? String((sendError as { code?: string }).code)
            : "";
        toast.error(
          code === "42501"
            ? "You don't have permission to send this message."
            : "Couldn't send your message. Please try again.",
        );
      } finally {
        setSending(false);
      }
    },
    [draft, sending, user, userId],
  );

  if (authLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas">
        <Loader2 className="h-6 w-6 animate-spin text-muted-rose" />
      </div>
    );
  }

  if (user && user.id === userId) {
    return (
      <div className="min-h-screen bg-canvas">
        <ProfileMessage
          icon={<UserRound className="h-8 w-8" />}
          title="This is you"
          description="Open a learner's profile or pick someone from the sidebar to start a conversation."
        >
          <Button asChild className="bg-brand text-white hover:bg-brand-hover">
            <Link to="/messages">Back to messages</Link>
          </Button>
        </ProfileMessage>
      </div>
    );
  }

  if (peerLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas">
        <Loader2 className="h-6 w-6 animate-spin text-muted-rose" />
      </div>
    );
  }

  if (!peer) {
    return (
      <div className="min-h-screen bg-canvas">
        <ProfileMessage
          icon={<MessageCircle className="h-8 w-8" />}
          title="Conversation unavailable"
          description="We couldn't find this learner. They may have left SavvyScroll."
        >
          <Button asChild className="bg-brand text-white hover:bg-brand-hover">
            <Link to="/messages">Back to messages</Link>
          </Button>
        </ProfileMessage>
      </div>
    );
  }

  const name = peerName(peer);
  const initials = initialsOf(name);
  const online = peer.last_seen
    ? Date.now() - new Date(peer.last_seen).getTime() < ONLINE_WINDOW_MS
    : false;

  return (
    <div className="flex h-screen flex-col bg-canvas">
      {/* Header */}
      <header className="z-20 shrink-0 border-b border-line bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex h-16 w-full max-w-3xl items-center gap-3 px-4 sm:px-6">
          <Link
            to="/messages"
            className="rounded-lg p-1.5 text-charcoal transition-colors hover:bg-brand-soft hover:text-brand"
            aria-label="Back to messages"
          >
            <ArrowLeft className="h-5 w-5" />
          </Link>

          {peer.username ? (
            <Link
              to="/profile/$username"
              params={{ username: peer.username }}
              className="flex min-w-0 flex-1 items-center gap-3 rounded-lg p-1 transition-colors hover:bg-brand-soft/40"
            >
              <PeerHeaderContent peer={peer} name={name} initials={initials} online={online} />
            </Link>
          ) : (
            <div className="flex min-w-0 flex-1 items-center gap-3 p-1">
              <PeerHeaderContent peer={peer} name={name} initials={initials} online={online} />
            </div>
          )}
        </div>
      </header>

      {/* Messages */}
      <div
        ref={scrollRef}
        onScroll={() => {
          stickToBottomRef.current = isNearBottom(scrollRef.current);
        }}
        className="min-h-0 flex-1 overflow-y-auto bg-canvas"
      >
        <div className="mx-auto w-full max-w-3xl px-4 py-6 sm:px-6">
          {loading ? (
            <div className="flex justify-center py-10">
              <Loader2 className="h-5 w-5 animate-spin text-muted-rose" />
            </div>
          ) : error ? (
            <div className="py-10 text-center">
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
          ) : messages.length === 0 ? (
            <div className="mx-auto max-w-sm rounded-2xl border border-dashed border-brand-line bg-white px-6 py-10 text-center shadow-sm">
              <MessageCircle className="mx-auto mb-3 h-7 w-7 text-brand" />
              <p className="font-serif text-lg font-semibold text-matte-black">
                Start a study chat
              </p>
              <p className="mt-1 text-sm text-slate-gray">
                Ask {name.split(" ")[0]} what they&apos;re studying, swap notes, or plan a focus
                session.
              </p>
            </div>
          ) : (
            <ul className="space-y-3">
              {messages.map((message, index) => {
                const mine = message.sender_id === user?.id;
                const senderName = mine ? "You" : name;
                const previous = index > 0 ? messages[index - 1] : null;
                const showDay =
                  !previous?.created_at ||
                  !message.created_at ||
                  !isSameDay(previous.created_at, message.created_at);

                return (
                  <li key={message.id}>
                    {showDay && message.created_at && (
                      <div className="my-4 flex items-center gap-3">
                        <span className="h-px flex-1 bg-line" />
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-gray">
                          {formatDayLabel(message.created_at)}
                        </span>
                        <span className="h-px flex-1 bg-line" />
                      </div>
                    )}
                    <div className={mine ? "flex justify-end" : "flex justify-start"}>
                      <div
                        className={
                          mine
                            ? "max-w-[80%] rounded-2xl rounded-br-sm border border-brand-line bg-brand-soft px-4 py-2.5 text-sm text-ink shadow-sm"
                            : "max-w-[80%] rounded-2xl rounded-bl-sm border border-line bg-white px-4 py-2.5 text-sm text-ink shadow-sm"
                        }
                      >
                        <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-brand">
                          {senderName}
                        </p>
                        <p className="whitespace-pre-wrap break-words leading-relaxed">
                          {repairText(message.content)}
                        </p>
                        <p className="mt-1 text-right text-[10px] text-slate-gray">
                          {formatClockTime(message.created_at)}
                        </p>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>

      {/* Composer */}
      <div className="shrink-0 border-t border-line bg-white/95 backdrop-blur-sm">
        <form
          onSubmit={handleSend}
          className="mx-auto flex w-full max-w-3xl items-center gap-2 px-4 py-3 sm:px-6"
        >
          <Input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Write a study message..."
            maxLength={MAX_MESSAGE_LENGTH}
            aria-label="Message"
            className="border-line bg-white focus:border-brand focus:ring-brand-soft"
          />
          <Button
            type="submit"
            disabled={!draft.trim() || sending}
            className="shrink-0 gap-2 bg-brand text-white hover:bg-brand-hover"
          >
            {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            Send
          </Button>
        </form>
      </div>
    </div>
  );
}

function PeerHeaderContent({
  peer,
  name,
  initials,
  online,
}: {
  peer: PeerProfile;
  name: string;
  initials: string;
  online: boolean;
}) {
  return (
    <>
      <div className="relative shrink-0">
        <Avatar className="h-10 w-10 border border-brand-line">
          <AvatarImage src={peer.avatar_url ?? undefined} alt={name} className="object-cover" />
          <AvatarFallback className="bg-brand-soft text-sm font-bold text-brand">
            {initials}
          </AvatarFallback>
        </Avatar>
        {online && (
          <span
            className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full border-2 border-white bg-muted-rose"
            title="Online now"
          />
        )}
      </div>

      <div className="min-w-0">
        <p className="truncate font-semibold text-matte-black">{name}</p>
        <p className="truncate text-xs text-slate-gray">
          {online ? "Online" : peer.username ? `@${peer.username}` : "Study chat"}
        </p>
      </div>
    </>
  );
}
