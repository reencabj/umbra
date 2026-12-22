import { describe, it, expect, vi, afterEach } from "vitest";
import { incomingAlert, createStaffSound } from "./staff-sound";
const event = (patch: Record<string, unknown> = {}, eventType = "INSERT") => ({
  eventType,
  new: {
    id: "a",
    sender_id: "customer",
    sender_role: "client",
    kind: "text",
    ...patch,
  },
});
describe("incoming staff alerts", () => {
  it("distinguishes orders and inbound customer text", () => {
    expect(incomingAlert(event(), "staff")).toBe("message");
    expect(incomingAlert(event({ kind: "order" }), "staff")).toBe("order");
  });
  it("ignores own actions, status updates and outgoing team communications", () => {
    expect(incomingAlert(event({ sender_id: "staff" }), "staff")).toBeNull();
    expect(incomingAlert(event({}, "UPDATE"), "staff")).toBeNull();
    expect(
      incomingAlert(
        event({ sender_role: "operator", broadcast_id: "b" }),
        "staff",
      ),
    ).toBeNull();
  });
});
function fixture() {
  const starts: number[] = [];
  const state = {
    state: "suspended",
    currentTime: 0,
    destination: {},
    onstatechange: null as (() => void) | null,
    resume: vi.fn(async () => {
      state.state = "running";
      state.onstatechange?.();
    }),
    close: vi.fn(async () => {
      state.state = "closed";
    }),
    createOscillator: () => ({
      type: "sine",
      frequency: { setValueAtTime: vi.fn() },
      connect: vi.fn(),
      disconnect: vi.fn(),
      start: () => starts.push(Date.now()),
      stop: vi.fn(),
      onended: null,
    }),
    createGain: () => ({
      gain: {
        setValueAtTime: vi.fn(),
        linearRampToValueAtTime: vi.fn(),
        exponentialRampToValueAtTime: vi.fn(),
      },
      connect: vi.fn(),
      disconnect: vi.fn(),
    }),
  };
  const sound = createStaffSound({
    context: () => state as unknown as AudioContext,
  });
  return { sound, state, starts };
}
afterEach(() => vi.useRealTimers());
describe("staff sound playback", () => {
  it("requires both explicit activation and an enabled preference", async () => {
    const { sound, starts } = fixture();
    sound.notify("a", "message");
    expect(starts).toHaveLength(0);
    await sound.arm();
    sound.notify("b", "message");
    expect(starts).toHaveLength(0);
    sound.setEnabled(true);
    sound.notify("c", "message");
    expect(starts).toHaveLength(1);
    await sound.dispose();
  });
  it("deduplicates repeated packets and ignores them after mute", async () => {
    const { sound, starts } = fixture();
    await sound.arm();
    sound.setEnabled(true);
    sound.notify("a", "message");
    sound.notify("a", "message");
    sound.setEnabled(false);
    sound.notify("b", "order");
    expect(starts).toHaveLength(1);
    await sound.dispose();
  });
  it("coalesces bursts and gives a pending order priority", async () => {
    vi.useFakeTimers();
    const { sound, starts } = fixture();
    await sound.arm();
    sound.setEnabled(true);
    sound.notify("a", "message");
    sound.notify("b", "message");
    sound.notify("c", "order");
    sound.notify("d", "message");
    expect(starts).toHaveLength(1);
    vi.advanceTimersByTime(2000);
    expect(starts).toHaveLength(3);
    await sound.dispose();
  });
  it("cancels delayed tones when disabled or logged out", async () => {
    vi.useFakeTimers();
    const { sound, starts } = fixture();
    await sound.arm();
    sound.setEnabled(true);
    sound.notify("a", "message");
    sound.notify("b", "order");
    sound.setEnabled(false);
    vi.advanceTimersByTime(4000);
    expect(starts).toHaveLength(1);
    await sound.dispose();
    expect(sound.ready()).toBe(false);
  });
});
