import { describe, expect, it } from "vitest";
import { resolveArtworkUrl } from "./theme";

describe("resolveArtworkUrl", () => {
  it("serves local covers and remote art through the proxy", () => {
    expect(resolveArtworkUrl("local-cover:local-00ab", 4000)).toBe("http://127.0.0.1:4000/cover/local/local-00ab");
    expect(resolveArtworkUrl("https://i.ytimg.com/a.jpg", 4000)).toBe(
      "http://127.0.0.1:4000/art?url=https%3A%2F%2Fi.ytimg.com%2Fa.jpg",
    );
  });

  it("passes data and local URLs through, and has no local cover without the proxy", () => {
    expect(resolveArtworkUrl("data:image/png;base64,AA", 0)).toBe("data:image/png;base64,AA");
    expect(resolveArtworkUrl("local-cover:local-00ab", 0)).toBeNull();
    expect(resolveArtworkUrl(null, 4000)).toBeNull();
  });
});
