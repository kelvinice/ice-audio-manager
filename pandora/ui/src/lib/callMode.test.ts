import { describe, expect, it } from "vitest";
import { CallReaction } from "./callMode";

describe("CallReaction", () => {
  it("pauses a playing song for the call and plays it again after", () => {
    const r = new CallReaction();
    expect(r.change(true, "pause", true)).toEqual({ pause: true });
    expect(r.change(false, "pause", false)).toEqual({ resume: true });
  });

  it("leaves a paused song alone, and doesn't resume one the listener paused or played meanwhile", () => {
    const r = new CallReaction();
    expect(r.change(true, "pause", false)).toEqual({});
    expect(r.change(false, "pause", false)).toEqual({});
    r.change(true, "pause", true);
    r.userToggled();
    expect(r.change(false, "pause", true)).toEqual({});
  });

  it("ducks for the whole call and comes back after, even if the setting changed meanwhile", () => {
    const r = new CallReaction();
    expect(r.change(true, "duck", true)).toEqual({ duck: true });
    expect(r.change(true, "duck", true)).toEqual({});
    expect(r.change(false, "off", true)).toEqual({ duck: false });
  });

  it("does nothing when off", () => {
    const r = new CallReaction();
    expect(r.change(true, "off", true)).toEqual({});
    expect(r.change(false, "off", true)).toEqual({});
  });
});
