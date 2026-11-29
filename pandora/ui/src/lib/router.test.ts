import { describe, expect, it } from "vitest";
import { Router, sameRoute, type Route } from "./router.svelte";
import type { CollectionCard } from "./types";

const card = (browseId: string) => ({ browseId }) as CollectionCard;

describe("Router", () => {
  it("records pages for Back and Forward", () => {
    const r = new Router();
    r.navigate("search");
    r.navigate("library", "p1");
    expect(r.route).toMatchObject({ tab: "library", playlistId: "p1" });
    r.goBack();
    expect(r.route.tab).toBe("search");
    r.goBack();
    expect(r.route.tab).toBe("home");
    expect(r.canBack).toBe(false);
    r.goForward();
    expect(r.route.tab).toBe("search");
    expect(r.canForward).toBe(true);
  });

  it("drops Forward after a new page", () => {
    const r = new Router();
    r.navigate("search");
    r.goBack();
    r.navigate("settings");
    expect(r.canForward).toBe(false);
  });

  it("doesn't record the same page twice", () => {
    const r = new Router();
    r.navigate("search");
    r.navigate("search");
    r.goBack();
    expect(r.route.tab).toBe("home");
    expect(r.canBack).toBe(false);
  });

  it("opens a Library tab and closes an open collection", () => {
    const r = new Router();
    r.go({ collection: card("c1") });
    r.openLibrary("offline");
    expect(r.route).toEqual({ tab: "library", playlistId: null, collection: null, libraryTab: "offline" });
  });

  it("keeps at most 50 pages of history", () => {
    const r = new Router();
    for (let i = 0; i < 60; i++) r.navigate("library", `p${i}`);
    let steps = 0;
    while (r.canBack) {
      r.goBack();
      steps += 1;
    }
    expect(steps).toBe(50);
  });
});

describe("sameRoute", () => {
  const base: Route = { tab: "home", playlistId: null, collection: null, libraryTab: "liked" };

  it("compares collections by id and the Library tab only on the Library page", () => {
    expect(sameRoute({ ...base, collection: card("a") }, { ...base, collection: card("a") })).toBe(true);
    expect(sameRoute({ ...base, collection: card("a") }, { ...base, collection: card("b") })).toBe(false);
    expect(sameRoute(base, { ...base, libraryTab: "local" })).toBe(true);
    expect(sameRoute({ ...base, tab: "library" }, { ...base, tab: "library", libraryTab: "local" })).toBe(false);
  });
});
