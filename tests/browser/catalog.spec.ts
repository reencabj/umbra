import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";

let photoRequests: string[][] = [];
let craftWrites: Record<string, unknown>[] = [];
let productWrites: Record<string, unknown>[] = [];
let accessWrites: Record<string, unknown>[] = [];
test.beforeEach(async ({ page }, testInfo) => {
  photoRequests = [];
  craftWrites = [];
  productWrites = [];
  accessWrites = [];
  const withCrafting =
    testInfo.title.includes("crafting") ||
    testInfo.title.includes("order pricing");
  const withPhotos = testInfo.title.includes("photo cache");
  const profile = {
    id: "fixture-user",
    email: "test@example.invalid",
    enabled: true,
    role: "admin",
    pseudonym: testInfo.title.includes("pseudonym")
      ? (null as string | null)
      : ("MONACO" as string | null),
  };
  test.skip(
    Boolean(process.env.E2E_URL),
    "Isolated UI fixtures only run locally.",
  );
  const user = {
    id: "fixture-user",
    email: "test@example.invalid",
    role: "authenticated",
    aud: "authenticated",
  };
  const expires = Math.floor(Date.now() / 1000) + 3600;
  const token =
    "eyJhbGciOiJIUzI1NiJ9." +
    Buffer.from(JSON.stringify({ sub: user.id, exp: expires })).toString(
      "base64url",
    ) +
    ".fixture";
  const names = [
    "Pistola Puissance",
    "Pistola .50",
    "Balas",
    "Cargador Puissance",
    "Cargador .50",
    "Chaleco",
    "Placa azul",
  ];
  const categories = [
    "Pistolas",
    "Cargadores",
    "Balas",
    "Chalecos",
    "Placas",
  ].map((name, i) => ({
    id: "cat-" + i,
    name,
    weekly_limit: [5, 15, 250, 15, 15][i],
    active: true,
  }));
  const products = names.map((name, i) => ({
    id: "p-" + i,
    name,
    category_id: "cat-" + [0, 0, 2, 1, 1, 3, 4][i],
    active: true,
    archived: false,
    image_path: withPhotos ? `products/fixture-${i}.webp` : null,
  }));
  const organizations = ["Families", "Requiem"].map((name, i) => ({
    id: "org-" + i,
    name,
    code: name,
    active: true,
    contact_status: "Contactada",
    notes: "",
  }));
  const tables: Record<string, unknown[]> = {
    profiles: [profile],
    settings: [
      {
        id: 1,
        system_name: "UMBRA",
        reset_day: 1,
        reset_minute: 0,
        timezone: "America/Argentina/Buenos_Aires",
        washing_bps: 5000,
      },
    ],
    products,
    categories,
    organizations,
    prices: products.map((p, i) => ({
      product_id: p.id,
      white: [12500, 15000, 60, 500, 500, 300, 2000][i],
      black: [17500, 21000, 84, 700, 700, 420, 2800][i],
    })),
    combos: [
      {
        id: "combo",
        name: "Dúo",
        active: true,
        items: [
          { product_id: "p-0", quantity: 3 },
          { product_id: "p-1", quantity: 2 },
        ],
      },
    ],
    orders: [
      {
        id: "template",
        organization_id: "org-1",
        status: "cancelled",
        payment: "white",
        notes: "",
        number: 7,
        organization_name: "Requiem",
        business_date: "2026-10-27",
        occurred_at: null,
        subtotal: 67500,
        washing: 0,
        total: 67500,
        washing_bps: 0,
      },
    ],
    order_items: [
      {
        order_id: "template",
        product_id: "p-0",
        product_name: names[0],
        quantity: 3,
        unit_price: 12500,
      },
      {
        order_id: "template",
        product_id: "p-1",
        product_name: names[1],
        quantity: 2,
        unit_price: 15000,
      },
    ],
    limit_exceptions: [
      { organization_id: "org-1", category_id: "cat-0", weekly_limit: 1 },
    ],
  };
  if (withCrafting) {
    const catalog = JSON.parse(
      await readFile(
        new URL("../fixtures/crafting.json", import.meta.url),
        "utf8",
      ),
    );
    tables.products = catalog.products;
    tables.prices = catalog.prices;
  }
  if (testInfo.title.includes("order pricing")) {
    (tables.settings[0] as any).washing_bps = 4000;
    for (const price of tables.prices as any[]) price.black = price.white * 7;
  }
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
  // Intercept all Supabase requests: these tests never use or change real data.
  await page.routeWebSocket(/^wss:\/\/[^/]+\.supabase\.co\//, (socket) =>
    socket.close(),
  );
  await page.route("https://*.supabase.co/**", async (route) => {
    if (route.request().method() === "OPTIONS")
      return route.fulfill({
        status: 204,
        headers: {
          "access-control-allow-origin": "*",
          "access-control-allow-headers": "*",
        },
      });
    const url = new URL(route.request().url());
    if (url.pathname === "/functions/v1/portal-access") {
      const input = route.request().postDataJSON();
      accessWrites.push(input);
      tables.client_accounts = [
        {
          user_id: "fixture-client",
          organization_id: input.organization_id,
          username: input.username,
          enabled: input.enabled,
          created_at: new Date().toISOString(),
        },
      ];
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          username: input.username,
          enabled: input.enabled,
          created: accessWrites.length === 1,
        }),
      });
    }
    if (url.pathname === "/rest/v1/rpc/chat_inbox")
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: "[]",
      });
    if (
      withCrafting &&
      url.pathname === "/rest/v1/rpc/save_product" &&
      route.request().method() === "POST"
    ) {
      const { p } = route.request().postDataJSON();
      productWrites.push(p);
      const existing = tables.products.find((v: any) => v.id === p.id);
      Object.assign(existing!, p);
      Object.assign(
        tables.prices.find((v: any) => v.product_id === p.id)!,
        { white: p.white, black: p.white },
      );
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(p.id),
      });
    }
    if (
      withCrafting &&
      url.pathname === "/rest/v1/rpc/save_order" &&
      route.request().method() === "POST"
    ) {
      const { p } = route.request().postDataJSON();
      craftWrites.push(p);
      const items = p.items.map((line: any) => {
        const product: any = tables.products.find(
          (v: any) => v.id === line.product_id,
        );
        const price: any = tables.prices.find(
          (v: any) => v.product_id === line.product_id,
        );
        return {
          ...product,
          ...line,
          product_name: product.name,
          order_id: "craft-sale",
          unit_price: price.white,
        };
      });
      const subtotal = items.reduce(
        (a: number, i: any) => a + i.quantity * i.unit_price,
        0,
      );
      const washBps = (tables.settings[0] as any).washing_bps;
      const washing =
        p.payment === "black" ? Math.round((subtotal * washBps) / 10000) : 0;
      tables.order_items.push(...items);
      tables.orders.push({
        id: "craft-sale",
        number: 8,
        organization_id: p.organization_id,
        organization_name: "Families",
        business_date: "2026-10-27",
        occurred_at: null,
        payment: p.payment,
        status: p.status,
        subtotal,
        washing,
        washing_bps: p.payment === "black" ? washBps : 0,
        total: subtotal + washing,
        version: 1,
      });
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify("craft-sale"),
      });
    }
    if (
      url.pathname === "/rest/v1/rpc/save_pseudonym" &&
      route.request().method() === "POST"
    ) {
      const body = route.request().postDataJSON();
      expect(Object.keys(body)).toEqual(["p_pseudonym"]);
      const alias = body.p_pseudonym.trim().replace(/\s+/g, " ").toUpperCase();
      if (alias === "TOKYO")
        return route.fulfill({
          status: 409,
          contentType: "application/json",
          body: JSON.stringify({
            code: "23505",
            message: "Ese pseudónimo ya está en uso. Elegí otro.",
          }),
        });
      profile.pseudonym = alias;
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(alias),
      });
    }
    if (
      withPhotos &&
      url.pathname.startsWith("/storage/v1/object/sign/product-photos") &&
      route.request().method() === "POST"
    ) {
      const body = route.request().postDataJSON();
      const paths: string[] = body.paths || [
        url.pathname.split("/product-photos/")[1],
      ];
      photoRequests.push(paths);
      const signed = paths.map((path) => ({
        path,
        signedURL: `/object/sign/product-photos/${path}?token=fixture-${photoRequests.length}`,
        error: null,
      }));
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(body.paths ? signed : signed[0]),
      });
    }
    if (
      withPhotos &&
      url.pathname.startsWith("/storage/v1/object/sign/product-photos/") &&
      route.request().method() === "GET"
    ) {
      return route.fulfill({
        status: 200,
        contentType: "image/png",
        body: Buffer.from(
          "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aC4sAAAAASUVORK5CYII=",
          "base64",
        ),
        headers: { "cache-control": "max-age=3600" },
      });
    }
    if (route.request().method() !== "GET")
      throw Error("Unexpected backend write in UI fixture");
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(
        url.pathname.startsWith("/auth/")
          ? user
          : tables[url.pathname.split("/").at(-1)!] || [],
      ),
    });
  });
});

test("pseudonym is required once, persists after reload and can be edited without changing permissions", async ({
  page,
}) => {
  await page.goto("./#/sales");
  await expect(
    page.getByRole("heading", { name: "Elegí tu pseudónimo", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Nueva venta", exact: true }),
  ).toHaveCount(0);
  await page.getByLabel("Pseudónimo", { exact: true }).fill("tokyo");
  await page.getByRole("button", { name: "Continuar", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("ya está en uso");
  await page.getByLabel("Pseudónimo", { exact: true }).fill("monaco");
  await page.getByRole("button", { name: "Continuar", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Nueva venta", exact: true }),
  ).toBeVisible();
  await expect(page.locator(".profile-identity")).toContainText("MONACO");
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Nueva venta", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Elegí tu pseudónimo" }),
  ).toHaveCount(0);
  await page
    .getByRole("button", { name: "Cambiar pseudónimo", exact: true })
    .click();
  await page.getByLabel("Pseudónimo", { exact: true }).fill("moscu");
  await page
    .getByRole("button", { name: "Guardar pseudónimo", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator(".profile-identity")).toContainText("MOSCU");
  await expect(page.locator(".profile-identity")).toContainText(
    "Administrador",
  );
});

test("photo cache batches seven items and reuses their URLs after navigation and reload", async ({
  page,
}) => {
  await page.goto("./#/sales");
  await expect(page.locator(".product-photo")).toHaveCount(7);
  expect(photoRequests).toHaveLength(1);
  expect(photoRequests[0]).toHaveLength(7);
  const sources = await page
    .locator(".product-photo")
    .evaluateAll((images) =>
      images.map((img) => (img as HTMLImageElement).src),
    );
  await page.getByRole("link", { name: "Productos", exact: true }).click();
  await expect(page.locator(".product-photo")).toHaveCount(7);
  await page.getByRole("link", { name: "Nueva venta", exact: true }).click();
  await expect(page.locator(".product-photo")).toHaveCount(7);
  expect(photoRequests).toHaveLength(1);
  expect(
    await page
      .locator(".product-photo")
      .evaluateAll((images) =>
        images.map((img) => (img as HTMLImageElement).src),
      ),
  ).toEqual(sources);
  await page.reload();
  await expect(page.locator(".product-photo")).toHaveCount(7);
  expect(photoRequests).toHaveLength(1);
  expect(
    await page
      .locator(".product-photo")
      .evaluateAll((images) =>
        images.map((img) => (img as HTMLImageElement).src),
      ),
  ).toEqual(sources);
});

test("compact catalog blocks shared quota, typed overflow, combos and smaller organization allowances", async ({
  page,
}) => {
  await page.goto("./#/sales");
  await expect(
    page.getByRole("heading", { name: "Nueva venta", exact: true }),
  ).toBeVisible();
  await page.getByLabel("Organización", { exact: true }).selectOption("org-0");
  const a = page.getByLabel("Cantidad Pistola Puissance", { exact: true });
  const b = page.getByLabel("Cantidad Pistola .50", { exact: true });
  await a.fill("3");
  await b.fill("2");
  await expect(
    page.getByRole("button", {
      name: "Agregar Pistola Puissance",
      exact: true,
    }),
  ).toBeDisabled();
  await expect(
    page.getByRole("button", { name: "Agregar Pistola .50", exact: true }),
  ).toBeDisabled();
  await a.fill("99");
  await expect(a).toHaveValue("3");
  await expect(page.locator(".inline-error")).toHaveCount(0);
  await page
    .getByRole("button", { name: "Quitar Pistola Puissance", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Agregar Pistola .50", exact: true }),
  ).toBeEnabled();
  await page.getByRole("button", { name: "Limpiar carrito" }).click();
  await page.getByRole("button", { name: "Dúo", exact: true }).click();
  await expect(a).toHaveValue("3");
  await expect(b).toHaveValue("2");
  await expect(
    page.getByRole("button", { name: "Dúo", exact: true }),
  ).toBeDisabled();
  await page.getByLabel("Organización", { exact: true }).selectOption("org-1");
  await expect(a).toHaveValue("1");
  await expect(b).toHaveValue("0");
  await expect(
    page.getByRole("button", { name: "Agregar Pistola .50", exact: true }),
  ).toBeDisabled();
  await expect(
    page.getByRole("button", { name: "Agregar Balas", exact: true }),
  ).toBeEnabled();
  await page.goto("./#/sales?duplicate=template");
  await expect(a).toHaveValue("1");
  await expect(b).toHaveValue("0");
  const size = await page.locator(".product-card").first().boundingBox();
  expect(size!.width).toBeLessThan(190);
  expect(size!.height).toBeLessThan(210);
  await expect(page).toHaveTitle("UMBRA");
  await expect
    .poll(() =>
      page
        .locator(".sidebar .umbra-logo")
        .evaluate((img: HTMLImageElement) => img.naturalWidth),
    )
    .toBe(1254);
  await expect(
    page.getByRole("link", { name: "Stock semanal", exact: true }),
  ).toHaveCount(1);
  await expect(page.getByText("VENTAS & CUPOS", { exact: true })).toHaveCount(
    0,
  );
  await page.screenshot({ path: "work/catalog-desktop.png", fullPage: true });
  await page.goto("./#/inventory");
  await expect(
    page.getByRole("heading", { name: "Stock semanal", exact: true }),
  ).toBeVisible();
  await expect(page).toHaveURL(/#\/limits$/);
});

test("ticket includes the original logo and exports its PNG", async ({
  page,
}) => {
  await page.goto("./#/orders");
  await page.getByTitle("Ver comprobante", { exact: true }).click();
  const logo = page.locator("#ticket-export .umbra-logo");
  await expect(logo).toBeVisible();
  await expect
    .poll(() => logo.evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBe(1254);
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "PNG", exact: true }).click();
  const png = await download;
  await png.saveAs("work/ticket-logo.png");
  expect(
    (await readFile("work/ticket-logo.png")).subarray(0, 8).toString("hex"),
  ).toBe("89504e470d0a1a0a");
});

test("mobile catalog keeps three compact columns and a reachable menu", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("./#/sales");
  await expect(
    page.getByRole("heading", { name: "Nueva venta", exact: true }),
  ).toBeVisible();
  await page.getByLabel("Organización", { exact: true }).selectOption("org-0");
  await expect(page.locator(".topbar .umbra-logo")).toBeVisible();
  const first = await page.locator(".product-card").nth(0).boundingBox();
  const third = await page.locator(".product-card").nth(2).boundingBox();
  expect(first!.y).toBe(third!.y);
  expect(first!.width).toBeLessThan(120);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBeTruthy();
  await page.screenshot({ path: "work/catalog-mobile.png", fullPage: true });
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect(
    page.getByRole("button", { name: "Abrir menú" }),
  ).toBeInViewport();
});

test("crafting sale combines requirements, blocks shared quota and exports ticket and reports", async ({
  page,
}) => {
  await page.goto("./#/sales");
  await expect(page.locator(".product-card")).toHaveCount(25);
  const originals = page.locator("img.catalog-photo");
  await expect(originals).toHaveCount(22);
  await expect
    .poll(() =>
      originals.evaluateAll((images) =>
        images.every(
          (image) =>
            (image as HTMLImageElement).complete &&
            (image as HTMLImageElement).naturalWidth === 100,
        ),
      ),
    )
    .toBe(true);
  const magazines = page
    .locator(".product-card")
    .filter({ has: page.getByRole("heading", { name: /^Cargador/ }) })
    .locator("img");
  await expect(magazines).toHaveCount(9);
  expect(
    await magazines.evaluateAll((images) => [
      ...new Set(images.map((image) => image.getAttribute("src"))),
    ]),
  ).toEqual(["/umbra/catalog/originals/cargador_pistol.png"]);
  await expect(
    page
      .locator(".product-card")
      .filter({
        has: page.getByRole("heading", { name: "D&P 9", exact: true }),
      })
      .locator("img"),
  ).toHaveAttribute("src", "/umbra/catalog/originals/WEAPON_DP9.png");
  expect(photoRequests).toHaveLength(0);
  await page.getByLabel("Organización", { exact: true }).selectOption("org-0");
  await page
    .getByLabel("Cantidad Pistola Puissance", { exact: true })
    .fill("3");
  await page.getByLabel("Cantidad Pistola .50", { exact: true }).fill("2");
  const requirements = page.locator(".order-summary .crafting-summary");
  await expect(requirements).toContainText("Cobre60");
  await expect(requirements).toContainText("Hierro40");
  await expect(requirements).toContainText("Cuerpo3");
  await expect(requirements).toContainText("Cañón2");
  await expect(
    page.getByRole("button", { name: "Agregar MK26", exact: true }),
  ).toBeDisabled();
  await page.getByRole("button", { name: "Negro", exact: true }).click();
  await expect(page.locator(".grand-total")).toContainText("53.400");
  await page.screenshot({ path: "work/crafting-desktop.png", fullPage: true });
  await page
    .getByRole("button", { name: "Confirmar pedido", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Registrar venta", exact: true })
    .click();
  await expect(page.locator("#ticket-export")).toContainText("60 × Cobre");
  await expect(page.locator("#ticket-export")).toContainText("40 × Hierro");
  await expect(page.locator("#ticket-export")).toContainText("LAVADO (50%)");
  expect(craftWrites).toHaveLength(1);
  expect(craftWrites[0].items).toEqual([
    { product_id: "p-0", quantity: 3 },
    { product_id: "p-1", quantity: 2 },
  ]);
  const pngEvent = page.waitForEvent("download");
  await page.getByRole("button", { name: "PNG", exact: true }).click();
  await (await pngEvent).saveAs("work/crafting-ticket.png");
  await page.getByRole("button", { name: "Cerrar", exact: true }).click();
  await page.getByRole("link", { name: "Reportes", exact: true }).click();
  await page.getByLabel("Fecha del cierre").fill("2026-10-27");
  await page.getByRole("button", { name: "Generar reporte" }).click();
  await expect(page.locator(".report-preview")).toContainText("60 × Cobre");
  const csvEvent = page.waitForEvent("download");
  await page.getByRole("button", { name: "Descargar CSV" }).click();
  await (await csvEvent).saveAs("work/crafting-report.csv");
  expect(await readFile("work/crafting-report.csv", "utf8")).toContain(
    "60 × Cobre",
  );
  const excelEvent = page.waitForEvent("download");
  await page.getByRole("button", { name: "Descargar Excel" }).click();
  await (await excelEvent).saveAs("work/crafting-report.xlsx");
  const { default: ExcelJS } = await import("exceljs");
  const book = new ExcelJS.Workbook();
  await book.xlsx.readFile("work/crafting-report.xlsx");
  expect(book.getWorksheet("Materiales y partes")!.rowCount).toBe(5);
});

test("crafting recipes are editable and the compact mobile catalog retains three columns", async ({
  page,
}) => {
  await page.goto("./#/products");
  const row = page
    .getByRole("row")
    .filter({ has: page.getByText("Pistola Puissance", { exact: true }) });
  await row.getByRole("button", { name: "Editar", exact: true }).click();
  await page.getByLabel("Material", { exact: true }).fill("Acero");
  await page.getByLabel("Cantidad de material", { exact: true }).fill("185");
  await page.getByLabel("Parte", { exact: true }).fill("Empuñadura");
  await page.getByRole("button", { name: "Guardar", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(row).toContainText("185 × Acero");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("./#/sales");
  await page.getByLabel("Organización", { exact: true }).selectOption("org-0");
  await page
    .getByLabel("Cantidad Pistola Puissance", { exact: true })
    .fill("2");
  await expect(page.locator(".order-summary .crafting-summary")).toContainText(
    "Acero370",
  );
  const first = await page.locator(".product-card").nth(0).boundingBox();
  const third = await page.locator(".product-card").nth(2).boundingBox();
  expect(first!.y).toBe(third!.y);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
  await page.screenshot({ path: "work/crafting-mobile.png", fullPage: true });
});

test("order pricing uses only white product prices and adds forty percent once to the entire order", async ({
  page,
}) => {
  await page.goto("./#/products");
  await expect(
    page.getByRole("columnheader", { name: "Precio negro", exact: true }),
  ).toHaveCount(0);
  const ammo = page
    .getByRole("row")
    .filter({ has: page.getByText("Balas", { exact: true }) });
  await ammo.getByRole("button", { name: "Editar", exact: true }).click();
  await expect(page.getByLabel("Precio blanco", { exact: true })).toHaveValue(
    "60",
  );
  await expect(page.getByLabel(/Precio negro/)).toHaveCount(0);
  await page.getByRole("button", { name: "Guardar", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(productWrites[0]).not.toHaveProperty("black");
  await page.getByRole("link", { name: "Nueva venta", exact: true }).click();
  await page.getByLabel("Organización", { exact: true }).selectOption("org-0");
  await page
    .getByLabel("Cantidad Pistola Puissance", { exact: true })
    .fill("1");
  await page
    .getByLabel("Cantidad Cargador Puissance", { exact: true })
    .fill("1");
  await page.getByLabel("Cantidad Balas", { exact: true }).fill("10");
  await expect(page.locator(".grand-total")).toContainText("8.100");
  await page.getByRole("button", { name: "Negro", exact: true }).click();
  await expect(page.locator(".grand-total")).toContainText("11.340");
  await expect(page.locator(".summary-totals")).toContainText("3.240");
  await expect(page.locator(".summary-totals")).toContainText("40%");
  await expect(
    page
      .locator(".product-card")
      .filter({
        has: page.getByRole("heading", {
          name: "Pistola Puissance",
          exact: true,
        }),
      })
      .locator(".unit-price"),
  ).toContainText("7.000");
  await page.getByRole("button", { name: "Blanco", exact: true }).click();
  await expect(page.locator(".grand-total")).toContainText("8.100");
  await page.getByRole("button", { name: "Negro", exact: true }).click();
  await expect(page.locator(".grand-total")).toContainText("11.340");
  await page
    .getByRole("button", { name: "Confirmar pedido", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Registrar venta", exact: true })
    .click();
  await expect(page.locator("#ticket-export")).toContainText("11.340");
  await expect(page.locator("#ticket-export")).toContainText("LAVADO (40%)");
  expect(craftWrites[0]).toHaveProperty("pricing_version", 2);
});

test("administrator creates and disables a client account from its organization", async ({
  page,
}) => {
  await page.goto("./#/organizations");
  const family = page.getByRole("row").filter({ hasText: "Families" });
  await family.getByTitle("Acceso del cliente", { exact: true }).click();
  await page
    .getByLabel("Usuario de la organización", { exact: true })
    .fill("families-rp");
  await page
    .getByLabel("Contraseña inicial", { exact: true })
    .fill("Fixture-client-pass-123");
  await page.screenshot({ path: "work/portal-access-modal.png" });
  await page.getByRole("button", { name: "Crear acceso", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(accessWrites[0]).toMatchObject({
    organization_id: "org-0",
    username: "families-rp",
    enabled: true,
  });
  await family.getByTitle("Acceso del cliente", { exact: true }).click();
  await expect(page.getByLabel("Usuario de la organización")).toHaveValue(
    "families-rp",
  );
  await expect(page.getByLabel("Nueva contraseña (opcional)")).toHaveValue("");
  await page.getByLabel("Acceso habilitado").uncheck();
  await page
    .getByRole("button", { name: "Guardar acceso", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(accessWrites[1]).toMatchObject({ enabled: false, password: "" });
});
