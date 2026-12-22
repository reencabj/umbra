import {
  createContext,
  createElement,
  useContext,
  useCallback,
  useEffect,
  useState,
  useRef,
} from "react";
import type { ReactNode } from "react";
import { db, rpc } from "./supabase";
import { useApp } from "../state";
import type { ChatInbox } from "./types";
import { useStaffSound, silentSound } from "./use-staff-sound";
import type { StaffSoundState } from "./use-staff-sound";

interface InboxState {
  inbox: ChatInbox[];
  error: string;
  loading: boolean;
  refresh: () => Promise<void>;
  unread: number;
  sound: StaffSoundState;
}
const empty: InboxState = {
  inbox: [],
  error: "",
  loading: false,
  refresh: async () => undefined,
  unread: 0,
  sound: silentSound,
};
const Context = createContext<InboxState>(empty);
function useInboxStore() {
  const sound = useStaffSound();
  const { session, profile, data, clientData, reload } = useApp();
  const enabled = !!session && !!profile && !!(data || clientData);
  const [inbox, setInbox] = useState<ChatInbox[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const activity = useRef<Record<string, string | null> | null>(null);
  const userId = session?.user.id;
  const currentUser = useRef(userId);
  currentUser.current = userId;
  const refresh = useCallback(
    async (forceOrders = false) => {
      if (!userId || !enabled) {
        setInbox([]);
        return;
      }
      try {
        const next = await rpc<ChatInbox[]>("chat_inbox");
        if (currentUser.current !== userId) return;
        const previous = activity.current;
        const changed =
          !!previous &&
          next.some(
            (c) =>
              (c.order_activity_at || null) !==
              (previous[c.organization_id] || null),
          );
        activity.current = Object.fromEntries(
          next.map((c) => [c.organization_id, c.order_activity_at || null]),
        );
        setInbox(next);
        setError("");
        if (forceOrders || changed) void reload();
      } catch {
        if (currentUser.current === userId)
          setError("No se pudo actualizar el chat.");
      } finally {
        if (currentUser.current === userId) setLoading(false);
      }
    },
    [userId, enabled, reload],
  );
  useEffect(() => {
    setInbox([]);
    setError("");
    activity.current = null;
    setLoading(enabled);
    if (!userId || !enabled) return;
    void refresh();
    const timer = setInterval(() => void refresh(), 15000);
    const visible = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    document.addEventListener("visibilitychange", visible);
    const channel = db
      .channel("inbox-" + userId + "-" + crypto.randomUUID())
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "conversation_messages" },
        (payload) => {
          sound.notify(payload);
          void refresh("kind" in payload.new && payload.new.kind === "order");
        },
      )
      .subscribe((status) => {
        if (status === "SUBSCRIBED") void refresh();
      });
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", visible);
      void db.removeChannel(channel);
    };
  }, [refresh, userId, enabled, sound.notify]);
  return {
    inbox,
    error,
    loading,
    refresh,
    unread: inbox.reduce((sum, c) => sum + c.unread, 0),
    sound,
  };
}
export function ChatInboxProvider({ children }: { children: ReactNode }) {
  const value = useInboxStore();
  return createElement(Context.Provider, { value }, children);
}
export function useChatInbox(enabled = true) {
  const value = useContext(Context);
  return enabled ? value : empty;
}
