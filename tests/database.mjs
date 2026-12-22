import { PGlite } from "@electric-sql/pglite";
import { readFile, readdir } from "node:fs/promises";
const db = new PGlite();
try {
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls; create schema auth; create schema storage;
 create table auth.users(id uuid primary key,email text,raw_app_meta_data jsonb not null default '{}'::jsonb,raw_user_meta_data jsonb not null default '{}'::jsonb);
 create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
 grant usage on schema auth to authenticated; grant execute on function auth.uid() to authenticated;
 create table storage.buckets(id text primary key,name text,public boolean,file_size_limit int,allowed_mime_types text[]);
 create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text);
 alter table storage.objects enable row level security;`);
  const files = (await readdir("supabase/migrations"))
    .filter((f) => f.endsWith(".sql"))
    .sort();
  for (const file of files) {
    const migrated = await db.exec(
      await readFile("supabase/migrations/" + file, "utf8"),
    );
    console.log("Applied", file, migrated.length, "statements");
  }
  const products = await db.query(
    "select count(*)::int n from public.products",
  );
  if (products.rows[0].n !== 25)
    throw Error("Migration did not seed 25 distinct products");
  const result = await db.exec(await readFile("tests/invariants.sql", "utf8"));
  if (
    !result.some((x) =>
      x.rows?.some((row) => row.result === "ALL DATABASE ASSERTIONS PASSED"),
    )
  )
    throw Error("Database assertions did not complete");
  console.log(
    "PostgreSQL invariants: " +
      result
        .filter((x) => x.rows?.some((row) => row.result))
        .map((x) => JSON.stringify(x.rows))
        .join("\n"),
  );
  console.log(
    "PASS: schema, prices, shared quotas, accumulated quotas, stock, edits, cancellation, history, RLS, idempotency and weekly reset.",
  );
  const crafting = await db.exec(await readFile("tests/crafting.sql", "utf8"));
  if (
    !crafting.some((x) =>
      x.rows?.some((r) => r.result === "ALL CRAFTING ASSERTIONS PASSED"),
    )
  )
    throw Error("Crafting assertions did not complete");
  const catalogFile = files.find((f) => f.endsWith("_crafting_catalog.sql"));
  await db.exec(await readFile("supabase/migrations/" + catalogFile, "utf8"));
  if (
    (await db.query("select count(*)::int n from public.products")).rows[0]
      .n !== 25
  )
    throw Error("Catalog seed duplicated products");
  console.log(
    "PASS: crafting snapshots, exact quantities, permissions, legacy compatibility and catalog idempotency.",
  );
  const pricing = await db.exec(await readFile("tests/pricing.sql", "utf8"));
  if (
    !pricing.some((x) =>
      x.rows?.some((r) => r.result === "ALL PRICING ASSERTIONS PASSED"),
    )
  )
    throw Error("Order pricing assertions did not complete");
  console.log(
    "PASS: white-price subtotal plus one order-level washing, ignored legacy prices, historical snapshots and stale-client protection.",
  );
  const portal = await db.exec(await readFile("tests/portal.sql", "utf8"));
  if (
    !portal.some((x) =>
      x.rows?.some((r) => r.result === "ALL PORTAL ASSERTIONS PASSED"),
    )
  )
    throw Error("Portal assertions did not complete");
  console.log(
    "PASS: customer isolation, curated history, server-owned pending orders, chat isolation, unread receipts and immediate revocation.",
  );
  const orderChat = await db.exec(
    await readFile("tests/order-chat.sql", "utf8"),
  );
  if (
    !orderChat.some((x) =>
      x.rows?.some((r) => r.result === "ALL ORDER CHAT ASSERTIONS PASSED"),
    )
  )
    throw Error("Order chat assertions did not complete");
  console.log(
    "PASS: atomic order cards, idempotency, current states, activity ordering, unread staff updates, permissions and organization reassignment.",
  );
  const quick = await db.exec(
    await readFile("tests/quick-order-status.sql", "utf8"),
  );
  if (
    !quick.some((x) =>
      x.rows?.some((r) => r.result === "ALL QUICK STATUS ASSERTIONS PASSED"),
    )
  )
    throw Error("Quick status assertions did not complete");
  console.log(
    "PASS: staff-only quick confirmation/delivery, stale-version rejection, legal transitions, unchanged historical prices/recipes and no repeated quota or billing.",
  );
  const staffMessages = await db.exec(
    await readFile("tests/staff-audio-broadcasts.sql", "utf8"),
  );
  if (
    !staffMessages.some((x) =>
      x.rows?.some((r) => r.result === "ALL STAFF MESSAGING ASSERTIONS PASSED"),
    )
  )
    throw Error("Staff messaging assertions did not complete");
  console.log(
    "PASS: personal sound preferences, staff-only broadcasts, recipient isolation, atomic delivery, retries and content integrity.",
  );
} catch (error) {
  console.error(
    "DATABASE VALIDATION FAILED:",
    error.message,
    error.code || "",
    error.where || "",
  );
  process.exitCode = 1;
} finally {
  await db.close();
}
