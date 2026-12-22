import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { MessageSquare, Megaphone } from "lucide-react";
import BroadcastModal from "../components/BroadcastModal";
import { useChatInbox } from "../lib/chat";
import { PageTitle, SearchBox } from "../components/ui";
import ChatThread from "../components/ChatThread";
export default function Chats() {
  const { inbox, refresh, error } = useChatInbox();
  const [params] = useSearchParams();
  const [selected, setSelected] = useState(params.get("organization") || "");
  const [search, setSearch] = useState("");
  const [broadcast, setBroadcast] = useState(false);
  const current = inbox.find((c) => c.organization_id === selected);
  return (
    <>
      <PageTitle
        title="Chats"
        action={
          <button className="btn" onClick={() => setBroadcast(true)}>
            <Megaphone size={16} />
            Enviar comunicado
          </button>
        }
      />
      {broadcast && <BroadcastModal onClose={() => setBroadcast(false)} />}
      <section className="chat-workspace panel">
        <aside className="chat-inbox">
          <SearchBox
            value={search}
            onChange={setSearch}
            placeholder="Buscar organización…"
          />
          {error && <p className="inline-error">{error}</p>}
          {inbox
            .filter((c) =>
              c.organization_name.toLowerCase().includes(search.toLowerCase()),
            )
            .map((c) => (
              <button
                key={c.organization_id}
                className={selected === c.organization_id ? "selected" : ""}
                onClick={() => setSelected(c.organization_id)}
              >
                <div>
                  <b>{c.organization_name}</b>
                  {c.unread > 0 && (
                    <span className="unread-badge">{c.unread}</span>
                  )}
                </div>
                <small>{c.last_message || "Sin mensajes"}</small>
              </button>
            ))}
        </aside>
        <div className="chat-conversation">
          {current ? (
            <>
              <header>
                <h2>{current.organization_name}</h2>
                <small>Conversación privada</small>
              </header>
              <ChatThread
                key={selected}
                organizationId={selected}
                onRead={() => void refresh()}
              />
            </>
          ) : (
            <div className="chat-select">
              <MessageSquare size={30} />
              <p>Seleccioná una organización para abrir su conversación.</p>
            </div>
          )}
        </div>
      </section>
    </>
  );
}
