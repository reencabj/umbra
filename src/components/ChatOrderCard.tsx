import { Link } from "react-router-dom";
import { ArrowUpRight, ShoppingBag } from "lucide-react";
import type { ChatOrderSummary } from "../lib/types";
import { money } from "../lib/domain";
import OrderProgress from "./OrderProgress";
export default function ChatOrderCard({
  orderId,
  order,
  staff,
  onOpenOrder,
}: {
  orderId: string;
  order?: ChatOrderSummary;
  staff: boolean;
  onOpenOrder?: (id: string) => void;
}) {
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
