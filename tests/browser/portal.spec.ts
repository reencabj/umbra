import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
let submissions: Record<string, unknown>[] = [];
let loginPayload: Record<string, unknown> | null = null;
let rawStaffReads: string[] = [];
const org = "73333333-3333-4333-8333-333333333333";
const other = "74444444-4444-4444-8444-444444444444";

test.beforeEach(async ({ page }, info) => {
  test.skip(Boolean(process.env.E2E_URL), "Isolated fixtures only.");
  submissions = [];
  loginPayload = null;
  rawStaffReads = [];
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
    if (url.pathname === "/rest/v1/rpc/chat_inbox")
      return json(
        (staff ? tables.organizations : [tables.organizations[0]]).map(
          (row: any) => ({
            organization_id: row.id,
            organization_name: row.name,
            last_message:
              messages.filter((m) => m.organization_id === row.id).at(-1)
                ?.body || null,
            last_at:
              messages.filter((m) => m.organization_id === row.id).at(-1)
                ?.created_at || null,
            unread: read.has(row.id) ? 0 : 1,
          }),
        ),
      );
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
