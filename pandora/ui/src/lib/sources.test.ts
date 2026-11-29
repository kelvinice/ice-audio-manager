import { describe, expect, it } from "vitest";
import { track } from "../test/tracks";
import { playbackUrl } from "./sources";

describe("playbackUrl", () => {
  it("streams YouTube Music and local files through the proxy", () => {
    expect(playbackUrl(track("a b"), 4000)).toBe("http://127.0.0.1:4000/stream/yt/a%20b");
    expect(playbackUrl(track("x", { source: "local", localPath: "C:\\M\\s.mp3" }), 4000)).toBe(
      "http://127.0.0.1:4000/stream/local?path=C%3A%5CM%5Cs.mp3",
    );
  });

  it("plays demo tracks from their data URL, and nothing without a proxy", () => {
    expect(playbackUrl(track("d", { source: "demo", demoDataUrl: "data:audio/wav;base64,AA" }), 0)).toBe(
      "data:audio/wav;base64,AA",
    );
    expect(playbackUrl(track("a"), 0)).toBeNull();
    expect(playbackUrl(track("x", { source: "local", localPath: null }), 4000)).toBeNull();
  });
});
