import { describe, expect, it } from "vitest";
import {
  isCollectionFilter,
  isSearchPending,
  pushRecentSearch,
  removeRecentSearch,
  searchKey,
  shouldScheduleSearch,
} from "./search";

describe("search state helpers", () => {
  it("re-runs the same query after clearing or switching filters", () => {
    const firstKey = searchKey("songs", "test");
    expect(firstKey).toBe("songs\0test");

    expect(
      shouldScheduleSearch({
        query: "test",
        filter: "songs",
        completedKey: firstKey,
        hasError: false,
        immediate: false,
      }),
    ).toBe(false);

    // Clearing the box resets completedKey to "", so typing "test" again fetches.
    expect(
      shouldScheduleSearch({
        query: "test",
        filter: "songs",
        completedKey: "",
        hasError: false,
        immediate: false,
      }),
    ).toBe(true);

    // Switching filter changes the key, so it fetches for the new filter.
    expect(
      shouldScheduleSearch({
        query: "test",
        filter: "albums",
        completedKey: firstKey,
        hasError: false,
        immediate: false,
      }),
    ).toBe(true);

    expect(
      shouldScheduleSearch({
        query: "test",
        filter: "local",
        completedKey: "",
        hasError: false,
        immediate: true,
      }),
    ).toBe(false);
  });

  it("treats unsearched queries as pending so 'No results' never flashes before fetch", () => {
    expect(
      isSearchPending({
        query: "test",
        filter: "songs",
        completedKey: "",
        searching: false,
        debouncing: false,
        hasError: false,
      }),
    ).toBe(true);

    expect(
      isSearchPending({
        query: "test",
        filter: "songs",
        completedKey: searchKey("songs", "test"),
        searching: false,
        debouncing: false,
        hasError: false,
      }),
    ).toBe(false);

    expect(
      isSearchPending({
        query: "test",
        filter: "songs",
        completedKey: "",
        searching: false,
        debouncing: false,
        hasError: true,
      }),
    ).toBe(false);
  });

  it("identifies collection filters", () => {
    expect(isCollectionFilter("albums")).toBe(true);
    expect(isCollectionFilter("artists")).toBe(true);
    expect(isCollectionFilter("playlists")).toBe(true);
    expect(isCollectionFilter("songs")).toBe(false);
    expect(isCollectionFilter("videos")).toBe(false);
    expect(isCollectionFilter("local")).toBe(false);
  });

  it("keeps recent searches unique, trimmed, and bounded", () => {
    let list: string[] = [];
    list = pushRecentSearch(list, "a");
    expect(list).toEqual([]);

    list = pushRecentSearch(list, "  Daft Punk ");
    list = pushRecentSearch(list, "Nujabes");
    list = pushRecentSearch(list, "daft punk");
    expect(list).toEqual(["daft punk", "Nujabes"]);

    list = removeRecentSearch(list, "DAFT PUNK");
    expect(list).toEqual(["Nujabes"]);
  });
});
