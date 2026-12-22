import { useState, useEffect, useLayoutEffect, useRef } from "react";
import { Send, RefreshCw } from "lucide-react";
import { formatInTimeZone } from "date-fns-tz";
import { db, rpc } from "../lib/supabase";
import type { ChatMessage, ChatOrderSummary } from "../lib/types";
import ChatOrderCard from "./ChatOrderCard";
import { useApp } from "../state";
import { errorMessage } from "./ui";
import { TZ } from "../lib/domain";

export default function ChatThread({
  organizationId,
  onRead,
  onOpenOrder,
  initialDraft,
  onDraftChange,
}: {
  organizationId: string;
  onRead?: () => void;
  onOpenOrder?: (id: string) => void;
  initialDraft?: string;
  onDraftChange?: (value: string) => void;
}) {
  const { session, profile, reload } = useApp();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [orders, setOrders] = useState<Record<string, ChatOrderSummary>>({});
  const messagesRef = useRef<ChatMessage[]>([]);
  const draftRef = useRef(initialDraft);
  draftRef.current = initialDraft;
  const draftCallback = useRef(onDraftChange);
  draftCallback.current = onDraftChange;
  const reachedStart = useRef(false);
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [more, setMore] = useState(false);
  const [olderBusy, setOlderBusy] = useState(false);
  const viewport = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  const requestKey = useRef(crypto.randomUUID());
  const readCallback = useRef(onRead);
  const retry = useRef<() => void>(() => undefined);
  const requestSequence = useRef(0);
  readCallback.current = onRead;
  useEffect(() => {
    let alive = true;
    let initialLoad = true;
    setMessages([]);
    messagesRef.current = [];
    setOrders({});
    setBody(draftRef.current || "");
    reachedStart.current = false;
    setError("");
    setLoading(true);
    follow.current = true;
    requestKey.current = crypto.randomUUID();
    const load = async () => {
      const sequence = ++requestSequence.current;
      try {
        const { data, error } = await db
          .from("conversation_messages")
          .select("*")
          .eq("organization_id", organizationId)
          .order("created_at", { ascending: false })
          .order("id", { ascending: false })
          .limit(100);
        if (error) throw error;
        if (!alive || sequence !== requestSequence.current) return;
        const latest = (data || []) as ChatMessage[];
        const oldest = latest[latest.length - 1];
        const older =
          latest.length === 100
            ? messagesRef.current.filter(
                (m) =>
                  m.created_at < oldest.created_at ||
                  (m.created_at === oldest.created_at && m.id < oldest.id),
              )
            : [];
        const combined = [
          ...new Map([...older, ...latest].map((m) => [m.id, m])).values(),
        ].sort(
          (a, b) =>
            a.created_at.localeCompare(b.created_at) ||
            a.id.localeCompare(b.id),
        );
        messagesRef.current = combined;
        setMessages(combined);
        const ids = combined
          .filter((m) => m.kind === "order" && m.order_id)
          .map((m) => m.order_id!);
        const summary = ids.length
          ? await rpc<ChatOrderSummary[]>("chat_order_summaries", {
              p_org: organizationId,
              p_ids: ids,
            })
          : [];
        if (!alive || sequence !== requestSequence.current) return;
        if (initialLoad) {
          follow.current = true;
          initialLoad = false;
        }
        setOrders(Object.fromEntries(summary.map((o) => [o.id, o])));
        if (latest.length < 100) reachedStart.current = true;
        setMore(latest.length === 100 && !reachedStart.current);
        setError("");
        if (document.visibilityState === "visible")
          await rpc("mark_chat_read", { p_org: organizationId });
        if (alive) readCallback.current?.();
      } catch (e) {
        if (alive && sequence === requestSequence.current)
          setError(errorMessage(e));
      } finally {
        if (alive && sequence === requestSequence.current) setLoading(false);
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
          event: "*",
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
  useLayoutEffect(() => {
    if (follow.current && viewport.current)
      viewport.current.scrollTop = viewport.current.scrollHeight;
  }, [messages, orders]);
  useEffect(() => {
    const observer = new ResizeObserver(() => {
      if (follow.current && viewport.current)
        viewport.current.scrollTop = viewport.current.scrollHeight;
    });
    if (content.current) observer.observe(content.current);
    return () => observer.disconnect();
  }, []);
  const older = async () => {
    const first = messages[0];
    if (!first) return;
    setOlderBusy(true);
    const sequence = requestSequence.current;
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
        ...new Map(
          [...(data as ChatMessage[]).reverse(), ...previous].map((m) => [
            m.id,
            m,
          ]),
        ).values(),
      ]);
      const all = [
        ...new Map(
          [...(data as ChatMessage[]), ...messagesRef.current].map((m) => [
            m.id,
            m,
          ]),
        ).values(),
      ];
      messagesRef.current = all;
      const ids = all
        .filter((m) => m.kind === "order" && m.order_id)
        .map((m) => m.order_id!);
      if (ids.length) {
        const summary = await rpc<ChatOrderSummary[]>("chat_order_summaries", {
          p_org: organizationId,
          p_ids: ids,
        });
        if (sequence === requestSequence.current)
          setOrders(Object.fromEntries(summary.map((o) => [o.id, o])));
      }
      setMore(data.length === 100);
      if (data.length < 100) reachedStart.current = true;
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setOlderBusy(false);
    }
  };
  const advanceOrder = async (
    id: string,
    version: number,
    status: "confirmed" | "delivered",
  ) => {
    try {
      const updated = await rpc<ChatOrderSummary>("advance_order_status", {
        p_id: id,
        p_version: version,
        p_status: status,
      });
      requestSequence.current++;
      setOrders((previous) => ({ ...previous, [id]: updated }));
      void reload();
      retry.current();
      readCallback.current?.();
    } catch (e) {
      retry.current();
      throw e;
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
      draftCallback.current?.("");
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
        <div className="chat-message-content" ref={content}>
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
                "chat-message " +
                (m.sender_id === session?.user.id ? "own" : "")
              }
            >
              <header>
                <b>{m.sender_name}</b>
                <time dateTime={m.created_at}>
                  {formatInTimeZone(m.created_at, TZ, "dd/MM · HH:mm")}
                </time>
              </header>
              {m.broadcast_id && (
                <small className="broadcast-tag">Comunicado de UMBRA</small>
              )}
              {m.kind === "order" && m.order_id ? (
                <ChatOrderCard
                  orderId={m.order_id}
                  order={orders[m.order_id]}
                  staff={
                    profile?.role === "admin" || profile?.role === "operator"
                  }
                  onOpenOrder={onOpenOrder}
                  onAdvance={advanceOrder}
                />
              ) : (
                <p>{m.body}</p>
              )}
            </article>
          ))}
        </div>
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
            draftCallback.current?.(e.target.value);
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
