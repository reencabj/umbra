import { Check, Ban } from "lucide-react";
import type { Status } from "../lib/types";
const steps = ["Pendiente", "Confirmado", "Entregado"];
export default function OrderProgress({ status }: { status: Status }) {
  const current = status === "delivered" ? 2 : status === "confirmed" ? 1 : 0;
  if (status === "cancelled")
    return (
      <div className="order-progress-cancelled" role="status">
        <Ban size={14} />
        Pedido anulado
      </div>
    );
  return (
    <ol
      className="order-progress"
      aria-label={`Estado del pedido: ${steps[current]}`}
    >
      {steps.map((label, i) => (
        <li
          key={label}
          className={i <= current ? "reached" : ""}
          aria-current={i === current ? "step" : undefined}
        >
          <span>
            {i < current || status === "delivered" ? (
              <Check size={10} />
            ) : (
              i + 1
            )}
          </span>
          <b>{label}</b>
        </li>
      ))}
    </ol>
  );
}
