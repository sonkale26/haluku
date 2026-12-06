import type { Item, Project, Suggestion } from "../shared/schema";

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly details: string[] = [],
  ) {
    super(message);
  }
}

async function request<T>(method: string, url: string, body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json", "X-Haluku": "1" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError("haluku sunucusuna ulaşılamadı. Claude Desktop açık mı (ya da baslat.bat çalışıyor mu)?", 0);
  }
  const data = (await response.json().catch(() => ({}))) as { hata?: string; ayrintilar?: string[] };
  if (!response.ok) throw new ApiError(data.hata ?? `Hata (${response.status})`, response.status, data.ayrintilar ?? []);
  return data as T;
}

export interface ProjectSummary {
  id: string;
  title: string;
  videoId: string;
  duration: number | null;
  counts: { question: number; popup: number; bookmark: number };
  suggestions: number;
  hasText: boolean;
  updatedAt: string;
}

export interface ProjectBundle {
  project: Project;
  suggestions: Suggestion[];
  text: string;
}

export interface ServerStatus {
  surum: string;
  claudeBaglantisi: boolean;
  veriKlasoru: string;
}

const enc = encodeURIComponent;

export const api = {
  status: () => request<ServerStatus>("GET", "/api/durum"),
  list: () => request<{ projeler: ProjectSummary[] }>("GET", "/api/projeler").then((r) => r.projeler),
  create: (link: string, title: string) =>
    request<{ project: Project; uyari: string | null }>("POST", "/api/projeler", { link, title }),
  read: (id: string) => request<ProjectBundle>("GET", `/api/projeler/${enc(id)}`),
  save: (project: Project) =>
    request<{ project: Project }>("PUT", `/api/projeler/${enc(project.id)}`, { project }).then((r) => r.project),
  remove: (id: string) => request<{ ok: true }>("DELETE", `/api/projeler/${enc(id)}`),
  saveText: (id: string, text: string) => request<{ ok: true }>("PUT", `/api/projeler/${enc(id)}/metin`, { text }),
  prompt: (id: string) => request<{ prompt: string }>("GET", `/api/projeler/${enc(id)}/istem`).then((r) => r.prompt),
  importAnswer: (id: string, text: string) =>
    request<{ eklenen: number; hatalar: string[] }>("POST", `/api/projeler/${enc(id)}/oneriler`, { text }),
  approve: (id: string, suggestionId: string, item?: Item) =>
    request<{ project: Project }>("POST", `/api/projeler/${enc(id)}/oneriler/${enc(suggestionId)}/onayla`, { item }).then(
      (r) => r.project,
    ),
  approveAll: (id: string) =>
    request<{ project: Project }>("POST", `/api/projeler/${enc(id)}/oneriler/hepsini-onayla`).then((r) => r.project),
  rejectSuggestion: (id: string, suggestionId: string) =>
    request<{ silinen: number }>("DELETE", `/api/projeler/${enc(id)}/oneriler/${enc(suggestionId)}`),
};

/** Sunucudaki değişiklikleri (ör. Claude'un eklediği öneriler) dinler. */
export function onServerChange(listener: (change: { projectId: string; what: string }) => void): () => void {
  if (typeof EventSource === "undefined") return () => undefined;
  const source = new EventSource("/api/olaylar");
  source.onmessage = (event) => {
    try {
      listener(JSON.parse(event.data));
    } catch {
      // yok say
    }
  };
  return () => source.close();
}
