import { Link } from "react-router-dom";
import { useState, useRef, useEffect } from "react";
import { ArrowUpRight, ShoppingBag, Check, PackageCheck } from "lucide-react";
import { toast } from "sonner";
import type { ChatOrderSummary } from "../lib/types";
import { money } from "../lib/domain";
import { errorMessage } from "./ui";
import OrderProgress from "./OrderProgress";
export default function ChatOrderCard({
  orderId,
  order,
  staff,
  onOpenOrder,
  onAdvance,
}: {
  orderId: string;
  order?: ChatOrderSummary;
  staff: boolean;
  onOpenOrder?: (id: string) => void;
  onAdvance?: (
    id: string,
    version: number,
    status: "confirmed" | "delivered",
  ) => Promise<void>;
}) {
  const [intent, setIntent] = useState<{
    version: number;
    status: "confirmed" | "delivered";
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const saving = useRef(false);
  const target =
    order?.status === "pending"
      ? "confirmed"
      : order?.status === "confirmed"
        ? "delivered"
        : null;
  useEffect(() => {
    setIntent(null);
  }, [order?.version]);
  const advance = async () => {
    if (!intent || !onAdvance || saving.current) return;
    saving.current = true;
    setBusy(true);
    setError("");
    try {
      await onAdvance(orderId, intent.version, intent.status);
      setIntent(null);
      toast.success(
        intent.status === "confirmed"
          ? "Pedido confirmado"
          : "Pedido marcado como entregado",
      );
    } catch (e) {
      setIntent(null);
      setError(errorMessage(e));
    } finally {
      saving.current = false;
      setBusy(false);
    }
  };
  return (
    <div className="chat-order-card">
      <div className="chat-order-heading">
        <ShoppingBag size={16} />
        <strong>Pedido realizado</strong>
      </div>
      {order ? (
        <>
          <div className="chat-order-amount">
            <span>
              #{String(order.number).padStart(5, "0")} ·{" "}
              {order.payment === "white" ? "Blanco" : "Negro"}
            </span>
            <b>{money(order.total)}</b>
          </div>
          <OrderProgress status={order.status} />
          {staff && target && onAdvance && Number.isInteger(order.version) && (
            <div className="chat-order-actions">
              {intent ? (
                <div
                  className="chat-order-confirm"
                  role="group"
                  aria-label="Confirmar cambio de estado"
                >
                  <p>
                    {intent.status === "confirmed"
                      ? "¿Confirmar este pedido?"
                      : "¿Marcar este pedido como entregado?"}
                  </p>
                  <div>
                    <button
                      className="btn small"
                      disabled={busy}
                      onClick={() => setIntent(null)}
                    >
                      Volver
                    </button>
                    <button
                      className="btn small primary"
                      disabled={busy || order.version !== intent.version}
                      onClick={() => void advance()}
                    >
                      {busy
                        ? "Actualizando…"
                        : intent.status === "confirmed"
                          ? "Sí, confirmar"
                          : "Sí, marcar entregado"}
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  className="btn small primary full"
                  disabled={busy}
                  onClick={() => {
                    setError("");
                    setIntent({ version: order.version, status: target });
                  }}
                >
                  {target === "confirmed" ? (
                    <Check size={14} />
                  ) : (
                    <PackageCheck size={14} />
                  )}{" "}
                  {target === "confirmed"
                    ? "Confirmar pedido"
                    : "Marcar como entregado"}
                </button>
              )}
            </div>
          )}
          {staff && error && (
            <p className="chat-order-error" role="alert">
              {error}
            </p>
          )}
          {staff ? (
            <Link
              className="btn small full"
              to={`/orders?order=${orderId}`}
              onClick={() => onOpenOrder?.(orderId)}
            >
              Ir al pedido
              <ArrowUpRight size={14} />
            </Link>
          ) : (
            <button
              className="btn small full"
              onClick={() => onOpenOrder?.(orderId)}
            >
              Ver pedido
              <ArrowUpRight size={14} />
            </button>
          )}
        </>
      ) : (
        <small className="muted">
          El detalle del pedido no está disponible. Actualizá la conversación
          para reintentar.
        </small>
      )}
    </div>
  );
}
