const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;

const YOUTUBE_HOSTS = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "music.youtube.com",
  "youtube-nocookie.com",
  "www.youtube-nocookie.com",
]);

const PATH_PREFIXES = ["embed", "shorts", "live", "v", "e"];

export interface ParsedYouTubeLink {
  videoId: string;
  /** Linkte t= ya da start= varsa saniye cinsinden başlangıç. */
  start: number;
}

export function isVideoId(value: string): boolean {
  return VIDEO_ID.test(value);
}

/** "90", "90s", "1m30s", "1h2m3s" biçimindeki süreleri saniyeye çevirir. */
export function parseStartParam(value: string | null): number {
  if (!value) return 0;
  const text = value.trim().toLowerCase();
  if (/^\d+(\.\d+)?s?$/.test(text)) return Math.floor(parseFloat(text));
  const match = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(text);
  if (!match || !match[0]) return 0;
  const [, h, m, s] = match;
  return Number(h ?? 0) * 3600 + Number(m ?? 0) * 60 + Number(s ?? 0);
}

/** Her tür YouTube bağlantısından (ya da doğrudan 11 karakterlik kimlikten) video kimliğini çıkarır. */
export function parseYouTubeLink(input: string): ParsedYouTubeLink | null {
  const text = input.trim();
  if (!text) return null;
  if (isVideoId(text)) return { videoId: text, start: 0 };

  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase();
  const start = parseStartParam(url.searchParams.get("t") ?? url.searchParams.get("start"));
  const segments = url.pathname.split("/").filter(Boolean);

  let candidate: string | undefined;
  if (host === "youtu.be" || host === "www.youtu.be") {
    candidate = segments[0];
  } else if (YOUTUBE_HOSTS.has(host)) {
    if (segments[0] === "watch") candidate = url.searchParams.get("v") ?? undefined;
    else if (PATH_PREFIXES.includes(segments[0] ?? "")) candidate = segments[1];
    else if (segments.length === 0) candidate = url.searchParams.get("v") ?? undefined;
  }
  if (!candidate || !isVideoId(candidate)) return null;
  return { videoId: candidate, start };
}

export function thumbnailUrl(videoId: string): string {
  return `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
}

export function watchUrl(videoId: string): string {
  return `https://www.youtube.com/watch?v=${videoId}`;
}
