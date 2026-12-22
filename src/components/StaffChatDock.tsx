import { useState } from "react";
import { Link } from "react-router-dom";
import {
  MessageSquare,
  X,
  ArrowLeft,
  ArrowUpRight,
  Megaphone,
} from "lucide-react";
import BroadcastModal from "./BroadcastModal";
import { formatInTimeZone } from "date-fns-tz";
import { useChatInbox } from "../lib/chat";
import { TZ } from "../lib/domain";
import { SearchBox } from "./ui";
import ChatThread from "./ChatThread";
export default function StaffChatDock() {
  const { inbox, unread, error, loading, refresh } = useChatInbox();
  const [open, setOpen] = useState(false);
  const [broadcast, setBroadcast] = useState(false);
  const [selected, setSelected] = useState("");
  const [search, setSearch] = useState("");
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const current = inbox.find((c) => c.organization_id === selected);
  const active = inbox
    .filter(
      (c) =>
        c.last_at &&
        c.organization_name.toLowerCase().includes(search.toLowerCase()),
    )
    .sort(
      (a, b) =>
        (b.last_at || "").localeCompare(a.last_at || "") ||
        a.organization_name.localeCompare(b.organization_name),
    );
  return (
    <>
      {broadcast && <BroadcastModal onClose={() => setBroadcast(false)} />}
      <button
        className="customer-chat-launch staff-chat-launch"
        aria-label="Abrir chats del equipo"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <MessageSquare size={20} />
        <span>Chats</span>
        {unread > 0 && <b className="unread-badge">{unread}</b>}
      </button>
      {open && (
        <section
          className="customer-chat-window staff-chat-window"
          role="dialog"
          aria-label="Chats del equipo"
        >
          <header>
            <div className="staff-chat-heading">
              {current && (
                <button
                  className="icon-button"
                  aria-label="Volver a chats recientes"
                  onClick={() => setSelected("")}
                >
                  <ArrowLeft size={17} />
                </button>
              )}
              <div>
                <h2>{current?.organization_name || "Chats recientes"}</h2>
                <small>
                  {current ? "Conversación privada" : "Última actividad"}
                </small>
              </div>
            </div>
            <div className="row-actions">
              <button
                className="icon-button"
                aria-label="Enviar comunicado a organizaciones"
                onClick={() => setBroadcast(true)}
              >
                <Megaphone size={17} />
              </button>
              <Link
                className="icon-button"
                aria-label="Abrir sección de chats"
                to={
                  current
                    ? `/chats?organization=${current.organization_id}`
                    : "/chats"
                }
                onClick={() => setOpen(false)}
              >
                <ArrowUpRight size={17} />
              </Link>
              <button
                className="icon-button"
                aria-label="Cerrar chats del equipo"
                onClick={() => setOpen(false)}
              >
                <X size={18} />
              </button>
            </div>
          </header>
          {current ? (
            <ChatThread
              key={selected}
              organizationId={selected}
              initialDraft={drafts[selected] || ""}
              onDraftChange={(value) =>
                setDrafts((previous) => ({ ...previous, [selected]: value }))
              }
              onRead={() => void refresh()}
              onOpenOrder={() => setOpen(false)}
            />
          ) : (
            <>
              <SearchBox
                value={search}
                onChange={setSearch}
                placeholder="Buscar chat reciente…"
              />
              {error && (
                <div className="chat-error" role="alert">
                  {error}
                  <button className="text-link" onClick={() => void refresh()}>
                    Reintentar
                  </button>
                </div>
              )}
              <div className="chat-inbox staff-chat-list">
                {active.map((c) => (
                  <button
                    key={c.organization_id}
                    onClick={() => setSelected(c.organization_id)}
                  >
                    <div>
                      <b>{c.organization_name}</b>
                      <time dateTime={c.last_at!}>
                        {formatInTimeZone(c.last_at!, TZ, "dd/MM · HH:mm")}
                      </time>
                      {c.unread > 0 && (
                        <span className="unread-badge">{c.unread}</span>
                      )}
                    </div>
                    <small>{c.last_message}</small>
                  </button>
                ))}
                {!active.length && (
                  <p className="empty">
                    {loading
                      ? "Cargando conversaciones…"
                      : search
                        ? "No hay conversaciones con ese nombre."
                        : "Todavía no hay conversaciones activas."}
                  </p>
                )}
              </div>
            </>
          )}
        </section>
      )}
    </>
  );
}
