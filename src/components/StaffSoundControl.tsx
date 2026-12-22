import { useState, useRef, useEffect } from "react";
import { Volume2, VolumeX, Play, X } from "lucide-react";
import { useChatInbox } from "../lib/chat";
export default function StaffSoundControl() {
  const { sound } = useChatInbox();
  const [open, setOpen] = useState(false),
    root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", key);
    };
  }, [open]);
  return (
    <div className="staff-sound" ref={root}>
      <button
        className="icon-button"
        aria-label="Configurar avisos con sonido"
        title={
          sound.enabled
            ? "Avisos con sonido activados"
            : "Avisos con sonido desactivados"
        }
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        {sound.enabled ? <Volume2 size={18} /> : <VolumeX size={18} />}
      </button>
      {open && (
        <section
          className="sound-panel"
          role="dialog"
          aria-label="Avisos con sonido"
        >
          <header>
            <h2>Avisos con sonido</h2>
            <button
              className="icon-button"
              aria-label="Cerrar configuración de sonido"
              onClick={() => setOpen(false)}
            >
              <X size={16} />
            </button>
          </header>
          <label className="check">
            <input
              type="checkbox"
              checked={sound.enabled}
              disabled={sound.saving}
              onChange={(e) => void sound.setEnabled(e.target.checked)}
            />
            Activar avisos con sonido
          </label>
          <p>
            Pedidos nuevos y mensajes de organizaciones. Se guarda para tu
            usuario.
          </p>
          {sound.enabled && !sound.ready && (
            <p className="sound-hint">
              Hacé clic en Probar sonido para habilitarlo en esta sesión.
            </p>
          )}
          <button
            className="btn small"
            disabled={!sound.enabled || sound.saving}
            onClick={() => void sound.test()}
          >
            <Play size={14} />
            Probar sonido
          </button>
          {sound.error && (
            <p role="alert" className="inline-error">
              {sound.error}
            </p>
          )}
        </section>
      )}
    </div>
  );
}
