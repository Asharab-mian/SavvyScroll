import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import {
  DM_READ_EVENT,
  countUnreadBySender,
  getReadMarkers,
  setReadMarker,
  totalUnread,
  type MessageRow,
  type ReadMarkers,
} from "@/lib/dm";

interface UseUnreadMessagesResult {
  /** Unread message count keyed by the sender (the conversation peer). */
  unreadByUser: Record<string, number>;
  totalUnread: number;
  /** Mark every message from `peerId` up to `timestamp` as read. */
  markConversationRead: (peerId: string, timestamp: number) => void;
}

/**
 * Loads incoming messages for the signed-in user, keeps them in sync through
 * Supabase Realtime, and derives unread counts from the local read markers.
 * Any component that calls `markConversationRead` updates every listener.
 */
export function useUnreadMessages(): UseUnreadMessagesResult {
  const { user } = useAuth();
  const [incoming, setIncoming] = useState<MessageRow[]>([]);
  const [markers, setMarkers] = useState<ReadMarkers>(() => getReadMarkers());

  const refreshMarkers = useCallback(() => {
    setMarkers(getReadMarkers());
  }, []);

  useEffect(() => {
    if (!user?.id) {
      setIncoming([]);
      return;
    }

    let cancelled = false;
    const userId = user.id;

    setMarkers(getReadMarkers());

    void (async () => {
      const { data, error } = await supabase
        .from("messages")
        .select("id, sender_id, receiver_id, created_at")
        .eq("receiver_id", userId)
        .order("created_at", { ascending: false })
        .limit(500);

      if (cancelled) return;
      if (error) {
        console.warn("[dm] Could not load unread messages:", error.message);
        return;
      }
      setIncoming((data ?? []) as MessageRow[]);
    })();

    const channel = supabase
      .channel(`unread-messages-${userId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "messages",
          filter: `receiver_id=eq.${userId}`,
        },
        (payload) => {
          const row = payload.new as MessageRow;
          setIncoming((previous) =>
            previous.some((message) => message.id === row.id) ? previous : [...previous, row],
          );
        },
      )
      .subscribe();

    window.addEventListener(DM_READ_EVENT, refreshMarkers);
    window.addEventListener("storage", refreshMarkers);

    return () => {
      cancelled = true;
      window.removeEventListener(DM_READ_EVENT, refreshMarkers);
      window.removeEventListener("storage", refreshMarkers);
      void supabase.removeChannel(channel);
    };
  }, [user?.id, refreshMarkers]);

  const unreadByUser = useMemo(() => countUnreadBySender(incoming, markers), [incoming, markers]);

  const markConversationRead = useCallback((peerId: string, timestamp: number) => {
    setReadMarker(peerId, timestamp);
    setMarkers(getReadMarkers());
  }, []);

  return {
    unreadByUser,
    totalUnread: totalUnread(unreadByUser),
    markConversationRead,
  };
}
