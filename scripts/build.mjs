// Sunucuyu ve web arayüzünü dist/ klasörüne derler.
import { build } from "esbuild";
import { cp, mkdir, readFile, rm } from "node:fs/promises";

const pkg = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));
const define = { __VERSION__: JSON.stringify(pkg.version) };

await rm("dist", { recursive: true, force: true });
await mkdir("dist/web", { recursive: true });

await build({
  entryPoints: ["src/server/main.ts"],
  outfile: "dist/server/server.mjs",
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node18",
  legalComments: "none",
  define,
  // Paketlerdeki require() çağrıları ESM çıktısında da çalışsın.
  banner: { js: "import { createRequire as __haluku_cr } from 'node:module'; const require = __haluku_cr(import.meta.url);" },
  logLevel: "warning",
});

await build({
  entryPoints: { editor: "src/web/editor.tsx", player: "src/web/player.tsx" },
  outdir: "dist/web",
  bundle: true,
  format: "esm",
  target: "es2020",
  jsx: "automatic",
  jsxImportSource: "preact",
  minify: true,
  legalComments: "none",
  define,
  logLevel: "warning",
});

for (const file of ["index.html", "player.html", "app.css"]) await cp(`web/${file}`, `dist/web/${file}`);
console.log(`haluku ${pkg.version} derlendi -> dist/`);
