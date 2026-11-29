import { describe, expect, it } from "vitest";
import { track } from "../test/tracks";
import { addedAt, folderGroups, folderNames, fullOrder, moveItem, sortedIds } from "./playlistEdit";
import type { Playlist } from "./types";

const pl = (id: string, folder: string | null = null): Playlist => ({
  id,
  name: id,
  trackIds: [],
  createdAtMs: 0,
  link: null,
  folder,
});

describe("moveItem", () => {
  it("moves down, up, clamps, and leaves bad moves alone", () => {
    expect(moveItem(["a", "b", "c", "d"], 0, 2)).toEqual(["b", "c", "a", "d"]);
    expect(moveItem(["a", "b", "c", "d"], 3, 1)).toEqual(["a", "d", "b", "c"]);
    expect(moveItem(["a", "b", "c"], 0, 99)).toEqual(["b", "c", "a"]);
    const same = ["a", "b"];
    expect(moveItem(same, 1, 1)).toBe(same);
    expect(moveItem(same, 5, 0)).toBe(same);
  });
});

describe("sortedIds", () => {
  const tracks = [
    track("1", { title: "beta", artist: "Zed", album: "B", durationMs: 200 }),
    track("2", { title: "Alpha", artist: "amy", album: "A", durationMs: null }),
    track("3", { title: "track 10", artist: "Amy", album: "A", durationMs: 100 }),
    track("4", { title: "track 9", artist: "Bo", album: "C", durationMs: 150 }),
  ];

  it("sorts by title naturally and case-insensitively", () => {
    expect(sortedIds(tracks, "title")).toEqual(["2", "1", "4", "3"]);
  });

  it("sorts by artist then title, album then title, and length with unknown last", () => {
    expect(sortedIds(tracks, "artist")).toEqual(["2", "3", "4", "1"]);
    expect(sortedIds(tracks, "album")).toEqual(["2", "3", "1", "4"]);
    expect(sortedIds(tracks, "duration")).toEqual(["3", "4", "1", "2"]);
  });

  it("reverses", () => {
    expect(sortedIds(tracks, "reverse")).toEqual(["4", "3", "2", "1"]);
  });

  it("sorts by date added, newest first, ties in place", () => {
    const dates: Record<string, number> = { "1": 10, "2": 30, "3": 10, "4": 20 };
    expect(sortedIds(tracks, "added", (t) => dates[t.id])).toEqual(["2", "4", "1", "3"]);
  });
});

describe("addedAt", () => {
  it("uses the song's date, or the playlist's for songs from before dates were kept", () => {
    const playlist = { ...pl("p"), createdAtMs: 5, addedAtMs: { a: 9 } };
    expect(addedAt(playlist, "a")).toBe(9);
    expect(addedAt(playlist, "b")).toBe(5);
  });
});

describe("folders", () => {
  it("groups by folder A–Z with ungrouped playlists last", () => {
    const groups = folderGroups([pl("a"), pl("b", "Work"), pl("c", "chill"), pl("d", "Work")]);
    expect(groups.map((g) => [g.folder, g.playlists.map((p) => p.id)])).toEqual([
      ["chill", ["c"]],
      ["Work", ["b", "d"]],
      [null, ["a"]],
    ]);
    expect(folderGroups([pl("a")])).toEqual([{ folder: null, playlists: [pl("a")] }]);
  });

  it("lists folder names once", () => {
    expect(folderNames([pl("a", "Work"), pl("b", "Work"), pl("c")])).toEqual(["Work"]);
  });
});

describe("fullOrder", () => {
  it("keeps songs that aren't shown, at the end", () => {
    expect(fullOrder(["b", "a"], ["a", "x", "b"])).toEqual(["b", "a", "x"]);
  });
});
