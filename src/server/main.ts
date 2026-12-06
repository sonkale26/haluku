import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { ProjectStore } from "./store";
import { startHttpServer } from "./http";
import { createMcpServer } from "./mcp";
import { resolveDataDir, resolvePort } from "./paths";

declare const __VERSION__: string;
const VERSION = typeof __VERSION__ === "string" ? __VERSION__ : "dev";

// Claude Desktop ile konuşma kanalı stdout'tur; günlükler yalnızca stderr'e yazılmalı.
console.log = console.error;
console.info = console.error;

function argValue(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

function openInBrowser(url: string): void {
  const [command, args] =
    process.platform === "win32"
      ? ["cmd", ["/c", "start", "", url]]
      : process.platform === "darwin"
        ? ["open", [url]]
        : ["xdg-open", [url]];
  const fallback = () => console.error(`[haluku] Tarayıcıda açın: ${url}`);
  try {
    const child = spawn(command, args as string[], { detached: true, stdio: "ignore", windowsHide: true });
    child.on("error", fallback);
    child.unref();
  } catch {
    fallback();
  }
}

async function main(): Promise<void> {
  const httpOnly = process.argv.includes("--http-only");
  const dataDir = resolveDataDir(argValue("--data-dir") ?? process.env.HALUKU_DATA_DIR);
  const port = resolvePort(argValue("--port") ?? process.env.HALUKU_PORT);
  const here = path.dirname(fileURLToPath(import.meta.url));
  const webDir = path.resolve(here, "..", "web");

  const store = new ProjectStore(dataDir);
  await store.init();

  let shuttingDown = false;
  let web: Awaited<ReturnType<typeof startHttpServer>> = null;
  const shutdown = async (code = 0) => {
    if (shuttingDown) return;
    shuttingDown = true;
    await web?.close().catch(() => undefined);
    process.exit(code);
  };
  process.on("SIGINT", () => void shutdown());
  process.on("SIGTERM", () => void shutdown());

  if (!httpOnly) {
    // Önce Claude bağlantısı: Claude Desktop başlatma sırasında hızlı yanıt bekler.
    const mcp = createMcpServer(store, { version: VERSION, editorUrl: () => web?.url ?? null });
    const transport = new StdioServerTransport();
    transport.onclose = () => void shutdown();
    process.stdin.on("end", () => void shutdown());
    await mcp.connect(transport);
  }

  web = await startHttpServer({ store, port, webDir, version: VERSION, mcpEnabled: !httpOnly });
  console.error(`[haluku ${VERSION}] Veri klasörü: ${dataDir}`);
  if (web) {
    console.error(`[haluku] Editör: ${web.url}`);
    if (process.argv.includes("--open")) openInBrowser(web.url);
  } else if (httpOnly) {
    console.error(`[haluku] ${port} numaralı port kullanımda. haluku zaten açık olabilir: http://localhost:${port}`);
    if (process.argv.includes("--open")) openInBrowser(`http://localhost:${port}`);
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error("[haluku] Başlatılamadı:", error);
  process.exit(1);
});
