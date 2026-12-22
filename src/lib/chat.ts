import { useCallback, useEffect, useState, useRef } from "react";
import { db, rpc } from "./supabase";
import { useApp } from "../state";
import type { ChatInbox } from "./types";

export function useChatInbox(enabled = true) {
  const { session } = useApp();
  const [inbox, setInbox] = useState<ChatInbox[]>([]);
  const [error, setError] = useState("");
  const userId = session?.user.id;
  const currentUser = useRef(userId);
  currentUser.current = userId;
  const refresh = useCallback(async () => {
    if (!userId || !enabled) {
      setInbox([]);
      return;
    }
    try {
      const next = await rpc<ChatInbox[]>("chat_inbox");
      if (currentUser.current !== userId) return;
      setInbox(next);
      setError("");
    } catch {
      setError("No se pudo actualizar el chat.");
    }
  }, [userId, enabled]);
  useEffect(() => {
    setInbox([]);
    if (!userId || !enabled) return;
    void refresh();
    const timer = setInterval(() => void refresh(), 15000);
    const channel = db
      .channel("inbox-" + userId + "-" + crypto.randomUUID())
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "conversation_messages" },
        () => void refresh(),
      )
      .subscribe();
    return () => {
      clearInterval(timer);
      void db.removeChannel(channel);
    };
  }, [refresh, userId, enabled]);
  return {
    inbox,
    error,
    refresh,
    unread: inbox.reduce((sum, c) => sum + c.unread, 0),
  };
}
