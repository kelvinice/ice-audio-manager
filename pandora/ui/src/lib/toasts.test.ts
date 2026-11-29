import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LEAVE_MS, MAX_TOASTS, TOAST_MS, Toasts } from "./toasts.svelte";

describe("Toasts", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  const messages = (t: Toasts) => t.items.filter((x) => !x.leaving).map((x) => x.message);

  it("shows a toast, fades it out after its time, then removes it", () => {
    const t = new Toasts();
    t.show("Saved");
    expect(messages(t)).toEqual(["Saved"]);
    vi.advanceTimersByTime(TOAST_MS.info);
    expect(messages(t)).toEqual([]);
    expect(t.items).toHaveLength(1);
    vi.advanceTimersByTime(LEAVE_MS);
    expect(t.items).toHaveLength(0);
  });

  it("keeps errors longer", () => {
    const t = new Toasts();
    t.show("Couldn't save", { kind: "error" });
    vi.advanceTimersByTime(TOAST_MS.info + 100);
    expect(messages(t)).toEqual(["Couldn't save"]);
    vi.advanceTimersByTime(TOAST_MS.error);
    expect(messages(t)).toEqual([]);
  });

  it("updates a keyed toast in place and restarts its time", () => {
    const t = new Toasts();
    const id = t.show("Downloading 1 of 3", { key: "dl" });
    vi.advanceTimersByTime(TOAST_MS.info - 100);
    expect(t.show("Downloading 2 of 3", { key: "dl" })).toBe(id);
    vi.advanceTimersByTime(200);
    expect(messages(t)).toEqual(["Downloading 2 of 3"]);
  });

  it("shows at most three, dropping the oldest", () => {
    const t = new Toasts();
    for (let i = 0; i < MAX_TOASTS + 2; i++) t.show(`n${i}`);
    expect(messages(t)).toEqual(["n2", "n3", "n4"]);
  });

  it("waits while paused and finishes the rest after", () => {
    const t = new Toasts();
    const id = t.show("Hold me");
    vi.advanceTimersByTime(1_000);
    t.pause(id);
    vi.advanceTimersByTime(60_000);
    expect(messages(t)).toEqual(["Hold me"]);
    t.resume(id);
    vi.advanceTimersByTime(TOAST_MS.info - 1_000);
    expect(messages(t)).toEqual([]);
  });

  it("dismisses on request, once", () => {
    const t = new Toasts();
    const id = t.show("Bye");
    t.dismiss(id);
    t.dismiss(id);
    vi.advanceTimersByTime(LEAVE_MS);
    expect(t.items).toHaveLength(0);
  });
});
