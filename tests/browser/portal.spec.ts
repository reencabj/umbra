import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
let submissions: Record<string, unknown>[] = [];
let loginPayload: Record<string, unknown> | null = null;
let rawStaffReads: string[] = [];
let fixtureMessages: any[] = [];
let fixtureTables: Record<string, any[]> = {};
let advancements: any[] = [];
let broadcastCalls: any[] = [];
let broadcastFailure = false;
const org = "73333333-3333-4333-8333-333333333333";
const other = "74444444-4444-4444-8444-444444444444";

test.beforeEach(async ({ page }, info) => {
  test.skip(Boolean(process.env.E2E_URL), "Isolated fixtures only.");
  submissions = [];
  loginPayload = null;
  rawStaffReads = [];
  advancements = [];
  broadcastCalls = [];
  broadcastFailure = false;
  const broadcasts = new Map<string, any>();
  const staff = info.title.includes("staff chat");
  const login = info.title.includes("organization login");
  const catalog = JSON.parse(
    await readFile(
      new URL("../fixtures/crafting.json", import.meta.url),
      "utf8",
    ),
  );
  const user = {
    id: staff ? "fixture-staff" : "fixture-customer",
    email: staff ? "staff@example.invalid" : "families@clientes.umbra.invalid",
    role: "authenticated",
    aud: "authenticated",
  };
  const profile = {
    ...user,
    enabled: true,
    role: staff ? "operator" : "client",
    pseudonym: staff ? "MOSCU" : null,
    alert_sound_enabled: false,
  };
  const expires = Math.floor(Date.now() / 1000) + 3600;
  const token =
    "eyJhbGciOiJIUzI1NiJ9." +
    Buffer.from(JSON.stringify({ sub: user.id, exp: expires })).toString(
      "base64url",
    ) +
    ".fixture";
  const settings = {
    id: 1,
    system_name: "UMBRA",
    washing_bps: 4000,
    reset_day: 1,
    reset_minute: 0,
    timezone: "America/Argentina/Buenos_Aires",
    ticket_footer: "",
    ticket_compact: false,
    report_heading: "VENTAS",
    report_compact: true,
  };
  const categories = [
    "Pistolas",
    "Cargadores",
    "Balas",
    "Chalecos",
    "Placas",
  ].map((name, i) => ({
    id: "cat-" + i,
    name,
    weekly_limit: [5, 15, 500, 15, 30][i],
    active: true,
  }));
  const prior = {
    id: "old-order",
    number: 42,
    organization_id: org,
    organization_name: "Families",
    business_date: "2026-10-27",
    occurred_at: null,
    payment: "white",
    status: "delivered",
    subtotal: 12500,
    washing_bps: 0,
    washing: 0,
    total: 12500,
    version: 1,
    historical: false,
    stock_exempt: true,
    created_at: "2026-10-27T03:00:00Z",
    period_start: "2026-10-26T03:00:00Z",
  };
  const portal = {
    organization: { id: org, name: "Families", username: "families" },
    settings,
    period_start: "2026-12-21T03:00:00Z",
    period_end: "2026-12-28T03:00:00Z",
    ...catalog,
    categories,
    usage: [] as { category_id: string; used: number }[],
    orders: [prior],
    items: [
      {
        id: "old-line",
        order_id: "old-order",
        product_id: "p-0",
        category_id: "cat-0",
        product_name: "Pistola Puissance",
        category_name: "Pistolas",
        quantity: 1,
        unit_price: 12500,
        material_name: "",
        material_quantity: 0,
        part_name: "",
        part_quantity: 0,
      },
    ],
  };
  const tables: Record<string, unknown[]> = {
    profiles: [profile],
    settings: [settings],
    categories,
    products: catalog.products,
    prices: catalog.prices,
    organizations: [
      {
        id: org,
        name: "Families",
        code: "FAMILIES",
        active: true,
        contact_status: "Contactada",
        notes: "",
      },
      {
        id: other,
        name: "Requiem",
        code: "REQUIEM",
        active: true,
        contact_status: "Contactada",
        notes: "",
      },
    ],
    orders: [prior],
    order_items: portal.items,
  };
  const messages = [
    {
      id: "message-a",
      organization_id: org,
      sender_id: "other-staff",
      sender_role: "operator",
      sender_name: "TOKYO",
      body: "Podemos coordinar tu próximo pedido.",
      created_at: "2026-12-22T03:00:00Z",
    },
    {
      id: "message-b",
      organization_id: other,
      sender_id: "foreign-client",
      sender_role: "client",
      sender_name: "Requiem",
      body: "Mensaje privado de Requiem.",
      created_at: "2026-12-22T03:01:00Z",
    },
  ];
  fixtureMessages = messages;
  fixtureTables = tables;
  const read = new Set<string>();
  if (!login)
    await page.addInitScript(
      ({ token, expires, user }) => {
        localStorage.setItem(
          "sb-qfkvqptdibzoxvskmkqq-auth-token",
          JSON.stringify({
            access_token: token,
            refresh_token: "fixture",
            expires_at: expires,
            expires_in: 3600,
            token_type: "bearer",
            user,
          }),
        );
      },
      { token, expires, user },
    );
  await page.routeWebSocket(/^wss:\/\/[^/]+\.supabase\.co\//, (socket) =>
    socket.close(),
  );
  await page.route("https://*.supabase.co/**", async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const json = (value: unknown, status = 200) =>
      route.fulfill({
        status,
        contentType: "application/json",
        body: JSON.stringify(value),
      });
    if (req.method() === "OPTIONS")
      return route.fulfill({
        status: 204,
        headers: {
          "access-control-allow-origin": "*",
          "access-control-allow-headers": "*",
        },
      });
    if (url.pathname === "/auth/v1/token" && req.method() === "POST") {
      loginPayload = req.postDataJSON();
      return json({
        access_token: token,
        refresh_token: "fixture",
        expires_at: expires,
        expires_in: 3600,
        token_type: "bearer",
        user,
      });
    }
    if (url.pathname.startsWith("/auth/")) return json(user);
    if (url.pathname === "/rest/v1/rpc/client_portal_data") return json(portal);
    if (url.pathname === "/rest/v1/rpc/set_alert_sound") {
      if (!staff) return json({ message: "No autorizado" }, 403);
      profile.alert_sound_enabled = req.postDataJSON().p_enabled;
      return json(profile.alert_sound_enabled);
    }
    if (url.pathname === "/rest/v1/rpc/broadcast_message") {
      const p = req.postDataJSON();
      broadcastCalls.push(p);
      if (!staff) return json({ message: "No autorizado" }, 403);
      const existing = broadcasts.get(p.p_request_key);
      if (existing) return json(existing);
      const id = "broadcast-" + broadcasts.size,
        ids = [...new Set(p.p_orgs)] as string[];
      for (const target of ids)
        fixtureMessages.push({
          id: id + "-" + target,
          organization_id: target,
          sender_id: user.id,
          sender_name: "MOSCU",
          sender_role: profile.role,
          kind: "text",
          broadcast_id: id,
          body: p.p_body,
          created_at: new Date().toISOString(),
        });
      const result = { id, recipient_count: ids.length };
      broadcasts.set(p.p_request_key, result);
      if (broadcastFailure) {
        broadcastFailure = false;
        return json(
          { message: "Conexión interrumpida. Reintentá el envío." },
          503,
        );
      }
      return json(result);
    }
    if (url.pathname === "/rest/v1/rpc/chat_inbox")
      return json(
        (staff ? tables.organizations : [tables.organizations[0]]).map(
          (row: any) => {
            const list = messages
              .filter((m: any) => m.organization_id === row.id)
              .sort((a: any, b: any) =>
                (a.activity_at || a.created_at).localeCompare(
                  b.activity_at || b.created_at,
                ),
              );
            return {
              organization_id: row.id,
              organization_name: row.name,
              last_message: list.at(-1)?.body || null,
              last_at:
                (list.at(-1) as any)?.activity_at ||
                list.at(-1)?.created_at ||
                null,
              order_activity_at:
                list
                  .filter((m: any) => m.kind === "order")
                  .map((m: any) => m.activity_at || m.created_at)
                  .at(-1) || null,
              unread: read.has(row.id)
                ? 0
                : list.filter(
                    (m: any) => (m.activity_by || m.sender_id) !== user.id,
                  ).length,
            };
          },
        ),
      );
    if (url.pathname === "/rest/v1/rpc/chat_order_summaries") {
      const p = req.postDataJSON();
      const all = [
        ...new Map(
          [...portal.orders, ...tables.orders].map((o: any) => [o.id, o]),
        ).values(),
      ];
      return json(
        all
          .filter(
            (o: any) => o.organization_id === p.p_org && p.p_ids.includes(o.id),
          )
          .map((o: any) => ({
            id: o.id,
            number: o.number,
            status: o.status,
            payment: o.payment,
            total: o.total,
            version: o.version,
          })),
      );
    }
    if (url.pathname === "/rest/v1/rpc/advance_order_status") {
      const p = req.postDataJSON();
      advancements.push(p);
      if (!staff)
        return json(
          {
            message: "No tenés permiso para realizar esta operación.",
            code: "42501",
          },
          403,
        );
      const o = tables.orders.find((v: any) => v.id === p.p_id);
      if (!o || o.version !== p.p_version)
        return json(
          {
            message:
              "El pedido cambió. Revisá su estado actualizado antes de continuar.",
            code: "40001",
          },
          409,
        );
      if (!(
        (o.status === "pending" && p.p_status === "confirmed") ||
        (o.status === "confirmed" && p.p_status === "delivered")
      ))
        return json({ message: "Cambio no disponible." }, 400);
      await new Promise((resolve) => setTimeout(resolve, 100));
      o.status = p.p_status;
      o.version++;
      const m = fixtureMessages.find((v) => v.order_id === o.id);
      if (m) {
        m.activity_at = new Date().toISOString();
        m.activity_by = user.id;
      }
      return json({
        id: o.id,
        number: o.number,
        status: o.status,
        total: o.total,
        payment: o.payment,
        version: o.version,
      });
    }
    if (url.pathname === "/rest/v1/rpc/mark_chat_read") {
      read.add(req.postDataJSON().p_org);
      return json(null);
    }
    if (url.pathname === "/rest/v1/rpc/send_message") {
      const p = req.postDataJSON();
      if (!staff && p.p_org !== org)
        throw Error("Foreign chat access attempted");
      const id = "sent-" + messages.length;
      messages.push({
        id,
        organization_id: p.p_org,
        sender_id: user.id,
        sender_role: profile.role,
        sender_name: staff ? "MOSCU" : "Families",
        body: p.p_body,
        created_at: new Date().toISOString(),
      });
      return json(id);
    }
    if (url.pathname === "/rest/v1/rpc/submit_client_order") {
      const { p } = req.postDataJSON();
      submissions.push(p);
      const lines = p.items.map((i: any) => {
        const product = catalog.products.find(
          (v: any) => v.id === i.product_id,
        );
        const price = catalog.prices.find(
          (v: any) => v.product_id === i.product_id,
        );
        return {
          ...product,
          order_id: "new-order",
          product_id: i.product_id,
          product_name: product.name,
          quantity: i.quantity,
          unit_price: price.white,
        };
      });
      const subtotal = lines.reduce(
        (a: number, i: any) => a + i.quantity * i.unit_price,
        0,
      );
      const washing = p.payment === "black" ? Math.round(subtotal * 0.4) : 0;
      portal.orders.unshift({
        ...prior,
        id: "new-order",
        number: 43,
        status: "pending",
        payment: p.payment,
        subtotal,
        washing,
        washing_bps: p.payment === "black" ? 4000 : 0,
        total: subtotal + washing,
      });
      portal.items.push(...lines);
      portal.usage = lines.map((i: any) => ({
        category_id: i.category_id,
        used: i.quantity,
      }));
      return json("new-order");
    }
    if (url.pathname === "/rest/v1/conversation_messages") {
      const selectedOrg = url.searchParams
        .get("organization_id")
        ?.replace("eq.", "");
      const id = url.searchParams.get("id")?.replace("eq.", "");
      const allowed = messages.filter(
        (m) =>
          (staff || m.organization_id === org) &&
          (!selectedOrg || m.organization_id === selectedOrg),
      );
      return json(
        id ? allowed.find((m) => m.id === id) : [...allowed].reverse(),
      );
    }
    const table = url.pathname.split("/").at(-1)!;
    if (!staff && table !== "profiles") {
      rawStaffReads.push(table);
      throw Error("Client requested a staff table: " + table);
    }
    if (req.method() !== "GET")
      throw Error("Unexpected write: " + url.pathname);
    return json(tables[table] || []);
  });
});

test("organization login keeps the existing staff form and switches to the isolated client portal", async ({
  page,
}) => {
  await page.goto("./");
  await expect(page.getByLabel("Correo electrónico")).toBeVisible();
  await page.getByRole("button", { name: "Organización", exact: true }).click();
  await page.getByLabel("Usuario de la organización").fill("FaMiLiEs");
  await page
    .getByLabel("Contraseña", { exact: true })
    .fill("fixture-login-password");
  await page.getByRole("button", { name: "Ingresar", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Prepará tu pedido" }),
  ).toBeVisible();
  expect(loginPayload).toMatchObject({
    email: "families@clientes.umbra.invalid",
  });
  await expect(
    page.getByRole("link", { name: "Configuración", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("heading", { name: "Elegí tu pseudónimo" }),
  ).toHaveCount(0);
  expect(rawStaffReads).toEqual([]);
  await page.goto("./#/settings");
  await expect(
    page.getByRole("heading", { name: "Prepará tu pedido" }),
  ).toBeVisible();
  await expect(page.locator(".sidebar")).toHaveCount(0);
});

test("customer sends a quota-reserving request with correct cash and materials and sees previous staff orders", async ({
  page,
}) => {
  await page.goto("./");
  await expect(page.locator(".product-card")).toHaveCount(25);
  await page
    .getByLabel("Cantidad Pistola Puissance", { exact: true })
    .fill("3");
  await page.getByLabel("Cantidad Pistola .50", { exact: true }).fill("2");
  await expect(
    page.getByRole("button", { name: "Agregar MK26", exact: true }),
  ).toBeDisabled();
  await page.getByRole("button", { name: "Negro", exact: true }).click();
  await expect(page.locator(".grand-total")).toContainText("49.840");
  await expect(page.locator(".order-summary .crafting-summary")).toContainText(
    "Cobre60",
  );
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: "work/portal-desktop.png", fullPage: true });
  await page
    .getByRole("button", { name: "Revisar pedido", exact: true })
    .click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Enviar pedido", exact: true })
    .click();
  await expect(page.locator("#ticket-export")).toContainText(
    "PENDIENTE — SIN FACTURAR",
  );
  await expect(page.locator("#ticket-export")).toContainText("49.840");
  expect(submissions).toHaveLength(1);
  expect(Object.keys(submissions[0]).sort()).toEqual([
    "items",
    "payment",
    "request_key",
  ]);
  await page.getByRole("button", { name: "Cerrar", exact: true }).click();
  await page.getByRole("button", { name: "Mis pedidos", exact: true }).click();
  await expect(
    page.getByRole("row").filter({ hasText: "00042" }),
  ).toContainText("12.500");
  await expect(
    page.getByRole("row").filter({ hasText: "00043" }),
  ).toContainText("Pendiente");
  await expect(page.getByRole("button", { name: /Editar|Anular/ })).toHaveCount(
    0,
  );
  expect(rawStaffReads).toEqual([]);
});

test("customer private chat escapes text and stays usable on mobile", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("./");
  await expect(
    page.getByRole("heading", { name: "Prepará tu pedido" }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({ path: "work/portal-mobile.png", fullPage: true });
  await page.getByRole("button", { name: "Abrir chat con UMBRA" }).click();
  await expect(page.getByRole("log")).toContainText(
    "Podemos coordinar tu próximo pedido.",
  );
  await expect(page.getByRole("log")).not.toContainText(
    "Mensaje privado de Requiem",
  );
  await page
    .getByLabel("Mensaje", { exact: true })
    .fill("<script>window.pwned=true</script>");
  await page
    .getByRole("button", { name: "Enviar mensaje", exact: true })
    .click();
  await expect(page.getByRole("log")).toContainText(
    "<script>window.pwned=true</script>",
  );
  expect(await page.evaluate(() => (window as any).pwned)).toBeUndefined();
  const bounds = await page
    .getByRole("dialog", { name: "Chat con UMBRA", exact: true })
    .boundingBox();
  expect(bounds!.x).toBeGreaterThanOrEqual(0);
  expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(390);
  await page.screenshot({ path: "work/portal-chat-mobile.png" });
});

test("staff chat preserves the staff application and lets operators reply to each organization", async ({
  page,
}) => {
  await page.goto("./#/chats");
  await expect(
    page.getByRole("heading", { name: "Chats", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Nueva venta", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: /Requiem/ }).click();
  await expect(page.getByRole("log")).toContainText(
    "Mensaje privado de Requiem.",
  );
  await page
    .getByLabel("Mensaje", { exact: true })
    .fill("Coordinamos la entrega por acá.");
  await page
    .getByRole("button", { name: "Enviar mensaje", exact: true })
    .click();
  await expect(page.getByRole("log")).toContainText(
    "Coordinamos la entrega por acá.",
  );
  await expect(page.getByRole("log")).toContainText("MOSCU");
});

test("staff chat floating inbox persists across screens, sorts active chats and links to its exact order", async ({
  page,
}) => {
  fixtureTables.organizations.push({
    id: "quiet-org",
    name: "Sin actividad",
    code: "QUIET",
    active: true,
    notes: "",
    contact_status: "Pendiente",
  });
  fixtureTables.orders[0].status = "pending";
  fixtureMessages.push({
    id: "order-card",
    organization_id: org,
    sender_id: "fixture-customer",
    sender_name: "Families",
    sender_role: "client",
    kind: "order",
    order_id: "old-order",
    body: "Pedido realizado #42 · Pendiente",
    created_at: new Date().toISOString(),
    activity_at: new Date().toISOString(),
  });
  await page.goto("./#/products");
  await page
    .getByRole("button", { name: "Abrir chats del equipo", exact: true })
    .click();
  const dock = page.getByRole("dialog", {
    name: "Chats del equipo",
    exact: true,
  });
  await expect(dock.locator(".staff-chat-list > button b")).toHaveText([
    "Families",
    "Requiem",
  ]);
  await expect(dock).not.toContainText("Sin actividad");
  await dock.getByRole("button", { name: /Families/ }).click();
  await expect(dock).toContainText("Pedido realizado");
  await expect(dock.getByLabel("Estado del pedido: Pendiente")).toBeVisible();
  await dock
    .getByLabel("Mensaje", { exact: true })
    .fill("Borrador al cambiar de pantalla");
  await page.getByRole("link", { name: "Pedidos", exact: true }).click();
  await expect(dock.getByLabel("Mensaje", { exact: true })).toHaveValue(
    "Borrador al cambiar de pantalla",
  );
  await page.screenshot({ path: "work/chat-flotante-escritorio.png" });
  await dock.getByRole("link", { name: "Ir al pedido", exact: true }).click();
  await expect(page).toHaveURL(/#\/orders\?order=old-order$/);
  await expect(dock).toHaveCount(0);
  const ticket = page.getByRole("dialog", {
    name: "Comprobante #00042",
    exact: true,
  });
  await expect(ticket).toBeVisible();
  await expect(ticket.getByLabel("Estado del pedido: Pendiente")).toBeVisible();
  await expect(
    ticket.getByRole("link", { name: "Gestionar pedido" }),
  ).toHaveAttribute("href", /#\/sales\?edit=old-order/);
  await page.getByRole("button", { name: "Cerrar", exact: true }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await page
    .getByRole("button", { name: "Abrir chats del equipo", exact: true })
    .click();
  await expect(dock.getByLabel("Mensaje", { exact: true })).toHaveValue(
    "Borrador al cambiar de pantalla",
  );
  const bounds = await dock.boundingBox();
  expect(bounds!.x).toBeGreaterThanOrEqual(0);
  expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(390);
  expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(844);
  await page.screenshot({ path: "work/chat-flotante-celular.png" });
});

test("customer order card follows current status and opens the own order without staff controls", async ({
  page,
}) => {
  fixtureTables.orders[0].status = "pending";
  fixtureMessages.push({
    id: "order-card",
    organization_id: org,
    sender_id: "fixture-customer",
    sender_name: "Families",
    sender_role: "client",
    kind: "order",
    order_id: "old-order",
    body: "Pedido realizado #42 · Pendiente",
    created_at: new Date().toISOString(),
    activity_at: new Date().toISOString(),
  });
  await page.goto("./");
  await page
    .getByRole("button", { name: "Abrir chat con UMBRA", exact: true })
    .click();
  const chat = page.getByRole("dialog", {
    name: "Chat con UMBRA",
    exact: true,
  });
  await expect(chat.getByLabel("Estado del pedido: Pendiente")).toBeVisible();
  await expect(
    chat.getByRole("button", { name: "Confirmar pedido", exact: true }),
  ).toHaveCount(0);
  await expect(
    chat.getByRole("button", { name: "Marcar como entregado", exact: true }),
  ).toHaveCount(0);
  for (const [status, label] of [
    ["confirmed", "Confirmado"],
    ["delivered", "Entregado"],
  ]) {
    fixtureTables.orders[0].status = status;
    fixtureMessages.at(-1).activity_at = new Date().toISOString();
    await page.evaluate(() =>
      document.dispatchEvent(new Event("visibilitychange")),
    );
    await expect(chat.getByLabel("Estado del pedido: " + label)).toBeVisible();
    await expect(
      chat.getByRole("button", {
        name: /Confirmar pedido|Marcar como entregado/,
      }),
    ).toHaveCount(0);
  }
  fixtureTables.orders[0].status = "cancelled";
  fixtureMessages.at(-1).activity_at = new Date().toISOString();
  await page.evaluate(() =>
    document.dispatchEvent(new Event("visibilitychange")),
  );
  await expect(chat).toContainText("Pedido anulado");
  await expect(chat.getByLabel("Estado del pedido: Entregado")).toHaveCount(0);
  await chat.getByRole("button", { name: "Ver pedido", exact: true }).click();
  const ticket = page.getByRole("dialog", {
    name: "Comprobante #00042",
    exact: true,
  });
  await expect(ticket).toContainText("Pedido anulado");
  await expect(
    ticket.getByRole("link", { name: "Gestionar pedido" }),
  ).toHaveCount(0);
  expect(rawStaffReads).toEqual([]);
});

test("staff chat quick actions confirm and deliver in place, preserve the amount and block repeated clicks", async ({
  page,
}) => {
  fixtureTables.orders[0].status = "pending";
  fixtureMessages.push({
    id: "quick-card",
    organization_id: org,
    sender_id: "fixture-customer",
    sender_name: "Families",
    sender_role: "client",
    kind: "order",
    order_id: "old-order",
    body: "Pedido realizado #42",
    created_at: new Date().toISOString(),
  });
  await page.goto("./#/products");
  await page
    .getByRole("button", { name: "Abrir chats del equipo", exact: true })
    .click();
  const dock = page.getByRole("dialog", {
    name: "Chats del equipo",
    exact: true,
  });
  await dock.getByRole("button", { name: /Families/ }).click();
  const card = dock.locator(".chat-order-card");
  await expect(
    card.getByRole("button", { name: "Confirmar pedido", exact: true }),
  ).toBeInViewport();
  await expect(
    card.getByRole("button", { name: "Confirmar pedido", exact: true }),
  ).toBeVisible();
  await expect(
    card.getByRole("button", { name: "Marcar como entregado", exact: true }),
  ).toHaveCount(0);
  await card
    .getByRole("button", { name: "Confirmar pedido", exact: true })
    .click();
  await card.getByRole("button", { name: "Volver", exact: true }).click();
  expect(advancements).toHaveLength(0);
  await card
    .getByRole("button", { name: "Confirmar pedido", exact: true })
    .click();
  await card
    .getByRole("button", { name: "Sí, confirmar", exact: true })
    .evaluate((button: HTMLButtonElement) => {
      button.click();
      button.click();
    });
  await expect(card.getByLabel("Estado del pedido: Confirmado")).toBeVisible();
  expect(advancements).toHaveLength(1);
  expect(advancements[0]).toEqual({
    p_id: "old-order",
    p_version: 1,
    p_status: "confirmed",
  });
  await expect(card).toContainText("12.500");
  await expect(page).toHaveURL(/#\/products$/);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(
    card.getByRole("button", { name: "Marcar como entregado", exact: true }),
  ).toBeInViewport();
  await card
    .getByRole("button", { name: "Marcar como entregado", exact: true })
    .click();
  await card
    .getByRole("button", { name: "Sí, marcar entregado", exact: true })
    .click();
  await expect(card.getByLabel("Estado del pedido: Entregado")).toBeVisible();
  expect(advancements).toHaveLength(2);
  expect(advancements[1].p_version).toBe(2);
  await expect(
    card.getByRole("button", {
      name: /Confirmar pedido|Marcar como entregado/,
    }),
  ).toHaveCount(0);
  expect(fixtureTables.orders).toHaveLength(1);
  expect(fixtureMessages.filter((m) => m.kind === "order")).toHaveLength(1);
  await page.screenshot({ path: "work/acciones-pedido-chat-celular.png" });
});

test("staff chat quick action refreshes a conflicting order without retrying or changing it", async ({
  page,
}) => {
  fixtureTables.orders[0].status = "pending";
  fixtureMessages.push({
    id: "quick-card",
    organization_id: org,
    sender_id: "fixture-customer",
    sender_name: "Families",
    sender_role: "client",
    kind: "order",
    order_id: "old-order",
    body: "Pedido realizado #42",
    created_at: new Date().toISOString(),
  });
  await page.goto("./#/chats");
  await page
    .locator(".chat-inbox > button")
    .filter({ hasText: "Families" })
    .click();
  const card = page.locator(".chat-conversation .chat-order-card");
  await card
    .getByRole("button", { name: "Confirmar pedido", exact: true })
    .click();
  fixtureTables.orders[0].version = 2;
  fixtureTables.orders[0].total = 19000;
  await card
    .getByRole("button", { name: "Sí, confirmar", exact: true })
    .click();
  await expect(card.getByRole("alert")).toContainText("El pedido cambió");
  await expect(card).toContainText("19.000");
  expect(advancements).toHaveLength(1);
  expect(fixtureTables.orders[0].status).toBe("pending");
  await card
    .getByRole("button", { name: "Confirmar pedido", exact: true })
    .click();
  await card
    .getByRole("button", { name: "Sí, confirmar", exact: true })
    .click();
  await expect(card.getByLabel("Estado del pedido: Confirmado")).toBeVisible();
  expect(advancements).toHaveLength(2);
  expect(advancements[1].p_version).toBe(2);
});

test("staff chat sound preference persists per worker and can be tested and disabled", async ({
  page,
}) => {
  await page.goto("./#/products");
  await page
    .getByRole("button", { name: "Configurar avisos con sonido", exact: true })
    .click();
  let panel = page.getByRole("dialog", {
    name: "Avisos con sonido",
    exact: true,
  });
  const checkbox = () =>
    panel.getByRole("checkbox", {
      name: "Activar avisos con sonido",
      exact: true,
    });
  await expect(checkbox()).not.toBeChecked();
  await checkbox().check();
  await expect(checkbox()).toBeEnabled();
  await expect(checkbox()).toBeChecked();
  await panel
    .getByRole("button", { name: "Probar sonido", exact: true })
    .click();
  expect(fixtureTables.profiles[0].alert_sound_enabled).toBe(true);
  await page.reload();
  await page
    .getByRole("button", { name: "Configurar avisos con sonido", exact: true })
    .click();
  panel = page.getByRole("dialog", { name: "Avisos con sonido", exact: true });
  await expect(checkbox()).toBeChecked();
  await checkbox().uncheck();
  await expect(checkbox()).toBeEnabled();
  expect(fixtureTables.profiles[0].alert_sound_enabled).toBe(false);
});

test("staff chat broadcast reviews selected recipients and all active organizations before delivery", async ({
  page,
}) => {
  fixtureTables.organizations.push({
    id: "inactive",
    name: "Banda inactiva",
    code: "OFF",
    active: false,
  });
  await page.goto("./#/chats");
  await page
    .getByRole("button", { name: "Enviar comunicado", exact: true })
    .click();
  const modal = page.getByRole("dialog", {
    name: "Enviar comunicado",
    exact: true,
  });
  await expect(modal).not.toContainText("Banda inactiva");
  await expect(
    modal.getByRole("button", { name: "Revisar comunicado", exact: true }),
  ).toBeDisabled();
  await modal.getByRole("checkbox", { name: "Families", exact: true }).check();
  await modal
    .getByLabel("Mensaje del comunicado", { exact: true })
    .fill("Comunicado para Families");
  await modal
    .getByRole("button", { name: "Revisar comunicado", exact: true })
    .click();
  await expect(modal.getByLabel("Destinatarios del comunicado")).toContainText(
    "Families",
  );
  await expect(
    modal.getByLabel("Destinatarios del comunicado"),
  ).not.toContainText("Requiem");
  expect(broadcastCalls).toHaveLength(0);
  await modal.getByRole("button", { name: "Volver", exact: true }).click();
  await modal
    .getByRole("button", { name: "Seleccionar todas", exact: true })
    .click();
  await modal
    .getByRole("button", { name: "Revisar comunicado", exact: true })
    .click();
  await expect(modal.getByLabel("Destinatarios del comunicado")).toContainText(
    "Requiem",
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: "work/comunicado-revision-celular.png" });
  await modal
    .getByRole("button", { name: "Enviar a 2 organizaciones", exact: true })
    .click();
  await expect(modal).toHaveCount(0);
  expect(broadcastCalls).toHaveLength(1);
  expect(new Set(broadcastCalls[0].p_orgs)).toEqual(new Set([org, other]));
  expect(fixtureMessages.filter((m) => m.broadcast_id)).toHaveLength(2);
});

test("staff chat broadcast retry keeps its request key and never repeats private copies", async ({
  page,
}) => {
  broadcastFailure = true;
  await page.goto("./#/products");
  await page
    .getByRole("button", { name: "Abrir chats del equipo", exact: true })
    .click();
  await page
    .getByRole("button", {
      name: "Enviar comunicado a organizaciones",
      exact: true,
    })
    .click();
  const modal = page.getByRole("dialog", {
    name: "Enviar comunicado",
    exact: true,
  });
  await modal
    .getByRole("button", { name: "Seleccionar todas", exact: true })
    .click();
  await modal
    .getByLabel("Mensaje del comunicado", { exact: true })
    .fill("<script>window.pwned=true</script>");
  await modal
    .getByRole("button", { name: "Revisar comunicado", exact: true })
    .click();
  expect(await page.evaluate(() => (window as any).pwned)).toBeUndefined();
  await modal
    .getByRole("button", { name: "Enviar a 2 organizaciones", exact: true })
    .click();
  await expect(modal.getByRole("alert")).toContainText("Conexión interrumpida");
  await modal
    .getByRole("button", { name: "Enviar a 2 organizaciones", exact: true })
    .click();
  await expect(modal).toHaveCount(0);
  expect(broadcastCalls).toHaveLength(2);
  expect(broadcastCalls[0].p_request_key).toBe(broadcastCalls[1].p_request_key);
  expect(fixtureMessages.filter((m) => m.broadcast_id)).toHaveLength(2);
});
