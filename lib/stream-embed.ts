import { validateStreamUrl } from "./rail-presets";

export type StreamProvider = "youtube" | "twitch";

export interface ParsedStreamEmbed {
  provider: StreamProvider;
  label: string;
  embedUrl: string;
  originalUrl: string;
}

const YOUTUBE_ID_RE = /^[A-Za-z0-9_-]{6,20}$/;
const TWITCH_CHANNEL_RE = /^[A-Za-z0-9_]{2,40}$/;
const TWITCH_VIDEO_ID_RE = /^\d{4,20}$/;

function sanitizeParentHost(parentHost?: string): string {
  const cleaned = (parentHost ?? "localhost").trim().toLowerCase();
  if (/^[a-z0-9.-]+$/.test(cleaned)) {
    return cleaned;
  }
  return "localhost";
}

/**
 * Parses a validated HTTPS YouTube or Twitch URL into a safe iframe embed descriptor.
 * Returns null if the URL is empty, invalid, unsupported, or lacks a playable target.
 */
export function parseStreamEmbed(
  rawUrl: string | null | undefined,
  parentHost?: string,
): ParsedStreamEmbed | null {
  const checked = validateStreamUrl(rawUrl);
  if (!checked.ok || !checked.url) {
    return null;
  }

  let parsed: URL;
  try {
    parsed = new URL(checked.url);
  } catch {
    return null;
  }

  const host = parsed.hostname.toLowerCase();
  const segments = parsed.pathname.split("/").filter(Boolean);

  // YouTube
  if (host === "youtu.be") {
    const id = segments[0] ?? "";
    if (!YOUTUBE_ID_RE.test(id)) return null;
    return {
      provider: "youtube",
      label: "YouTube",
      embedUrl: `https://www.youtube-nocookie.com/embed/${id}`,
      originalUrl: checked.url,
    };
  }

  if (host === "youtube.com" || host === "www.youtube.com" || host === "m.youtube.com") {
    let id = "";
    if (segments[0] === "watch") {
      id = parsed.searchParams.get("v") ?? "";
    } else if (
      (segments[0] === "live" || segments[0] === "embed" || segments[0] === "shorts") &&
      segments[1]
    ) {
      id = segments[1];
    }
    if (!YOUTUBE_ID_RE.test(id)) return null;
    return {
      provider: "youtube",
      label: "YouTube",
      embedUrl: `https://www.youtube-nocookie.com/embed/${id}`,
      originalUrl: checked.url,
    };
  }

  // Twitch
  if (host === "twitch.tv" || host === "www.twitch.tv" || host === "m.twitch.tv") {
    const safeParent = sanitizeParentHost(parentHost);
    if (segments[0] === "videos" && segments[1] && TWITCH_VIDEO_ID_RE.test(segments[1])) {
      return {
        provider: "twitch",
        label: "Twitch",
        embedUrl: `https://player.twitch.tv/?video=${segments[1]}&parent=${encodeURIComponent(safeParent)}&muted=true`,
        originalUrl: checked.url,
      };
    }
    const channel = segments[0] ?? "";
    if (!channel || channel === "videos" || !TWITCH_CHANNEL_RE.test(channel)) {
      return null;
    }
    return {
      provider: "twitch",
      label: "Twitch",
      embedUrl: `https://player.twitch.tv/?channel=${encodeURIComponent(channel)}&parent=${encodeURIComponent(safeParent)}&muted=true`,
      originalUrl: checked.url,
    };
  }

  return null;
}
