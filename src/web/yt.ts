/* YouTube IFrame Player API sarmalayıcısı. Oynatıcının üstüne hiçbir şey konmaz (YouTube kuralı). */

export const PlayerState = { UNSTARTED: -1, ENDED: 0, PLAYING: 1, PAUSED: 2, BUFFERING: 3, CUED: 5 } as const;

export interface VideoPlayer {
  play(): void;
  pause(): void;
  seek(seconds: number): void;
  time(): number;
  duration(): number;
  state(): number;
  rate(): number;
  setRate(rate: number): void;
  destroy(): void;
}

export interface PlayerCallbacks {
  onState?: (state: number) => void;
  onError?: (message: string, code: number) => void;
}

const ERROR_MESSAGES: Record<number, string> = {
  2: "Video kimliği geçersiz.",
  5: "Video bu tarayıcıda oynatılamıyor.",
  100: "Video bulunamadı: silinmiş ya da özel olabilir.",
  101: "Video sahibi, videonun başka sitelerde oynatılmasına izin vermiyor.",
  150: "Video sahibi, videonun başka sitelerde oynatılmasına izin vermiyor.",
  152: "YouTube bu videoyu bu sayfada oynatmadı (hata 152).",
  153: "YouTube oynatıcı yapılandırma hatası (153): sayfa adres bilgisini göndermiyor. Sayfayı http://localhost adresinden açtığınızdan emin olun.",
};

/* eslint-disable @typescript-eslint/no-explicit-any */
declare global {
  interface Window {
    YT?: any;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let apiPromise: Promise<any> | null = null;

export function loadYouTubeApi(): Promise<any> {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (apiPromise) return apiPromise;
  apiPromise = new Promise((resolve, reject) => {
    const previous = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      previous?.();
      resolve(window.YT);
    };
    const script = document.createElement("script");
    script.src = "https://www.youtube.com/iframe_api";
    script.async = true;
    script.onerror = () => {
      apiPromise = null;
      reject(new Error("YouTube oynatıcısı yüklenemedi. İnternet bağlantınızı ve YouTube erişimini kontrol edin."));
    };
    document.head.appendChild(script);
  });
  return apiPromise;
}

export interface CreatePlayerOptions {
  /** Editörde YouTube'un kendi kontrolleri açık; izleyici ekranında kapalı (kendi kontrol çubuğumuz var). */
  controls: boolean;
}

export async function createYouTubePlayer(
  container: HTMLElement,
  videoId: string,
  options: CreatePlayerOptions,
  callbacks: PlayerCallbacks = {},
): Promise<VideoPlayer> {
  const YT = await loadYouTubeApi();
  container.replaceChildren();
  const iframe = document.createElement("iframe");
  const params = new URLSearchParams({
    enablejsapi: "1",
    origin: window.location.origin,
    playsinline: "1",
    rel: "0",
    iv_load_policy: "3",
    hl: "tr",
    controls: options.controls ? "1" : "0",
    fs: options.controls ? "1" : "0",
    disablekb: options.controls ? "0" : "1",
  });
  iframe.src = `https://www.youtube.com/embed/${encodeURIComponent(videoId)}?${params}`;
  iframe.title = "YouTube video oynatıcısı";
  iframe.allow = "autoplay; encrypted-media; picture-in-picture; fullscreen";
  iframe.referrerPolicy = "strict-origin-when-cross-origin";
  container.appendChild(iframe);

  return new Promise<VideoPlayer>((resolve) => {
    const wrapper: VideoPlayer = {
      play: () => yt.playVideo?.(),
      pause: () => yt.pauseVideo?.(),
      seek: (seconds) => yt.seekTo?.(Math.max(0, seconds), true),
      time: () => Number(yt.getCurrentTime?.()) || 0,
      duration: () => Number(yt.getDuration?.()) || 0,
      state: () => Number(yt.getPlayerState?.() ?? PlayerState.UNSTARTED),
      rate: () => Number(yt.getPlaybackRate?.()) || 1,
      setRate: (rate) => yt.setPlaybackRate?.(rate),
      destroy: () => {
        try {
          yt.destroy?.();
        } catch {
          // yok say
        }
      },
    };
    const yt = new YT.Player(iframe, {
      events: {
        onReady: () => resolve(wrapper),
        onStateChange: (event: { data: number }) => callbacks.onState?.(event.data),
        onError: (event: { data: number }) =>
          callbacks.onError?.(ERROR_MESSAGES[event.data] ?? `YouTube oynatıcı hatası (${event.data})`, event.data),
      },
    });
  });
}
