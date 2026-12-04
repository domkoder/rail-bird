import { describe, expect, it } from "vitest";
import { parseStreamEmbed } from "@/lib/stream-embed";

describe("parseStreamEmbed", () => {
  it("parses standard YouTube watch, live, embed, and youtu.be URLs", () => {
    expect(parseStreamEmbed("https://www.youtube.com/watch?v=dQw4w9WgXcQ")).toEqual({
      provider: "youtube",
      label: "YouTube",
      embedUrl: "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ",
      originalUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    });

    expect(parseStreamEmbed("https://youtu.be/dQw4w9WgXcQ?t=42")?.embedUrl).toBe(
      "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ",
    );

    expect(parseStreamEmbed("https://www.youtube.com/live/dQw4w9WgXcQ?feature=share")?.embedUrl).toBe(
      "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ",
    );

    expect(parseStreamEmbed("https://www.youtube.com/embed/dQw4w9WgXcQ")?.embedUrl).toBe(
      "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ",
    );
  });

  it("parses Twitch channel and VOD URLs with parent hostname", () => {
    expect(parseStreamEmbed("https://www.twitch.tv/snookerlive", "railbird.app")).toEqual({
      provider: "twitch",
      label: "Twitch",
      embedUrl: "https://player.twitch.tv/?channel=snookerlive&parent=railbird.app&muted=true",
      originalUrl: "https://www.twitch.tv/snookerlive",
    });

    expect(parseStreamEmbed("https://twitch.tv/videos/2147483647", "127.0.0.1")).toEqual({
      provider: "twitch",
      label: "Twitch",
      embedUrl: "https://player.twitch.tv/?video=2147483647&parent=127.0.0.1&muted=true",
      originalUrl: "https://twitch.tv/videos/2147483647",
    });
  });

  it("returns null for invalid, non-HTTPS, or unsupported URLs", () => {
    expect(parseStreamEmbed(null)).toBeNull();
    expect(parseStreamEmbed("")).toBeNull();
    expect(parseStreamEmbed("http://www.youtube.com/watch?v=dQw4w9WgXcQ")).toBeNull();
    expect(parseStreamEmbed("https://evil.example.com/watch?v=dQw4w9WgXcQ")).toBeNull();
    expect(parseStreamEmbed("https://www.youtube.com/")).toBeNull();
    expect(parseStreamEmbed("https://www.twitch.tv/")).toBeNull();
    expect(parseStreamEmbed("https://www.youtube.com/watch?v=bad!id")).toBeNull();
  });
});
