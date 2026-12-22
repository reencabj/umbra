import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  useRef,
} from "react";
import type { ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import type { Data, Profile, ClientPortalData } from "./lib/types";
import { configured, db, rows, rpc } from "./lib/supabase";
import { productPhotos } from "./lib/photos";
import { catalogPhoto } from "./lib/catalog-photos";
interface State {
  session: Session | null;
  profile: Profile | null;
  data: Data | null;
  clientData: ClientPortalData | null;
  loading: boolean;
  error: string;
  reload: () => Promise<void>;
}
const Context = createContext<State>(null!);
export const useApp = () => useContext(Context);
export function Provider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [data, setData] = useState<Data | null>(null);
  const [clientData, setClientData] = useState<ClientPortalData | null>(null);
  const activeUser = useRef<string | null>(null);
  const [loading, setLoading] = useState(configured);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!configured) return;
    let authEventSeen = false;
    const applySession = (s: Session | null) => {
      const next = s?.user.id || null;
      if (activeUser.current !== next) {
        setData(null);
        setClientData(null);
        setProfile(null);
        setError("");
        setLoading(!!s);
      }
      activeUser.current = next;
      productPhotos.setScope(next);
      setSession(s);
      if (!s) setLoading(false);
    };
    db.auth.getSession().then(({ data }) => {
      if (!authEventSeen) applySession(data.session);
    });
    const {
      data: { subscription },
    } = db.auth.onAuthStateChange((_e, s) => {
      authEventSeen = true;
      applySession(s);
    });
    return () => subscription.unsubscribe();
  }, []);
  const reload = useCallback(async () => {
    if (!session) return;
    setError("");
    try {
      const { data: p, error: e } = await db
        .from("profiles")
        .select("*")
        .eq("id", session.user.id)
        .maybeSingle();
      if (e) throw e;
      if (activeUser.current !== session.user.id) return;
      if (!p || !p.enabled) {
        productPhotos.setScope(null);
        setData(null);
        setClientData(null);
        setProfile(null);
        throw Error(
          "Tu cuenta no tiene acceso autorizado. Contactá al administrador.",
        );
      }
      setProfile(p);
      productPhotos.setScope(session.user.id);
      if (p.role === "client") {
        setData(null);
        const portal = await rpc<ClientPortalData>("client_portal_data");
        if (activeUser.current !== session.user.id) return;
        // Internal notes are absent from the response; use an empty value for shared ticket types.
        portal.orders = portal.orders.map((o) => ({ ...o, notes: "" }));
        void productPhotos
          .prefetch(
            portal.products
              .filter((p) => p.image_path && !catalogPhoto(p.image_path))
              .map((p) => p.image_path!),
          )
          .catch(() => undefined);
        setClientData(portal);
        return;
      }
      setClientData(null);
      const tables = [
        "settings",
        "categories",
        "products",
        "prices",
        "organizations",
        "contacts",
        "limit_exceptions",
        "combos",
        "orders",
        "order_items",
        "inventory_movements",
        "stock",
        "weekly_usage",
        ...(p.role === "admin"
          ? ["authorized_users", "profiles", "client_accounts"]
          : []),
      ];
      const all = await Promise.all(tables.map((t) => rows(t)));
      const mapped = Object.fromEntries(tables.map((t, i) => [t, all[i]]));
      if (activeUser.current !== session.user.id) return;
      void productPhotos
        .prefetch(
          (mapped.products as Data["products"])
            .filter(
              (p) =>
                p.active &&
                !p.archived &&
                p.image_path &&
                !catalogPhoto(p.image_path),
            )
            .map((p) => p.image_path!),
        )
        .catch(() => undefined);
      setData({
        clients: mapped.client_accounts || [],
        profiles: mapped.profiles || [p],
        settings: mapped.settings[0],
        categories: mapped.categories,
        products: mapped.products,
        prices: mapped.prices,
        organizations: mapped.organizations,
        contacts: mapped.contacts,
        exceptions: mapped.limit_exceptions,
        combos: mapped.combos,
        orders: mapped.orders,
        items: mapped.order_items,
        movements: mapped.inventory_movements,
        stock: mapped.stock,
        usage: mapped.weekly_usage,
        users: mapped.authorized_users || [],
      } as Data);
    } catch (e) {
      if (activeUser.current !== session.user.id) return;
      setClientData(null);
      setError(
        e instanceof Error
          ? e.message
          : (e as { message?: string }).message ||
              "No se pudieron cargar los datos.",
      );
    } finally {
      if (activeUser.current === session.user.id) setLoading(false);
    }
  }, [session]);
  useEffect(() => {
    void reload();
  }, [reload]);
  useEffect(() => {
    const timer = setInterval(
      () => {
        void reload();
      },
      profile?.role === "client" ? 15000 : 60000,
    );
    const focus = () => void reload();
    window.addEventListener("focus", focus);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", focus);
    };
  }, [reload, profile?.role]);
  return (
    <Context.Provider
      value={{ session, profile, data, clientData, loading, error, reload }}
    >
      {children}
    </Context.Provider>
  );
}
