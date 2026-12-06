import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mkdtemp, readFile, readdir, rm, mkdir, writeFile } from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { ProjectStore, StoreError } from "../src/server/store";
import { startHttpServer, type RunningHttpServer } from "../src/server/http";
import { createMcpServer } from "../src/server/mcp";
import { resolveDataDir, resolvePort } from "../src/server/paths";

const VIDEO = "M7lc1UVf-VE";

const question = (at: number) => ({
  type: "question",
  at,
  kind: "single",
  prompt: "Hangisi doğru?",
  options: [
    { text: "Bu", correct: true },
    { text: "Şu", correct: false },
  ],
});

let dir: string;
let store: ProjectStore;

beforeEach(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), "haluku-"));
  store = new ProjectStore(dir);
  await store.init();
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe("ProjectStore", () => {
  it("creates projects with unique Turkish-friendly folder names", async () => {
    const a = await store.create({ videoId: VIDEO, title: "İş Güvenliği" });
    const b = await store.create({ videoId: VIDEO, title: "İş Güvenliği" });
    expect(a.id).toBe("is-guvenligi");
    expect(b.id).toBe("is-guvenligi-2");
    const files = await readdir(path.join(dir, a.id));
    expect(files.sort()).toEqual(["oneriler.json", "proje.json"]);
    const list = await store.list();
    expect(list.map((p) => p.id).sort()).toEqual(["is-guvenligi", "is-guvenligi-2"]);
  });

  it("saves with revision checks and validates items", async () => {
    const project = await store.create({ videoId: VIDEO, title: "Ders" });
    const withItem = {
      ...project,
      video: { ...project.video, duration: 120 },
      items: [{ id: "y_1", type: "bookmark", at: 5, title: "Giriş" }],
    };
    const saved = await store.save(project.id, withItem, 0);
    expect(saved.revision).toBe(1);
    await expect(store.save(project.id, withItem, 0)).rejects.toMatchObject({ status: 409 });
    const tooLate = { ...saved, items: [{ id: "y_2", type: "bookmark", at: 500, title: "Son" }] };
    await expect(store.save(project.id, tooLate, 1)).rejects.toMatchObject({ status: 400 });
    const onDisk = JSON.parse(await readFile(path.join(dir, project.id, "proje.json"), "utf8"));
    expect(onDisk.items).toHaveLength(1);
  });

  it("adds, updates, approves and removes suggestions", async () => {
    const project = await store.create({ videoId: VIDEO, title: "Ders" });
    await store.save(project.id, { ...project, video: { ...project.video, duration: 300 } }, 0);
    const result = await store.addSuggestions(
      project.id,
      [question(40), { type: "popup", at: 60, body: "Bilgi" }, { type: "question", at: 999 }],
      { source: "claude", estimatedPosition: true },
    );
    expect(result.added).toHaveLength(2);
    expect(result.errors.join()).toContain("3. öneri");
    const [q, p] = result.added;
    expect(q.estimatedPosition).toBe(true);

    await store.updateSuggestion(project.id, q.item.id, { ...question(45), prompt: "Yeni soru?" });
    let bundle = await store.read(project.id);
    expect(bundle.suggestions.find((s) => s.item.id === q.item.id)?.item.at).toBe(45);

    const approved = await store.approveSuggestion(project.id, q.item.id);
    expect(approved.items.map((i) => i.id)).toEqual([q.item.id]);
    bundle = await store.read(project.id);
    expect(bundle.suggestions.map((s) => s.item.id)).toEqual([p.item.id]);

    await expect(
      store.approveSuggestion(project.id, p.item.id, { ...p.item, body: "" }),
    ).rejects.toBeInstanceOf(StoreError);
    expect(await store.removeSuggestion(project.id, "hepsi")).toBe(1);
    await expect(store.addSuggestions(project.id, [{ type: "x" }], { source: "claude" })).rejects.toMatchObject({ status: 400 });
  });

  it("serialises concurrent writes", async () => {
    const project = await store.create({ videoId: VIDEO, title: "Ders" });
    await Promise.all(
      Array.from({ length: 10 }, (_, i) => store.addSuggestions(project.id, [question(20 + i)], { source: "claude" })),
    );
    expect((await store.readSuggestions(project.id)).length).toBe(10);
  });

  it("moves deleted projects to the trash folder and skips foreign folders", async () => {
    const project = await store.create({ videoId: VIDEO, title: "Silinecek" });
    await mkdir(path.join(dir, "baska-klasor"));
    await writeFile(path.join(dir, "baska-klasor", "proje.json"), "bozuk");
    await store.remove(project.id);
    expect(await store.list()).toEqual([]);
    expect((await readdir(path.join(dir, "_silinenler"))).length).toBe(1);
  });

  it("rejects path traversal ids", async () => {
    await expect(store.read("../etc")).rejects.toMatchObject({ status: 400 });
  });
});

describe("paths", () => {
  it("ignores unresolved Claude Desktop variables", () => {
    expect(resolveDataDir("${user_config.data_dir}")).toMatch(/haluku$/);
    expect(resolveDataDir("/tmp/veri")).toBe(path.resolve("/tmp/veri"));
    expect(resolvePort("${user_config.port}")).toBe(5178);
    expect(resolvePort("6000")).toBe(6000);
    expect(resolvePort("80")).toBe(5178);
  });
});

describe("HTTP API", () => {
  let server: RunningHttpServer;
  let base: string;
  const port = 5300 + Math.floor(Math.random() * 500);
  const call = (method: string, url: string, body?: unknown, headers: Record<string, string> = { "X-Haluku": "1" }) =>
    fetch(base + url, {
      method,
      headers: { "Content-Type": "application/json", ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });

  beforeEach(async () => {
    const webDir = path.join(dir, "web");
    await mkdir(webDir);
    await writeFile(path.join(webDir, "index.html"), "<h1>editor</h1>");
    await writeFile(path.join(webDir, "player.html"), "<h1>player</h1>");
    const started = await startHttpServer({
      store,
      port,
      webDir,
      version: "test",
      mcpEnabled: false,
      lookupVideo: async (id) => (id === "xxxxxxxxxxx" ? { title: null, status: "bulunamadi" } : { title: "Örnek Video", status: "ok" }),
    });
    if (!started) throw new Error("server did not start");
    server = started;
    base = `http://127.0.0.1:${port}`;
  });

  afterEach(async () => {
    await server.close();
  });

  it("serves pages and blocks path traversal", async () => {
    expect(await (await fetch(`${base}/`)).text()).toContain("editor");
    expect(await (await fetch(`${base}/duzenle/abc`)).text()).toContain("editor");
    expect(await (await fetch(`${base}/oynat/abc`)).text()).toContain("player");
    expect((await fetch(`${base}/assets/..%2F..%2Fetc%2Fpasswd`)).status).toBe(404);
  });

  it("creates a project from a link and runs the suggestion flow", async () => {
    const created = await call("POST", "/api/projeler", { link: `https://youtu.be/${VIDEO}` });
    expect(created.status).toBe(201);
    const { project } = (await created.json()) as { project: { id: string; title: string; revision: number } };
    expect(project.title).toBe("Örnek Video");

    const missing = await call("POST", "/api/projeler", { link: "https://youtu.be/xxxxxxxxxxx" });
    expect(missing.status).toBe(400);
    expect(((await missing.json()) as { hata: string }).hata).toContain("bulamadı");

    const answer = '```json\n{"oneriler":[{"type":"bookmark","at":0,"title":"Giriş"}]}\n```';
    const imported = await call("POST", `/api/projeler/${project.id}/oneriler`, { text: answer });
    expect(imported.status).toBe(201);
    const { suggestions } = (await (await call("GET", `/api/projeler/${project.id}`)).json()) as {
      suggestions: { item: { id: string } }[];
    };
    expect(suggestions).toHaveLength(1);

    const approved = await call("POST", `/api/projeler/${project.id}/oneriler/hepsini-onayla`);
    expect(((await approved.json()) as { project: { items: unknown[] } }).project.items).toHaveLength(1);

    const prompt = (await (await call("GET", `/api/projeler/${project.id}/istem`)).json()) as { prompt: string };
    expect(prompt.prompt).toContain("Örnek Video");

    expect((await call("PUT", `/api/projeler/${project.id}/metin`, { text: "Metin" })).status).toBe(200);
  });

  it("rejects writes without the editor header, from other origins or hosts", async () => {
    expect((await call("POST", "/api/projeler", { link: VIDEO }, {})).status).toBe(403);
    expect((await call("POST", "/api/projeler", { link: VIDEO }, { "X-Haluku": "1", Origin: "https://kotu.example" })).status).toBe(403);
    // fetch Host başlığını değiştirmeye izin vermediği için düşük seviye http kullanılıyor (DNS rebinding denemesi).
    const status = await new Promise<number>((resolve, reject) => {
      const req = http.request({ host: "127.0.0.1", port, path: "/api/projeler", headers: { Host: "evil.example" } }, (res) => {
        res.resume();
        resolve(res.statusCode ?? 0);
      });
      req.on("error", reject);
      req.end();
    });
    expect(status).toBe(403);
  });

  it("returns readable errors", async () => {
    const res = await call("POST", "/api/projeler", { link: "merhaba" });
    expect(res.status).toBe(400);
    expect(((await res.json()) as { hata: string }).hata).toContain("YouTube");
    expect((await call("GET", "/api/projeler/yok-boyle")).status).toBe(404);
  });
});

describe("MCP tools", () => {
  it("lets Claude list projects and add suggestions", async () => {
    const project = await store.create({ videoId: VIDEO, title: "Claude Deneme" });
    await store.setText(project.id, "Metin burada");
    const server = createMcpServer(store, { version: "test", editorUrl: () => "http://localhost:5178" });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: "test", version: "1" });
    await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);

    const tools = await client.listTools();
    expect(tools.tools.map((t) => t.name).sort()).toEqual(
      ["metin_kaydet", "metin_oku", "oneri_ekle", "oneri_guncelle", "oneri_sil", "proje_oku", "projeleri_listele"].sort(),
    );
    const addTool = tools.tools.find((t) => t.name === "oneri_ekle");
    expect(JSON.stringify(addTool?.inputSchema)).toContain("truefalse");

    const text = (r: unknown) => ((r as { content: { text: string }[] }).content[0].text);
    const list = JSON.parse(text(await client.callTool({ name: "projeleri_listele", arguments: {} })));
    expect(list.projeler[0].id).toBe(project.id);

    const read = JSON.parse(text(await client.callTool({ name: "proje_oku", arguments: { proje_id: project.id } })));
    expect(read.kurallar).toContain("Öneri kuralları");
    expect(read.editor).toBe(`http://localhost:5178/duzenle/${project.id}`);

    const metin = JSON.parse(text(await client.callTool({ name: "metin_oku", arguments: { proje_id: project.id } })));
    expect(metin.metin).toBe("Metin burada");

    const added = await client.callTool({
      name: "oneri_ekle",
      arguments: { proje_id: project.id, oneriler: [question(30)], konum_tahmini: true },
    });
    expect(added.isError).toBeFalsy();
    const addedBody = JSON.parse(text(added));
    expect(addedBody.eklenen).toBe(1);

    const bad = await client.callTool({
      name: "oneri_ekle",
      arguments: { proje_id: project.id, oneriler: [{ ...question(30), options: [{ text: "a", correct: false }, { text: "b", correct: false }] }] },
    });
    expect(bad.isError).toBe(true);
    expect(text(bad)).toContain("doğru seçenek");

    const id = addedBody.oneriler[0].id;
    const updated = await client.callTool({
      name: "oneri_guncelle",
      arguments: { proje_id: project.id, oneri_id: id, oneri: { ...question(35), prompt: "Daha zor soru?" } },
    });
    expect(updated.isError).toBeFalsy();
    const removed = JSON.parse(text(await client.callTool({ name: "oneri_sil", arguments: { proje_id: project.id, oneri_id: "hepsi" } })));
    expect(removed.silinen).toBe(1);

    const missing = await client.callTool({ name: "proje_oku", arguments: { proje_id: "yok" } });
    expect(missing.isError).toBe(true);
    await client.close();
  });
});
