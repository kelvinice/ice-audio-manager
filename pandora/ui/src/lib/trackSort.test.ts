import { describe, expect, it } from "vitest";
import { track } from "../test/tracks";
import { nextColumnSort, sortTracks } from "./trackSort";

const ids = (list: { id: string }[]) => list.map((t) => t.id);

describe("sortTracks", () => {
  const tracks = [
    track("1", { title: "beta", album: "B", durationMs: 200 }),
    track("2", { title: "Alpha", album: "A", durationMs: null }),
    track("3", { title: "track 10", album: "A", durationMs: 100 }),
  ];

  it("sorts both ways, keeping songs without a length last", () => {
    expect(ids(sortTracks(tracks, "title"))).toEqual(["2", "1", "3"]);
    expect(ids(sortTracks(tracks, "title", true))).toEqual(["3", "1", "2"]);
    expect(ids(sortTracks(tracks, "duration"))).toEqual(["3", "1", "2"]);
    expect(ids(sortTracks(tracks, "duration", true))).toEqual(["1", "3", "2"]);
  });

  it("sorts by date added with ties in place", () => {
    const dates: Record<string, number> = { "1": 5, "2": 9, "3": 5 };
    expect(ids(sortTracks(tracks, "added", true, (t) => dates[t.id]))).toEqual(["2", "1", "3"]);
  });

  it("leaves the list it was given alone", () => {
    sortTracks(tracks, "title");
    expect(ids(tracks)).toEqual(["1", "2", "3"]);
  });
});

describe("nextColumnSort", () => {
  it("goes ascending, descending, then back to the list's order", () => {
    const first = nextColumnSort(null, "title");
    expect(first).toEqual({ column: "title", descending: false });
    const second = nextColumnSort(first, "title");
    expect(second).toEqual({ column: "title", descending: true });
    expect(nextColumnSort(second, "title")).toBeNull();
    expect(nextColumnSort(second, "album")).toEqual({ column: "album", descending: false });
  });

  it("starts date added with the newest", () => {
    const first = nextColumnSort(null, "added");
    expect(first).toEqual({ column: "added", descending: true });
    expect(nextColumnSort(first, "added")).toEqual({ column: "added", descending: false });
  });
});
