import { useState } from "react";
import { Eye, EyeOff, Copy, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { useApp } from "../state";
import type { Organization } from "../lib/types";
import { saveClientAccess, clientUsername } from "../lib/client-access";
import { Modal, Field, Submit, errorMessage, copy } from "./ui";
export default function ClientAccessModal({
  organization,
  onClose,
}: {
  organization: Organization;
  onClose: () => void;
}) {
  const { data, reload } = useApp();
  const existing = data!.clients.find(
    (c) => c.organization_id === organization.id,
  );
  const [username, setUsername] = useState(
    existing?.username ||
      organization.code
        .toLowerCase()
        .replace(/[^a-z0-9_-]/g, "")
        .slice(0, 32),
  );
  const [password, setPassword] = useState("");
  const [enabled, setEnabled] = useState(existing?.enabled ?? true);
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await saveClientAccess({
        organization_id: organization.id,
        username: clientUsername(username),
        password,
        enabled,
      });
      await reload();
      toast.success(
        existing ? "Acceso actualizado" : "Acceso de la organización creado",
      );
      onClose();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  const generate = () => {
    const bytes = crypto.getRandomValues(new Uint8Array(20));
    const alphabet =
      "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!_-";
    setPassword([...bytes].map((n) => alphabet[n % alphabet.length]).join(""));
    setShow(true);
  };
  return (
    <Modal
      title={"Acceso · " + organization.name}
      onClose={() => !busy && onClose()}
    >
      <form className="form-stack" onSubmit={(e) => void save(e)}>
        <Field label="Usuario de la organización">
          <input
            required
            minLength={3}
            maxLength={32}
            pattern="[a-zA-Z0-9][a-zA-Z0-9_-]{2,31}"
            autoComplete="off"
            disabled={busy}
            value={username}
            onChange={(e) => setUsername(e.target.value.toLowerCase())}
          />
        </Field>
        <div className="password-row">
          <Field
            label={
              existing ? "Nueva contraseña (opcional)" : "Contraseña inicial"
            }
          >
            <input
              type={show ? "text" : "password"}
              disabled={busy}
              required={!existing}
              minLength={12}
              maxLength={128}
              autoComplete="new-password"
              placeholder={
                existing
                  ? "Conservar la contraseña actual"
                  : "Al menos 12 caracteres"
              }
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </Field>
          <button
            type="button"
            className="icon-button"
            aria-label={show ? "Ocultar contraseña" : "Mostrar contraseña"}
            disabled={busy}
            onClick={() => setShow(!show)}
          >
            {show ? <EyeOff size={17} /> : <Eye size={17} />}
          </button>
        </div>
        <div className="row-actions">
          <button
            type="button"
            className="btn small"
            onClick={generate}
            disabled={busy}
          >
            <RefreshCw size={14} />
            Generar contraseña
          </button>
          {password && (
            <button
              type="button"
              className="btn small"
              disabled={busy}
              onClick={() =>
                void copy(
                  `Organización: ${organization.name}\nUsuario: ${username}\nContraseña: ${password}\nAcceso: ${window.location.origin}${import.meta.env.BASE_URL}`,
                )
              }
            >
              <Copy size={14} />
              Copiar acceso
            </button>
          )}
        </div>
        <label className="check">
          <input
            type="checkbox"
            disabled={busy}
            checked={enabled}
            onChange={(e) => setEnabled(e.target.checked)}
          />
          Acceso habilitado
        </label>
        <p className="hint">
          Este acceso permite ver y pedir únicamente para {organization.name}.
          Compartí las credenciales con su responsable.
        </p>
        {error && (
          <div className="inline-error" role="alert">
            {error}
          </div>
        )}
        <div className="modal-actions">
          <button
            type="button"
            className="btn"
            disabled={busy}
            onClick={onClose}
          >
            Cancelar
          </button>
          <Submit
            busy={busy}
            label={existing ? "Guardar acceso" : "Crear acceso"}
          />
        </div>
      </form>
    </Modal>
  );
}
