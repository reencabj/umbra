import type { SupabaseClient } from "@supabase/supabase-js";
import { clientEmail, clientUsername } from "../_shared/client-identity.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

export function portalAccessHandler(service: SupabaseClient) {
  const response = (status: number, data: unknown) =>
    new Response(JSON.stringify(data), {
      status,
      headers: {
        ...cors,
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      },
    });
  return async (request: Request) => {
    if (request.method === "OPTIONS")
      return new Response("ok", { headers: cors });
    if (request.method !== "POST")
      return response(405, { error: "Método no permitido." });
    try {
      const authorization = request.headers.get("Authorization") || "";
      if (!authorization.startsWith("Bearer "))
        return response(401, { error: "Iniciá sesión como administrador." });
      const { data: identity, error: identityError } =
        await service.auth.getUser(authorization.slice(7));
      if (identityError || !identity.user?.id || !identity.user.email)
        return response(401, { error: "Tu sesión venció. Volvé a ingresar." });
      const { data: profile, error: profileError } = await service
        .from("profiles")
        .select("role,enabled,email")
        .eq("id", identity.user.id)
        .maybeSingle();
      const { data: allowed, error: allowedError } = await service
        .from("authorized_users")
        .select("role,enabled")
        .eq("email", identity.user.email.toLowerCase())
        .maybeSingle();
      if (
        profileError ||
        allowedError ||
        profile?.role !== "admin" ||
        !profile.enabled ||
        allowed?.role !== "admin" ||
        !allowed.enabled ||
        profile.email !== identity.user.email.toLowerCase()
      )
        return response(403, {
          error: "Solo un administrador puede gestionar estos accesos.",
        });

      const raw = await request.text();
      if (raw.length > 4096)
        return response(400, { error: "Solicitud demasiado grande." });
      const input = JSON.parse(raw);
      const organizationId = String(input.organization_id || "");
      if (
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
          organizationId,
        )
      )
        return response(400, { error: "Seleccioná una organización." });
      const username = clientUsername(String(input.username || ""));
      const password = String(input.password || "");
      if (password && (password.length < 12 || password.length > 128))
        return response(400, {
          error: "La contraseña debe tener entre 12 y 128 caracteres.",
        });
      const { data: organization, error: orgError } = await service
        .from("organizations")
        .select("id,active")
        .eq("id", organizationId)
        .maybeSingle();
      if (orgError || !organization?.active)
        return response(400, { error: "La organización no está activa." });
      const { data: account, error: accountError } = await service
        .from("client_accounts")
        .select("user_id,organization_id")
        .eq("organization_id", organizationId)
        .maybeSingle();
      if (accountError) throw Error("No se pudo consultar el acceso.");
      if (!account && !password)
        return response(400, {
          error: "Ingresá una contraseña para crear el acceso.",
        });
      const metadata = {
        umbra_client: true,
        organization_id: organizationId,
        username,
        enabled: input.enabled !== false,
      };
      let provisioningToken: string | undefined;
      if (!account) {
        const prepared = await service.rpc("prepare_client_account", {
          p_actor: identity.user.id,
          p_org: organizationId,
          p_username: username,
          p_enabled: metadata.enabled,
        });
        if (prepared.error || !prepared.data)
          throw Error("No se pudo preparar el acceso.");
        provisioningToken = prepared.data as string;
      }
      // Auth and its database trigger update credentials, username and permissions atomically.
      const result = account
        ? await service.auth.admin.updateUserById(account.user_id, {
            email: clientEmail(username),
            email_confirm: true,
            app_metadata: metadata,
            ...(password ? { password } : {}),
          })
        : await service.auth.admin.createUser({
            email: clientEmail(username),
            password,
            email_confirm: true,
            app_metadata: metadata,
            user_metadata: { umbra_client_token: provisioningToken },
          });
      if (result.error)
        return response(400, {
          error:
            "No se pudo guardar el acceso. Revisá si ese usuario ya está en uso y comprobá la contraseña.",
        });
      return response(200, {
        username,
        enabled: metadata.enabled,
        created: !account,
      });
    } catch (error) {
      const message =
        error instanceof Error && error.message.startsWith("El usuario debe")
          ? error.message
          : "No se pudo procesar la solicitud.";
      return response(400, { error: message });
    }
  };
}
