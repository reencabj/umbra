import { useState } from "react";
import { ArrowRight } from "lucide-react";
import { toast } from "sonner";
import { db, configured } from "../lib/supabase";
import { errorMessage, Field } from "../components/ui";
import AuthLayout from "../components/AuthLayout";
import { clientEmail } from "../lib/client-access";
export default function Login() {
  const [mode, setMode] = useState<"login" | "signup" | "recover">("login");
  const [client, setClient] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      if (mode === "recover") {
        const { error } = await db.auth.resetPasswordForEmail(email, {
          redirectTo: window.location.origin + import.meta.env.BASE_URL,
        });
        if (error) throw error;
        toast.success(
          "Si la cuenta existe, recibirás un enlace para recuperar el acceso.",
        );
      } else if (mode === "signup") {
        const { error } = await db.auth.signUp({
          email,
          password,
          options: {
            emailRedirectTo: window.location.origin + import.meta.env.BASE_URL,
          },
        });
        if (error) throw error;
        toast.success(
          "Revisá tu correo para confirmar la cuenta antes de ingresar.",
        );
        setMode("login");
      } else {
        const { error } = await db.auth.signInWithPassword({
          email: client ? clientEmail(email) : email,
          password,
        });
        if (error)
          throw client ? Error("Usuario o contraseña incorrectos.") : error;
      }
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <AuthLayout
      title={
        mode === "signup"
          ? "Activar mi cuenta"
          : mode === "recover"
            ? "Recuperar acceso"
            : "Bienvenido de nuevo"
      }
      description={
        client
          ? "Ingresá con el acceso de tu organización."
          : mode === "signup"
            ? "Usá un correo autorizado por el administrador."
            : mode === "recover"
              ? "Te enviaremos un enlace de recuperación."
              : "Acceso para miembros de UMBRA."
      }
    >
      {mode === "login" && (
        <div className="segmented login-audience" aria-label="Tipo de acceso">
          <button
            type="button"
            className={!client ? "selected" : ""}
            onClick={() => {
              setClient(false);
              setEmail("");
              setPassword("");
            }}
          >
            Equipo
          </button>
          <button
            type="button"
            className={client ? "selected" : ""}
            onClick={() => {
              setClient(true);
              setEmail("");
              setPassword("");
            }}
          >
            Organización
          </button>
        </div>
      )}
      <form className="auth-form" onSubmit={(e) => void submit(e)}>
        {!configured && (
          <div className="inline-error">
            Falta conectar el proyecto de Supabase. Configurá las variables
            públicas y volvé a compilar.
          </div>
        )}
        <Field
          label={client ? "Usuario de la organización" : "Correo electrónico"}
        >
          <input
            type={client ? "text" : "email"}
            autoComplete={client ? "username" : "email"}
            placeholder={
              client ? "usuario de tu organización" : "tu@correo.com"
            }
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </Field>
        {mode !== "recover" && (
          <Field label="Contraseña">
            <input
              type="password"
              autoComplete={
                mode === "signup" ? "new-password" : "current-password"
              }
              required
              minLength={mode === "signup" ? 12 : 1}
              placeholder={
                mode === "signup" ? "Al menos 12 caracteres" : "Tu contraseña"
              }
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </Field>
        )}
        <button className="btn primary full" disabled={busy || !configured}>
          {busy
            ? "Procesando…"
            : mode === "signup"
              ? "Activar cuenta"
              : mode === "recover"
                ? "Enviar enlace"
                : "Ingresar"}
          <ArrowRight size={17} />
        </button>
      </form>
      {!client && (
        <footer
          className={"auth-actions " + (mode !== "login" ? "single" : "")}
        >
          <button
            className="text-link"
            type="button"
            onClick={() => setMode(mode === "login" ? "signup" : "login")}
          >
            {mode === "login" ? "Activar cuenta" : "Volver al inicio de sesión"}
          </button>
          {mode === "login" && (
            <button
              className="text-link muted"
              type="button"
              onClick={() => setMode("recover")}
            >
              Olvidé mi contraseña
            </button>
          )}
        </footer>
      )}
      {client && (
        <p className="hint auth-client-help">
          Si necesitás recuperar el acceso, contactá al equipo de UMBRA.
        </p>
      )}
    </AuthLayout>
  );
}
