import { useState, useRef } from "react";
import { Megaphone, Send } from "lucide-react";
import { toast } from "sonner";
import { useApp } from "../state";
import { rpc } from "../lib/supabase";
import { useChatInbox } from "../lib/chat";
import { Modal, SearchBox, errorMessage } from "./ui";
export default function BroadcastModal({ onClose }: { onClose: () => void }) {
  const { data, profile } = useApp();
  const { refresh } = useChatInbox();
  const organizations = (data?.organizations || [])
    .filter((o) => o.active)
    .sort((a, b) => a.name.localeCompare(b.name));
  const [selected, setSelected] = useState<string[]>([]);
  const [body, setBody] = useState("");
  const [search, setSearch] = useState("");
  const [review, setReview] = useState<{
    ids: string[];
    names: string[];
    body: string;
    key: string;
  } | null>(null);
  const [key, setKey] = useState(() => crypto.randomUUID());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const sending = useRef(false);
  if (profile?.role !== "admin" && profile?.role !== "operator") return null;
  const choose = (ids: string[]) => {
    setSelected(ids);
    setKey(crypto.randomUUID());
    setError("");
  };
  const prepare = () => {
    if (!body.trim() || !selected.length) return;
    const recipients = organizations.filter((o) => selected.includes(o.id));
    if (recipients.length !== selected.length) {
      setError("Revisá la selección: una organización ya no está activa.");
      return;
    }
    setError("");
    setReview({
      ids: recipients.map((o) => o.id),
      names: recipients.map((o) => o.name),
      body: body.trim(),
      key,
    });
  };
  const send = async () => {
    if (!review || sending.current) return;
    sending.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await rpc<{ id: string; recipient_count: number }>(
        "broadcast_message",
        { p_orgs: review.ids, p_body: review.body, p_request_key: review.key },
      );
      void refresh();
      toast.success(
        `Comunicado enviado a ${result.recipient_count} ${result.recipient_count === 1 ? "organización" : "organizaciones"}`,
      );
      onClose();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      sending.current = false;
      setBusy(false);
    }
  };
  return (
    <Modal title="Enviar comunicado" onClose={() => !busy && onClose()}>
      {review ? (
        <div className="broadcast-review">
          <div className="broadcast-heading">
            <Megaphone size={20} />
            <div>
              <h3>Revisá el envío</h3>
              <p>
                {review.ids.length}{" "}
                {review.ids.length === 1
                  ? "organización recibirá"
                  : "organizaciones recibirán"}{" "}
                este mensaje en su chat.
              </p>
            </div>
          </div>
          <div
            className="broadcast-recipients"
            aria-label="Destinatarios del comunicado"
          >
            {review.names.map((name) => (
              <span key={name}>{name}</span>
            ))}
          </div>
          <div className="broadcast-preview">{review.body}</div>
        </div>
      ) : (
        <div className="form-stack broadcast-form">
          <p className="hint">
            Elegí las organizaciones que recibirán el mensaje en su chat
            privado.
          </p>
          <div className="broadcast-selection">
            <b>
              {selected.length}{" "}
              {selected.length === 1 ? "seleccionada" : "seleccionadas"}
            </b>
            <button
              className="text-link"
              onClick={() => choose(organizations.map((o) => o.id))}
            >
              Seleccionar todas
            </button>
            <button className="text-link" onClick={() => choose([])}>
              Limpiar
            </button>
          </div>
          <SearchBox
            value={search}
            onChange={setSearch}
            placeholder="Buscar destinatario…"
          />
          <div
            className="broadcast-organizations"
            role="group"
            aria-label="Organizaciones destinatarias"
          >
            {organizations
              .filter((o) =>
                o.name.toLowerCase().includes(search.toLowerCase()),
              )
              .map((o) => (
                <label className="check" key={o.id}>
                  <input
                    type="checkbox"
                    checked={selected.includes(o.id)}
                    onChange={(e) =>
                      choose(
                        e.target.checked
                          ? [...selected, o.id]
                          : selected.filter((id) => id !== o.id),
                      )
                    }
                  />
                  {o.name}
                </label>
              ))}
            {!organizations.length && (
              <p className="empty">No hay organizaciones activas.</p>
            )}
          </div>
          <label className="field">
            <span>Mensaje del comunicado</span>
            <textarea
              aria-label="Mensaje del comunicado"
              rows={5}
              maxLength={4000}
              value={body}
              onChange={(e) => {
                setBody(e.target.value);
                setKey(crypto.randomUUID());
                setError("");
              }}
              placeholder="Escribí el mensaje para las organizaciones…"
            />
          </label>
          <small className="muted">{body.length}/4000 caracteres</small>
        </div>
      )}
      {selected.length > 1000 && (
        <p className="inline-error">
          Podés seleccionar hasta 1000 organizaciones por envío.
        </p>
      )}
      {error && (
        <p className="inline-error" role="alert">
          {error}
        </p>
      )}
      <div className="modal-actions">
        <button
          className="btn"
          disabled={busy}
          onClick={() => (review ? setReview(null) : onClose())}
        >
          {review ? "Volver" : "Cancelar"}
        </button>
        {review ? (
          <button
            className="btn primary"
            disabled={busy}
            onClick={() => void send()}
          >
            <Send size={15} />
            {busy
              ? "Enviando…"
              : `Enviar a ${review.ids.length} ${review.ids.length === 1 ? "organización" : "organizaciones"}`}
          </button>
        ) : (
          <button
            className="btn primary"
            disabled={
              !body.trim() || !selected.length || selected.length > 1000
            }
            onClick={prepare}
          >
            Revisar comunicado
          </button>
        )}
      </div>
    </Modal>
  );
}
