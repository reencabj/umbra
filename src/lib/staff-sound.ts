export type AlertKind = "message" | "order";
export interface AlertEvent {
  eventType: string;
  new: Record<string, unknown>;
}
export function incomingAlert(
  event: AlertEvent,
  userId: string,
): AlertKind | null {
  if (
    event.eventType !== "INSERT" ||
    event.new.sender_id === userId ||
    typeof event.new.id !== "string"
  )
    return null;
  if (event.new.kind === "order") return "order";
  return event.new.sender_role === "client" &&
    (!event.new.kind || event.new.kind === "text")
    ? "message"
    : null;
}
export function createStaffSound(
  options: {
    context?: () => AudioContext;
    changed?: (ready: boolean) => void;
  } = {},
) {
  let context: AudioContext | undefined,
    enabled = false,
    timer: ReturnType<typeof setTimeout> | undefined,
    pending: AlertKind | undefined,
    last = -Infinity;
  const seen = new Set<string>();
  const ready = () => context?.state === "running";
  const play = (kind: AlertKind) => {
    if (!ready() || !context) return;
    const notes =
      kind === "order"
        ? [
            [740, 0, 0.12],
            [1040, 0.16, 0.18],
          ]
        : [[830, 0, 0.18]];
    for (const [frequency, offset, length] of notes) {
      const oscillator = context.createOscillator(),
        gain = context.createGain(),
        start = context.currentTime + offset;
      oscillator.type = "sine";
      oscillator.frequency.setValueAtTime(frequency, start);
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(0.055, start + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start(start);
      oscillator.stop(start + length + 0.01);
      oscillator.onended = () => {
        oscillator.disconnect();
        gain.disconnect();
      };
    }
    last = Date.now();
  };
  const clear = () => {
    if (timer) clearTimeout(timer);
    timer = undefined;
    pending = undefined;
  };
  return {
    ready,
    setEnabled(value: boolean) {
      enabled = value;
      if (!value) clear();
    },
    async arm() {
      context ||= options.context ? options.context() : new AudioContext();
      context.onstatechange = () => options.changed?.(ready());
      if (context.state !== "running") await context.resume();
      options.changed?.(ready());
      if (!ready())
        throw Error(
          "Hacé clic en Probar sonido para habilitar los avisos en esta sesión.",
        );
    },
    preview() {
      play("message");
    },
    notify(id: string, kind: AlertKind) {
      if (!enabled || !ready() || seen.has(id)) return;
      seen.add(id);
      if (seen.size > 512) seen.delete(seen.values().next().value!);
      const delay = 2000 - (Date.now() - last);
      if (delay <= 0) {
        play(kind);
        return;
      }
      pending = pending === "order" || kind === "order" ? "order" : "message";
      if (!timer)
        timer = setTimeout(() => {
          timer = undefined;
          const next = pending;
          pending = undefined;
          if (enabled && next) play(next);
        }, delay);
    },
    async dispose() {
      enabled = false;
      clear();
      seen.clear();
      if (context) {
        context.onstatechange = null;
        await context.close().catch(() => undefined);
      }
      options.changed?.(false);
    },
  };
}
