import http from "node:http";
import { promises as fs } from "node:fs";
import path from "node:path";
import { parseYouTubeLink, watchUrl } from "../shared/youtube";
import { buildClaudePrompt, extractSuggestions } from "../shared/prompt";
import { ProjectStore, StoreError, type StoreChange } from "./store";

export interface HttpOptions {
  store: ProjectStore;
  port: number;
  webDir: string;
  version: string;
  mcpEnabled: boolean;
  /** YouTube oEmbed sorgusu; testlerde değiştirilebilir. */
  lookupVideo?: (videoId: string) => Promise<VideoLookup>;
}

export interface VideoLookup {
  title: string | null;
  /** "ok" | "gomme-kapali" | "bulunamadi" | "bilinmiyor" */
  status: "ok" | "gomme-kapali" | "bulunamadi" | "bilinmiyor";
}

export interface RunningHttpServer {
  url: string;
  close(): Promise<void>;
}

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
};

const MAX_BODY = 5 * 1024 * 1024;

/** YouTube'dan video başlığını sorar; ağ yoksa ya da engelliyse sessizce "bilinmiyor" döner. */
export async function lookupYouTubeVideo(videoId: string): Promise<VideoLookup> {
  // Çevrimdışı mod (testler ya da ağı kısıtlı ortamlar): YouTube'a hiç sorma.
  if (process.env.HALUKU_CEVRIMDISI === "1") return { title: null, status: "bilinmiyor" };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const url = `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(watchUrl(videoId))}`;
    const response = await fetch(url, { signal: controller.signal });
    if (response.status === 401 || response.status === 403) return { title: null, status: "gomme-kapali" };
    if (response.status === 404 || response.status === 400) return { title: null, status: "bulunamadi" };
    if (!response.ok) return { title: null, status: "bilinmiyor" };
    const data = (await response.json()) as { title?: unknown };
    return { title: typeof data.title === "string" ? data.title : null, status: "ok" };
  } catch {
    return { title: null, status: "bilinmiyor" };
  } finally {
    clearTimeout(timer);
  }
}

class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

function sendJson(res: http.ServerResponse, status: number, body: unknown): void {
  const data = JSON.stringify(body);
  res.writeHead(status, { "Content-Type": MIME[".json"], "Cache-Control": "no-store" });
  res.end(data);
}

async function readJson(req: http.IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > MAX_BODY) throw new HttpError(413, "İstek çok büyük");
    chunks.push(chunk as Buffer);
  }
  if (!size) return {};
  try {
    const data = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error();
    return data as Record<string, unknown>;
  } catch {
    throw new HttpError(400, "İstek gövdesi geçerli JSON değil");
  }
}

export async function startHttpServer(options: HttpOptions): Promise<RunningHttpServer | null> {
  const { store, port, webDir, version, mcpEnabled } = options;
  const lookupVideo = options.lookupVideo ?? lookupYouTubeVideo;
  const allowedHosts = new Set([`localhost:${port}`, `127.0.0.1:${port}`, `[::1]:${port}`]);
  const allowedOrigins = new Set([...allowedHosts].map((h) => `http://${h}`));

  async function serveFile(res: http.ServerResponse, relative: string, method: string): Promise<void> {
    const file = path.resolve(webDir, relative);
    if (!file.startsWith(path.resolve(webDir) + path.sep)) throw new HttpError(404, "Bulunamadı");
    let data: Buffer;
    try {
      data = await fs.readFile(file);
    } catch {
      throw new HttpError(404, "Bulunamadı");
    }
    res.writeHead(200, {
      "Content-Type": MIME[path.extname(file)] ?? "application/octet-stream",
      "Cache-Control": "no-cache",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "strict-origin-when-cross-origin",
    });
    res.end(method === "HEAD" ? undefined : data);
  }

  function events(req: http.IncomingMessage, res: http.ServerResponse): void {
    res.writeHead(200, {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-store",
      Connection: "keep-alive",
    });
    res.write(": bagli\n\n");
    const onChange = (change: StoreChange) => res.write(`data: ${JSON.stringify(change)}\n\n`);
    store.on("change", onChange);
    const ping = setInterval(() => res.write(": ping\n\n"), 25_000);
    req.on("close", () => {
      store.off("change", onChange);
      clearInterval(ping);
    });
  }

  async function api(req: http.IncomingMessage, res: http.ServerResponse, url: URL): Promise<void> {
    const method = req.method ?? "GET";
    const parts = url.pathname.split("/").filter(Boolean).map(decodeURIComponent).slice(1);
    const [resource, id, sub, subId, action] = parts;

    if (method !== "GET" && method !== "HEAD") {
      // Başka sitelerin tarayıcı üzerinden bu yerel sunucuya yazmasını engeller.
      const origin = req.headers.origin;
      if (req.headers["x-haluku"] !== "1" || (origin && !allowedOrigins.has(origin))) {
        throw new HttpError(403, "Bu istek yalnızca haluku editöründen yapılabilir");
      }
    }

    if (resource === "durum" && method === "GET") {
      return sendJson(res, 200, { ok: true, surum: version, claudeBaglantisi: mcpEnabled, veriKlasoru: store.dataDir });
    }
    if (resource === "olaylar" && method === "GET") return events(req, res);
    if (resource !== "projeler") throw new HttpError(404, "Bulunamadı");

    if (!id) {
      if (method === "GET") return sendJson(res, 200, { projeler: await store.list() });
      if (method === "POST") {
        const body = await readJson(req);
        const link = typeof body.link === "string" ? body.link : "";
        const parsed = parseYouTubeLink(link);
        if (!parsed) throw new HttpError(400, "Bu bir YouTube video bağlantısı gibi görünmüyor");
        const lookup = await lookupVideo(parsed.videoId);
        if (lookup.status === "bulunamadi") {
          throw new HttpError(400, "YouTube bu videoyu bulamadı: silinmiş ya da özel olabilir");
        }
        const title = typeof body.title === "string" && body.title.trim() ? body.title : lookup.title ?? "";
        const project = await store.create({ videoId: parsed.videoId, title });
        const warning =
          lookup.status === "gomme-kapali"
            ? "Video sahibi başka sitelere gömülmesine izin vermiyor olabilir; oynatıcıda açılmazsa başka bir video seçin."
            : null;
        return sendJson(res, 201, { project, uyari: warning });
      }
      throw new HttpError(405, "İzin verilmeyen yöntem");
    }

    if (!sub) {
      if (method === "GET") return sendJson(res, 200, await store.read(id));
      if (method === "PUT") {
        const body = await readJson(req);
        const project = body.project as { revision?: unknown } | undefined;
        if (!project || typeof project.revision !== "number") throw new HttpError(400, "Proje eksik");
        return sendJson(res, 200, { project: await store.save(id, project, project.revision) });
      }
      if (method === "DELETE") {
        await store.remove(id);
        return sendJson(res, 200, { ok: true });
      }
      throw new HttpError(405, "İzin verilmeyen yöntem");
    }

    if (sub === "metin" && method === "PUT") {
      const body = await readJson(req);
      if (typeof body.text !== "string") throw new HttpError(400, "Metin eksik");
      await store.setText(id, body.text);
      return sendJson(res, 200, { ok: true });
    }

    if (sub === "istem" && method === "GET") {
      const { project, text } = await store.read(id);
      return sendJson(res, 200, { prompt: buildClaudePrompt(project, text) });
    }

    if (sub === "oneriler") {
      if (!subId && method === "POST") {
        const body = await readJson(req);
        let extracted;
        try {
          extracted = extractSuggestions(typeof body.text === "string" ? body.text : "");
        } catch (error) {
          throw new HttpError(400, (error as Error).message);
        }
        const result = await store.addSuggestions(id, extracted.items, {
          source: "ice-aktarma",
          estimatedPosition: extracted.estimatedPosition,
        });
        return sendJson(res, 201, { eklenen: result.added.length, hatalar: result.errors });
      }
      if (subId === "hepsini-onayla" && method === "POST") {
        return sendJson(res, 200, { project: await store.approveAll(id) });
      }
      if (subId && action === "onayla" && method === "POST") {
        const body = await readJson(req);
        return sendJson(res, 200, { project: await store.approveSuggestion(id, subId, body.item) });
      }
      if (subId && !action && method === "DELETE") {
        return sendJson(res, 200, { silinen: await store.removeSuggestion(id, subId) });
      }
    }
    throw new HttpError(404, "Bulunamadı");
  }

  const handler = async (req: http.IncomingMessage, res: http.ServerResponse) => {
    try {
      if (!allowedHosts.has(req.headers.host ?? "")) throw new HttpError(403, "Geçersiz adres");
      const url = new URL(req.url ?? "/", `http://localhost:${port}`);
      const method = req.method ?? "GET";
      if (url.pathname.startsWith("/api/")) return await api(req, res, url);
      if (method !== "GET" && method !== "HEAD") throw new HttpError(405, "İzin verilmeyen yöntem");
      if (url.pathname === "/" || /^\/duzenle\/[^/]+\/?$/.test(url.pathname)) return await serveFile(res, "index.html", method);
      if (/^\/oynat\/[^/]+\/?$/.test(url.pathname)) return await serveFile(res, "player.html", method);
      if (url.pathname.startsWith("/assets/")) return await serveFile(res, url.pathname.slice("/assets/".length), method);
      if (url.pathname === "/favicon.ico") {
        res.writeHead(204);
        return res.end();
      }
      throw new HttpError(404, "Bulunamadı");
    } catch (error) {
      if (res.headersSent) return res.end();
      if (error instanceof StoreError) return sendJson(res, error.status, { hata: error.message, ayrintilar: error.details });
      if (error instanceof HttpError) return sendJson(res, error.status, { hata: error.message, ayrintilar: [] });
      console.error("[haluku] beklenmeyen hata:", error);
      return sendJson(res, 500, { hata: "Beklenmeyen bir hata oluştu", ayrintilar: [String((error as Error)?.message ?? error)] });
    }
  };

  const listen = (host: string) =>
    new Promise<http.Server>((resolve, reject) => {
      const server = http.createServer((req, res) => void handler(req, res));
      server.once("error", reject);
      server.listen(port, host, () => {
        server.off("error", reject);
        resolve(server);
      });
    });

  let primary: http.Server;
  try {
    primary = await listen("127.0.0.1");
  } catch (error) {
    console.error(`[haluku] ${port} numaralı port açılamadı:`, (error as Error).message);
    return null;
  }
  const servers = [primary];
  try {
    servers.push(await listen("::1"));
  } catch {
    // IPv6 yoksa sorun değil; tarayıcı 127.0.0.1'e düşer.
  }

  return {
    url: `http://localhost:${port}`,
    close: () =>
      Promise.all(
        servers.map(
          (s) =>
            new Promise<void>((resolve) => {
              s.closeAllConnections?.();
              s.close(() => resolve());
            }),
        ),
      ).then(() => undefined),
  };
}
