import { useState, useEffect, useRef } from "react";
import { Send, RefreshCw } from "lucide-react";
import { formatInTimeZone } from "date-fns-tz";
import { db, rpc } from "../lib/supabase";
import type { ChatMessage } from "../lib/types";
import { useApp } from "../state";
import { errorMessage } from "./ui";
import { TZ } from "../lib/domain";

export default function ChatThread({
  organizationId,
  onRead,
}: {
  organizationId: string;
  onRead?: () => void;
}) {
  const { session } = useApp();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [more, setMore] = useState(false);
  const [olderBusy, setOlderBusy] = useState(false);
  const viewport = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  const requestKey = useRef(crypto.randomUUID());
  const readCallback = useRef(onRead);
  const retry = useRef<() => void>(() => undefined);
  readCallback.current = onRead;
  useEffect(() => {
    let alive = true;
    setMessages([]);
    setBody("");
    setError("");
    setLoading(true);
    follow.current = true;
    requestKey.current = crypto.randomUUID();
    const load = async () => {
      try {
        const { data, error } = await db
          .from("conversation_messages")
          .select("*")
          .eq("organization_id", organizationId)
          .order("created_at", { ascending: false })
          .order("id", { ascending: false })
          .limit(100);
        if (error) throw error;
        if (!alive) return;
        const latest = (data || []) as ChatMessage[];
        setMessages((previous) => {
          const all = new Map([...previous, ...latest].map((m) => [m.id, m]));
          return [...all.values()].sort(
            (a, b) =>
              a.created_at.localeCompare(b.created_at) ||
              a.id.localeCompare(b.id),
          );
        });
        setMore(latest.length === 100);
        setError("");
        if (document.visibilityState === "visible")
          await rpc("mark_chat_read", { p_org: organizationId });
        if (alive) readCallback.current?.();
      } catch (e) {
        if (alive) setError(errorMessage(e));
      } finally {
        if (alive) setLoading(false);
      }
    };
    const visible = () => {
      if (document.visibilityState === "visible") void load();
    };
    retry.current = () => void load();
    document.addEventListener("visibilitychange", visible);
    void load();
    const timer = setInterval(() => void load(), 15000);
    const channel = db
      .channel(
        "thread-" +
          session?.user.id +
          "-" +
          organizationId +
          "-" +
          crypto.randomUUID(),
      )
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "conversation_messages",
          filter: "organization_id=eq." + organizationId,
        },
        () => void load(),
      )
      .subscribe();
    return () => {
      alive = false;
      retry.current = () => undefined;
      document.removeEventListener("visibilitychange", visible);
      clearInterval(timer);
      void db.removeChannel(channel);
    };
  }, [organizationId, session?.user.id]);
  useEffect(() => {
    if (follow.current && viewport.current)
      viewport.current.scrollTop = viewport.current.scrollHeight;
  }, [messages]);
  const older = async () => {
    const first = messages[0];
    if (!first) return;
    setOlderBusy(true);
    follow.current = false;
    try {
      const { data, error } = await db
        .from("conversation_messages")
        .select("*")
        .eq("organization_id", organizationId)
        .or(
          `created_at.lt.${first.created_at},and(created_at.eq.${first.created_at},id.lt.${first.id})`,
        )
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(100);
      if (error) throw error;
      setMessages((previous) => [
        ...(data as ChatMessage[]).reverse(),
        ...previous,
      ]);
      setMore(data.length === 100);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setOlderBusy(false);
    }
  };
  const send = async () => {
    if (!body.trim() || busy) return;
    setBusy(true);
    setError("");
    try {
      const id = await rpc<string>("send_message", {
        p_org: organizationId,
        p_body: body.trim(),
        p_request_key: requestKey.current,
      });
      const { data, error } = await db
        .from("conversation_messages")
        .select("*")
        .eq("id", id)
        .single();
      if (error) throw error;
      follow.current = true;
      setMessages((previous) =>
        [
          ...new Map(
            [...previous, data as ChatMessage].map((m) => [m.id, m]),
          ).values(),
        ].sort(
          (a, b) =>
            a.created_at.localeCompare(b.created_at) ||
            a.id.localeCompare(b.id),
        ),
      );
      setBody("");
      requestKey.current = crypto.randomUUID();
      await rpc("mark_chat_read", { p_org: organizationId });
      readCallback.current?.();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="chat-thread">
      <div
        className="chat-messages"
        role="log"
        aria-label="Mensajes de la conversación"
        ref={viewport}
        onScroll={() => {
          const e = viewport.current;
          if (e)
            follow.current = e.scrollHeight - e.scrollTop - e.clientHeight < 80;
        }}
      >
        {more && (
          <button
            className="text-link"
            disabled={olderBusy}
            onClick={() => void older()}
          >
            {olderBusy ? "Cargando…" : "Ver mensajes anteriores"}
          </button>
        )}
        {loading && <p className="muted">Cargando conversación…</p>}
        {!loading && !messages.length && (
          <div className="chat-empty">Iniciá la conversación con UMBRA.</div>
        )}
        {messages.map((m) => (
          <article
            key={m.id}
            className={
              "chat-message " + (m.sender_id === session?.user.id ? "own" : "")
            }
          >
            <header>
              <b>{m.sender_name}</b>
              <time dateTime={m.created_at}>
                {formatInTimeZone(m.created_at, TZ, "dd/MM · HH:mm")}
              </time>
            </header>
            <p>{m.body}</p>
          </article>
        ))}
      </div>
      {error && (
        <div className="chat-error" role="alert">
          {error}
          <button
            className="icon-button"
            aria-label="Reintentar conversación"
            onClick={() => {
              retry.current();
            }}
          >
            <RefreshCw size={14} />
          </button>
        </div>
      )}
      <form
        className="chat-composer"
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        <textarea
          aria-label="Mensaje"
          placeholder="Escribí un mensaje…"
          disabled={busy}
          maxLength={4000}
          rows={2}
          value={body}
          onChange={(e) => {
            setBody(e.target.value);
            requestKey.current = crypto.randomUUID();
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void send();
            }
          }}
        />
        <button
          className="btn primary"
          type="submit"
          aria-label="Enviar mensaje"
          disabled={busy || !body.trim()}
        >
          <Send size={17} />
        </button>
      </form>
    </div>
  );
}
