import { db } from "./supabase";
export {
  clientEmail,
  clientUsername,
} from "../../supabase/functions/_shared/client-identity";

export async function saveClientAccess(input: {
  organization_id: string;
  username: string;
  password: string;
  enabled: boolean;
}) {
  const { data, error } = await db.functions.invoke("portal-access", {
    body: input,
  });
  if (error) {
    let message = "No se pudo guardar el acceso de la organización.";
    try {
      const details = await error.context?.json();
      if (details?.error) message = details.error;
    } catch {
      /* Keep the safe message. */
    }
    throw Error(message);
  }
  return data as { username: string; enabled: boolean; created: boolean };
}
