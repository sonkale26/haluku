import { describe, expect, it } from "vitest";
import { existsSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const BUNDLE = path.resolve("dist/server/server.mjs");

// Claude Desktop'ın yaptığı gibi derlenmiş sunucuyu stdio üzerinden başlatır.
describe.skipIf(!existsSync(BUNDLE))("derlenmiş eklenti sunucusu", () => {
  it("MCP ve editörü aynı anda sunar, Claude kapanınca kapanır", async () => {
    const dataDir = await mkdtemp(path.join(os.tmpdir(), "haluku-bundle-"));
    const port = 5600 + Math.floor(Math.random() * 300);
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [BUNDLE],
      env: { ...process.env, HALUKU_DATA_DIR: dataDir, HALUKU_PORT: String(port), HALUKU_CEVRIMDISI: "1" } as Record<string, string>,
      stderr: "pipe",
    });
    const client = new Client({ name: "claude-desktop-benzeri", version: "1" });
    await client.connect(transport);
    try {
      const tools = await client.listTools();
      expect(tools.tools).toHaveLength(7);

      const base = `http://127.0.0.1:${port}`;
      let status: { claudeBaglantisi: boolean } | null = null;
      for (let i = 0; i < 50 && !status; i++) {
        status = await fetch(`${base}/api/durum`).then((r) => r.json()).catch(() => null);
        if (!status) await new Promise((r) => setTimeout(r, 100));
      }
      expect(status?.claudeBaglantisi).toBe(true);
      expect(await (await fetch(`${base}/`)).text()).toContain("/assets/editor.js");
      expect((await fetch(`${base}/assets/player.js`)).status).toBe(200);

      const created = await fetch(`${base}/api/projeler`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Haluku": "1" },
        body: JSON.stringify({ link: "https://youtu.be/M7lc1UVf-VE", title: "Paket Testi" }),
      });
      const { project } = (await created.json()) as { project: { id: string } };
      const result = await client.callTool({
        name: "oneri_ekle",
        arguments: { proje_id: project.id, oneriler: [{ type: "bookmark", at: 0, title: "Giriş" }] },
      });
      expect(result.isError).toBeFalsy();
      const bundle = (await (await fetch(`${base}/api/projeler/${project.id}`)).json()) as { suggestions: unknown[] };
      expect(bundle.suggestions).toHaveLength(1);
    } finally {
      await client.close();
    }
    // Claude Desktop bağlantıyı kapatınca süreç kapanmalı ve portu bırakmalı.
    let closed = false;
    for (let i = 0; i < 50 && !closed; i++) {
      closed = await fetch(`http://127.0.0.1:${port}/api/durum`).then(() => false).catch(() => true);
      if (!closed) await new Promise((r) => setTimeout(r, 100));
    }
    expect(closed).toBe(true);
    await rm(dataDir, { recursive: true, force: true });
  }, 30_000);
});
