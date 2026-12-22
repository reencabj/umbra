import { describe, it, expect, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { portalAccessHandler } from "../../supabase/functions/portal-access/handler";
import {
  clientEmail,
  clientUsername,
} from "../../supabase/functions/_shared/client-identity";
const org = "73333333-3333-4333-8333-333333333333";
function fixture({
  role = "admin",
  enabled = true,
  valid = true,
  existing = false,
  authError = false,
} = {}) {
  const getUser = vi.fn().mockResolvedValue({
    data: {
      user: valid ? { id: "admin", email: "staff@example.invalid" } : null,
    },
    error: valid ? null : Error("bad token"),
  });
  const createUser = vi.fn().mockResolvedValue({
    data: { user: { id: "new" } },
    error: authError ? Error("private auth detail") : null,
  });
  const updateUserById = vi
    .fn()
    .mockResolvedValue({ data: { user: { id: "old" } }, error: null });
  const values: Record<string, unknown> = {
    profiles: { email: "staff@example.invalid", role, enabled },
    authorized_users: role === "client" ? null : { role, enabled },
    organizations: { id: org, active: true },
    client_accounts: existing ? { user_id: "old", organization_id: org } : null,
  };
  const from = vi.fn((table: string) => {
    const query = {
      select: () => query,
      eq: () => query,
      maybeSingle: async () => ({ data: values[table], error: null }),
    };
    return query;
  });
  const handler = portalAccessHandler({
    auth: { getUser, admin: { createUser, updateUserById } },
    from,
    rpc: vi
      .fn()
      .mockResolvedValue({ data: "fixture-one-use-token", error: null }),
  } as unknown as SupabaseClient);
  const request = (body: unknown, token = "valid") =>
    handler(
      new Request("https://example.invalid/portal-access", {
        method: "POST",
        headers: token ? { Authorization: "Bearer " + token } : {},
        body: JSON.stringify(body),
      }),
    );
  return { request, createUser, updateUserById, getUser, from };
}
const input = {
  organization_id: org,
  username: "families",
  password: "temporary-fixture-pass",
  enabled: true,
};
describe("client identity", () => {
  it("normalizes the organization username into a native Auth identifier", () =>
    expect(clientEmail("  FaMiLiEs  ")).toBe(
      "families@clientes.umbra.invalid",
    ));
  it("rejects email addresses, paths and short usernames", () => {
    for (const value of ["ab", "a@b.test", "../org", "otra banda"])
      expect(() => clientUsername(value)).toThrow();
  });
});
describe("client account provisioning authorization", () => {
  it("rejects anonymous requests before reading privileged tables", async () => {
    const f = fixture();
    expect((await f.request(input, "")).status).toBe(401);
    expect(f.from).not.toHaveBeenCalled();
  });
  it("checks real Auth identity rather than trusting a supplied JWT body", async () => {
    const f = fixture({ valid: false });
    expect((await f.request(input, "forged")).status).toBe(401);
    expect(f.createUser).not.toHaveBeenCalled();
  });
  it.each(["operator", "client"])(
    "rejects %s even with a valid Auth identity",
    async (role) => {
      const f = fixture({ role });
      expect((await f.request(input)).status).toBe(403);
      expect(f.createUser).not.toHaveBeenCalled();
      expect(f.updateUserById).not.toHaveBeenCalled();
    },
  );
  it("rejects a revoked administrator", async () => {
    const f = fixture({ enabled: false });
    expect((await f.request(input)).status).toBe(403);
  });
  it("creates only an organization account with server-managed metadata", async () => {
    const f = fixture();
    const response = await f.request({
      ...input,
      role: "admin",
      user_id: "someone-else",
    });
    expect(response.status).toBe(200);
    expect(f.createUser).toHaveBeenCalledWith({
      email: "families@clientes.umbra.invalid",
      password: input.password,
      email_confirm: true,
      app_metadata: {
        umbra_client: true,
        organization_id: org,
        username: "families",
        enabled: true,
      },
      user_metadata: { umbra_client_token: "fixture-one-use-token" },
    });
    expect(await response.text()).not.toContain(input.password);
  });
  it("can change username and disable an existing account without resetting its password", async () => {
    const f = fixture({ existing: true });
    expect(
      (
        await f.request({
          ...input,
          password: "",
          enabled: false,
          username: "families-rp",
        })
      ).status,
    ).toBe(200);
    expect(f.updateUserById).toHaveBeenCalledWith(
      "old",
      expect.objectContaining({
        email: "families-rp@clientes.umbra.invalid",
        app_metadata: expect.objectContaining({ enabled: false }),
      }),
    );
    expect(f.updateUserById.mock.calls[0][1]).not.toHaveProperty("password");
  });
  it("requires a password for a new account", async () => {
    const f = fixture();
    expect((await f.request({ ...input, password: "" })).status).toBe(400);
    expect(f.createUser).not.toHaveBeenCalled();
  });
  it("does not expose private Auth error details", async () => {
    const f = fixture({ authError: true });
    const response = await f.request(input);
    expect(response.status).toBe(400);
    expect(await response.text()).not.toContain("private auth detail");
  });
});
