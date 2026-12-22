import { useCallback, useEffect, useRef, useState } from "react";
import { useApp } from "../state";
import { rpc } from "./supabase";
import { createStaffSound, incomingAlert } from "./staff-sound";
import type { AlertEvent, AlertKind } from "./staff-sound";
export interface StaffSoundState {
  enabled: boolean;
  ready: boolean;
  saving: boolean;
  error: string;
  setEnabled: (value: boolean) => Promise<void>;
  test: () => Promise<void>;
}
export const silentSound: StaffSoundState = {
  enabled: false,
  ready: false,
  saving: false,
  error: "",
  setEnabled: async () => undefined,
  test: async () => undefined,
};
export function useStaffSound() {
  const { session, profile, reload } = useApp();
  const userId = session?.user.id;
  const staff = profile?.role === "admin" || profile?.role === "operator";
  const [enabled, setEnabledState] = useState(false),
    [ready, setReady] = useState(false),
    [saving, setSaving] = useState(false),
    [error, setError] = useState("");
  const engine = useRef<ReturnType<typeof createStaffSound> | null>(null),
    active = useRef(userId),
    enabledRef = useRef(enabled),
    savingRef = useRef(false);
  active.current = userId;
  enabledRef.current = enabled;
  useEffect(() => {
    setReady(false);
    setError("");
    if (!staff || !userId) return;
    const sound = createStaffSound({
      changed: (value) => {
        if (active.current === userId) setReady(value);
      },
    });
    engine.current = sound;
    return () => {
      engine.current = null;
      void sound.dispose();
    };
  }, [userId, staff]);
  useEffect(() => {
    const value = staff && !!profile?.alert_sound_enabled;
    setEnabledState(value);
    enabledRef.current = value;
    engine.current?.setEnabled(value);
  }, [userId, staff, profile?.alert_sound_enabled]);
  useEffect(() => {
    if (!staff || !userId) return;
    const signal = (event: StorageEvent) => {
      if (event.key !== "umbra-sound-pref:" + userId) return;
      const value = event.newValue === "true";
      setEnabledState(value);
      enabledRef.current = value;
      engine.current?.setEnabled(value);
    };
    const arm = () => {
      if (enabledRef.current) void engine.current?.arm().catch(() => undefined);
    };
    window.addEventListener("storage", signal);
    document.addEventListener("pointerdown", arm);
    document.addEventListener("keydown", arm);
    return () => {
      window.removeEventListener("storage", signal);
      document.removeEventListener("pointerdown", arm);
      document.removeEventListener("keydown", arm);
    };
  }, [userId, staff]);
  const setEnabled = useCallback(
    async (value: boolean) => {
      if (!staff || !userId || savingRef.current) return;
      savingRef.current = true;
      setSaving(true);
      setError("");
      const before = enabledRef.current;
      try {
        if (value) await engine.current?.arm();
        if (active.current !== userId) return;
        enabledRef.current = value;
        engine.current?.setEnabled(value);
        setEnabledState(value);
        await rpc("set_alert_sound", { p_enabled: value });
        if (active.current !== userId) return;
        try {
          localStorage.setItem("umbra-sound-pref:" + userId, String(value));
        } catch {}
        void reload();
      } catch {
        if (active.current === userId) {
          enabledRef.current = before;
          setEnabledState(before);
          engine.current?.setEnabled(before);
          setError("No se pudo guardar el sonido. Volvé a intentarlo.");
        }
      } finally {
        savingRef.current = false;
        if (active.current === userId) setSaving(false);
      }
    },
    [staff, userId, reload],
  );
  const test = useCallback(async () => {
    setError("");
    try {
      await engine.current?.arm();
      engine.current?.preview();
    } catch {
      setError("No se pudo reproducir el sonido en este navegador.");
    }
  }, []);
  const notify = useCallback(
    (event: AlertEvent) => {
      if (!staff || !userId || !enabledRef.current || !engine.current?.ready())
        return;
      const kind = incomingAlert(event, userId);
      if (!kind) return;
      const id = String(event.new.id);
      const play = async () => {
        if (active.current !== userId || !enabledRef.current) return;
        const key = "umbra-heard:" + userId;
        try {
          const recent = JSON.parse(localStorage.getItem(key) || "[]") as {
            id: string;
            at: number;
          }[];
          const valid = recent.filter((e) => Date.now() - e.at < 600000);
          if (valid.some((e) => e.id === id)) return;
          localStorage.setItem(
            key,
            JSON.stringify([...valid, { id, at: Date.now() }].slice(-256)),
          );
        } catch {}
        engine.current?.notify(id, kind as AlertKind);
      };
      if (navigator.locks)
        void navigator.locks
          .request("umbra-alert:" + userId + ":" + id, play)
          .catch(() => undefined);
      else void play();
    },
    [staff, userId],
  );
  return {
    enabled: staff && enabled,
    ready,
    saving,
    error,
    setEnabled,
    test,
    notify,
  };
}
