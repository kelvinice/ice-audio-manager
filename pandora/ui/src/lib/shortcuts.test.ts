import { describe, expect, it } from "vitest";
import { ownsKeys, shortcutFor, type KeyLike, type TargetLike } from "./shortcuts";

const key = (k: string, mods: Partial<KeyLike> = {}): KeyLike => ({
  key: k,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  shiftKey: false,
  repeat: false,
  ...mods,
});

const el = (tagName: string, role: string | null = null, isContentEditable = false): TargetLike => ({
  tagName,
  isContentEditable,
  getAttribute: (name) => (name === "role" ? role : null),
});

const body = el("BODY");

describe("shortcutFor", () => {
  it("maps the listed keys", () => {
    expect(shortcutFor(key(" "), body, false)).toBe("playPause");
    expect(shortcutFor(key("ArrowLeft"), body, false)).toBe("seekBack");
    expect(shortcutFor(key("ArrowRight"), body, false)).toBe("seekForward");
    expect(shortcutFor(key("ArrowLeft", { ctrlKey: true }), body, false)).toBe("previous");
    expect(shortcutFor(key("ArrowRight", { ctrlKey: true }), body, false)).toBe("next");
    expect(shortcutFor(key("ArrowUp", { ctrlKey: true }), body, false)).toBe("volumeUp");
    expect(shortcutFor(key("ArrowDown", { ctrlKey: true }), body, false)).toBe("volumeDown");
    expect(shortcutFor(key("M", { shiftKey: true }), body, false)).toBe("mute");
    expect(shortcutFor(key("l"), body, false)).toBe("like");
    expect(shortcutFor(key("n"), body, false)).toBe("nowPlaying");
    expect(shortcutFor(key("?", { shiftKey: true }), body, false)).toBe("help");
  });

  it("leaves Alt (Back / Forward), Ctrl+K / Ctrl+L (search) and plain arrows up / down alone", () => {
    expect(shortcutFor(key("ArrowLeft", { altKey: true }), body, false)).toBeNull();
    expect(shortcutFor(key("k", { ctrlKey: true }), body, false)).toBeNull();
    expect(shortcutFor(key("l", { ctrlKey: true }), body, false)).toBeNull();
    expect(shortcutFor(key("ArrowUp"), body, false)).toBeNull();
    expect(shortcutFor(key("x"), body, false)).toBeNull();
  });

  it("ignores held keys that would toggle over and over, but lets seeking repeat", () => {
    expect(shortcutFor(key(" ", { repeat: true }), body, false)).toBeNull();
    expect(shortcutFor(key("l", { repeat: true }), body, false)).toBeNull();
    expect(shortcutFor(key("ArrowRight", { repeat: true }), body, false)).toBe("seekForward");
  });

  it("stays out of the way of dialogs, fields, sliders and focused buttons", () => {
    expect(shortcutFor(key(" "), body, true)).toBeNull();
    expect(shortcutFor(key("l"), el("INPUT"), false)).toBeNull();
    expect(shortcutFor(key("ArrowLeft"), el("DIV", "slider"), false)).toBeNull();
    expect(shortcutFor(key(" "), el("BUTTON"), false)).toBeNull();
    expect(shortcutFor(key("ArrowLeft"), el("BUTTON"), false)).toBe("seekBack");
    expect(shortcutFor(key("m"), el("DIV", null, true), false)).toBeNull();
  });
});

describe("ownsKeys", () => {
  it("is false for nothing or non-elements", () => {
    expect(ownsKeys(null, " ")).toBe(false);
    expect(ownsKeys({}, " ")).toBe(false);
  });
});
