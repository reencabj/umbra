import { useEffect, useState } from "react";
import {
  LogOut,
  MessageSquare,
  X,
  Trash2,
  ArrowRight,
  ShoppingBag,
  ReceiptText,
} from "lucide-react";
import { formatInTimeZone } from "date-fns-tz";
import { toast } from "sonner";
import { useApp } from "../state";
import { db, rpc } from "../lib/supabase";
import type { CartLine, Payment } from "../lib/types";
import { money, totals, dateTime, TZ } from "../lib/domain";
import { recipeOf } from "../lib/crafting";
import { fitCart, quantityLimit } from "../lib/cart";
import { useChatInbox } from "../lib/chat";
import Logo from "../components/Logo";
import OrderCatalog from "../components/OrderCatalog";
import { CraftingSummary } from "../components/CraftingSummary";
import ChatThread from "../components/ChatThread";
import {
  SearchBox,
  Modal,
  TicketModal,
  Badge,
  errorMessage,
} from "../components/ui";

export default function CustomerPortal() {
  const { clientData, reload, error } = useApp();
  const data = clientData!;
  const [tab, setTab] = useState<"new" | "history">("new");
  const [cart, setCart] = useState<CartLine[]>([]);
  const [payment, setPayment] = useState<Payment>("white");
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("all");
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [ticketId, setTicketId] = useState("");
  const [chatOpen, setChatOpen] = useState(false);
  const [requestKey, setRequestKey] = useState(() => crypto.randomUUID());
  const { unread, refresh } = useChatInbox();
  const allowance = Object.fromEntries(
    data.categories.map((c) => [
      c.id,
      c.weekly_limit === null
        ? null
        : Math.max(
            0,
            c.weekly_limit -
              (data.usage.find((u) => u.category_id === c.id)?.used || 0),
          ),
    ]),
  );
  const allowanceKey = JSON.stringify(allowance);
  useEffect(() => {
    setCart((previous) => {
      const next = fitCart(previous, data.products, allowance);
      return JSON.stringify(previous) === JSON.stringify(next)
        ? previous
        : next;
    });
  }, [data.products, allowanceKey]);
  const getPrice = (id: string) =>
    data.prices.find((p) => p.product_id === id)?.white || 0;
  const getRecipe = (id: string) =>
    recipeOf(data.products.find((p) => p.id === id));
  const lines = cart.map((c) => ({
    ...getRecipe(c.product_id),
    quantity: c.quantity,
  }));
  let amount = { subtotal: 0, washing: 0, total: 0 };
  let amountError = "";
  try {
    amount = totals(
      cart.map((c) => ({ ...c, unit_price: getPrice(c.product_id) })),
      payment,
      data.settings.washing_bps,
    );
  } catch (e) {
    amountError = errorMessage(e);
  }
  const quantity = (id: string, value: number) =>
    setCart((previous) => {
      const qty = Math.max(
        0,
        Math.min(
          Number.isFinite(value) ? Math.floor(value) : 0,
          quantityLimit(id, previous, data.products, allowance),
        ),
      );
      return qty === 0
        ? previous.filter((c) => c.product_id !== id)
        : previous.some((c) => c.product_id === id)
          ? previous.map((c) =>
              c.product_id === id ? { ...c, quantity: qty } : c,
            )
          : [...previous, { product_id: id, quantity: qty }];
    });
  const submit = async () => {
    setBusy(true);
    setSaveError("");
    try {
      const id = await rpc<string>("submit_client_order", {
        p: { request_key: requestKey, payment, items: cart },
      });
      await reload();
      setTicketId(id);
      setConfirm(false);
      setCart([]);
      setRequestKey(crypto.randomUUID());
      toast.success("Pedido enviado. El equipo de UMBRA lo va a revisar.");
    } catch (e) {
      setSaveError(errorMessage(e));
      await reload();
    } finally {
      setBusy(false);
    }
  };
  const selectedOrder = data.orders.find((o) => o.id === ticketId);
  return (
    <div className="customer-portal">
      <header className="customer-header">
        <div className="customer-brand">
          <Logo decorative />
          <div>
            <b>{data.settings.system_name}</b>
            <span>{data.organization.name}</span>
          </div>
        </div>
        <nav aria-label="Portal de clientes">
          <button
            className={tab === "new" ? "selected" : ""}
            onClick={() => setTab("new")}
          >
            <ShoppingBag size={16} />
            Nuevo pedido
          </button>
          <button
            className={tab === "history" ? "selected" : ""}
            onClick={() => setTab("history")}
          >
            <ReceiptText size={16} />
            Mis pedidos
          </button>
        </nav>
        <button
          className="icon-button"
          aria-label="Cerrar sesión"
          onClick={() => void db.auth.signOut()}
        >
          <LogOut size={18} />
        </button>
      </header>
      <main className="customer-main">
        {error && (
          <div className="inline-error" role="alert">
            {error}
            <button className="text-link" onClick={() => void reload()}>
              Reintentar
            </button>
          </div>
        )}
        {tab === "new" ? (
          <>
            <div className="customer-title">
              <div>
                <p>{data.organization.name}</p>
                <h1>Prepará tu pedido</h1>
              </div>
              <span>
                Próximo reinicio:{" "}
                {formatInTimeZone(data.period_end, TZ, "dd/MM · HH:mm")}
              </span>
            </div>
            <div className="sales-layout">
              <div className="sales-catalog">
                <section className="panel sale-selection customer-selection">
                  <div>
                    <span className="label">Método de pago</span>
                    <div className="segmented">
                      {(["white", "black"] as Payment[]).map((p) => (
                        <button
                          key={p}
                          className={payment === p ? "selected" : ""}
                          disabled={busy}
                          onClick={() => setPayment(p)}
                        >
                          {p === "white" ? "Blanco" : "Negro"}
                        </button>
                      ))}
                    </div>
                  </div>
                  <SearchBox
                    value={search}
                    onChange={setSearch}
                    placeholder="Buscar artículo…"
                  />
                </section>
                <div className="customer-quotas" aria-label="Cupos semanales">
                  {data.categories.map((c) => {
                    const inCart = cart.reduce(
                      (sum, i) =>
                        sum +
                        (data.products.find((p) => p.id === i.product_id)
                          ?.category_id === c.id
                          ? i.quantity
                          : 0),
                      0,
                    );
                    const remaining = allowance[c.id];
                    return (
                      <div key={c.id}>
                        <span>{c.name}</span>
                        <b>
                          {remaining === null
                            ? "Sin límite"
                            : `${Math.max(0, remaining - inCart)} disponibles`}
                        </b>
                      </div>
                    );
                  })}
                </div>
                <div className="tabs">
                  <button
                    className={category === "all" ? "active" : ""}
                    onClick={() => setCategory("all")}
                  >
                    Todos
                  </button>
                  {data.categories.map((c) => (
                    <button
                      key={c.id}
                      className={category === c.id ? "active" : ""}
                      onClick={() => setCategory(c.id)}
                    >
                      {c.name}
                    </button>
                  ))}
                </div>
                <OrderCatalog
                  products={data.products.filter(
                    (p) =>
                      (category === "all" || p.category_id === category) &&
                      p.name.toLowerCase().includes(search.toLowerCase()),
                  )}
                  cart={cart}
                  price={getPrice}
                  recipe={getRecipe}
                  maximum={(id) =>
                    quantityLimit(id, cart, data.products, allowance)
                  }
                  change={quantity}
                  enabled={!busy}
                />
              </div>
              <aside className="panel order-summary">
                <div className="summary-title">
                  <h2>Tu pedido</h2>
                  <button
                    className="icon-button"
                    aria-label="Limpiar pedido"
                    disabled={busy}
                    onClick={() => setCart([])}
                  >
                    <Trash2 size={17} />
                  </button>
                </div>
                <div className="summary-org">
                  <strong>{data.organization.name}</strong>
                  <span>
                    {payment === "white" ? "Dinero blanco" : "Dinero negro"}
                  </span>
                </div>
                <div className="summary-lines">
                  {cart.length ? (
                    cart.map((c) => (
                      <div key={c.product_id}>
                        <span>
                          <b>{c.quantity}×</b>{" "}
                          {
                            data.products.find((p) => p.id === c.product_id)
                              ?.name
                          }
                        </span>
                        <strong>
                          {money(c.quantity * getPrice(c.product_id))}
                        </strong>
                      </div>
                    ))
                  ) : (
                    <div className="cart-empty">
                      <ShoppingBag size={26} />
                      <p>Elegí los artículos para comenzar.</p>
                    </div>
                  )}
                </div>
                <div className="summary-totals">
                  <div>
                    <span>Subtotal base</span>
                    <b>{money(amount.subtotal)}</b>
                  </div>
                  <div>
                    <span>
                      Lavado{" "}
                      {payment === "black"
                        ? `(${data.settings.washing_bps / 100}%)`
                        : ""}
                    </span>
                    <b>{money(amount.washing)}</b>
                  </div>
                  <div className="grand-total">
                    <span>Total</span>
                    <strong>{money(amount.total)}</strong>
                  </div>
                </div>
                <CraftingSummary lines={lines} />
                <p className="state-explanation">
                  Al enviar se reserva tu cupo semanal. UMBRA confirma el pedido
                  y coordina la entrega.
                </p>
                {amountError && <p className="inline-error">{amountError}</p>}
                {saveError && !confirm && (
                  <p className="inline-error" role="alert">
                    {saveError}
                  </p>
                )}
                <button
                  className="btn primary full"
                  disabled={busy || !cart.length || !!amountError}
                  onClick={() => {
                    setSaveError("");
                    setConfirm(true);
                  }}
                >
                  Revisar pedido
                  <ArrowRight size={16} />
                </button>
              </aside>
            </div>
          </>
        ) : (
          <>
            <div className="customer-title">
              <h1>Mis pedidos</h1>
              <button className="btn" onClick={() => void reload()}>
                Actualizar
              </button>
            </div>
            <section className="panel">
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Pedido</th>
                      <th>Fecha</th>
                      <th>Pago</th>
                      <th>Total</th>
                      <th>Estado</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {data.orders.map((o) => (
                      <tr key={o.id}>
                        <td>#{String(o.number).padStart(5, "0")}</td>
                        <td>{dateTime(o)}</td>
                        <td>{o.payment === "white" ? "Blanco" : "Negro"}</td>
                        <td>{money(o.total)}</td>
                        <td>
                          <Badge status={o.status} />
                        </td>
                        <td>
                          <button
                            className="btn small"
                            onClick={() => setTicketId(o.id)}
                          >
                            Ver detalle
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {!data.orders.length && (
                  <p className="empty">
                    Todavía no hay pedidos registrados para tu organización.
                  </p>
                )}
              </div>
            </section>
          </>
        )}
      </main>
      <button
        className="customer-chat-launch"
        aria-label="Abrir chat con UMBRA"
        onClick={() => setChatOpen(!chatOpen)}
      >
        <MessageSquare size={20} />
        <span>Chat con UMBRA</span>
        {unread > 0 && <b className="unread-badge">{unread}</b>}
      </button>
      {chatOpen && (
        <section
          className="customer-chat-window"
          role="dialog"
          aria-label="Chat con UMBRA"
        >
          <header>
            <div>
              <h2>UMBRA</h2>
              <small>Conversación privada</small>
            </div>
            <button
              className="icon-button"
              aria-label="Cerrar chat"
              onClick={() => setChatOpen(false)}
            >
              <X size={18} />
            </button>
          </header>
          <ChatThread
            key={data.organization.id}
            organizationId={data.organization.id}
            onRead={() => void refresh()}
            onOpenOrder={(id) => {
              setChatOpen(false);
              setTicketId(id);
              void reload();
            }}
          />
        </section>
      )}
      {confirm && (
        <Modal title="Enviar pedido" onClose={() => !busy && setConfirm(false)}>
          <div className="confirm-sale">
            <h3>{data.organization.name}</h3>
            <strong>{money(amount.total)}</strong>
            <p>Tu pedido quedará pendiente de confirmación.</p>
            <CraftingSummary lines={lines} />
          </div>
          {saveError && (
            <div className="inline-error" role="alert">
              {saveError}
            </div>
          )}
          <div className="modal-actions">
            <button
              className="btn"
              disabled={busy}
              onClick={() => setConfirm(false)}
            >
              Volver
            </button>
            <button
              className="btn primary"
              disabled={busy || !cart.length}
              onClick={() => void submit()}
            >
              {busy ? "Enviando…" : "Enviar pedido"}
            </button>
          </div>
        </Modal>
      )}
      {selectedOrder && (
        <TicketModal order={selectedOrder} onClose={() => setTicketId("")} />
      )}
    </div>
  );
}
