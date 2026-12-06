// dist/ çıktısından Claude Desktop eklentisi (haluku.mcpb) üretir.
import { execFileSync } from "node:child_process";
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { deflateSync } from "node:zlib";

const STAGE = "build/mcpb";
const OUTPUT = "build/haluku.mcpb";

const pkg = JSON.parse(await readFile("package.json", "utf8"));
const manifest = JSON.parse(await readFile("manifest.json", "utf8"));
if (manifest.version !== pkg.version) throw new Error(`manifest.json (${manifest.version}) ile package.json (${pkg.version}) sürümleri farklı`);

await rm(STAGE, { recursive: true, force: true });
await mkdir(STAGE, { recursive: true });
await cp("manifest.json", `${STAGE}/manifest.json`);
await cp("dist/server", `${STAGE}/server`, { recursive: true });
await cp("dist/web", `${STAGE}/web`, { recursive: true });
await writeFile(`${STAGE}/icon.png`, makeIcon(512));

const mcpb = (...args) => execFileSync("npx", ["--no-install", "mcpb", ...args], { stdio: "inherit", shell: process.platform === "win32" });
mcpb("validate", `${STAGE}/manifest.json`);
await rm(OUTPUT, { force: true });
mcpb("pack", STAGE, OUTPUT);
console.log(`Eklenti hazır: ${OUTPUT}`);

/** Mavi zemin üzerinde beyaz "oynat" üçgeni ve turuncu soru işareti (elmas) çizen küçük PNG üretici. */
function makeIcon(size) {
  const blue = [36, 88, 214];
  const white = [255, 255, 255];
  const amber = [240, 160, 20];
  const samples = 4;
  const px = Buffer.alloc(size * size * 4);
  const inRoundRect = (x, y) => {
    const r = size * 0.2;
    const cx = Math.min(Math.max(x, r), size - r);
    const cy = Math.min(Math.max(y, r), size - r);
    return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
  };
  const inTriangle = (x, y) => {
    const [ax, ay, bx, by, cx, cy] = [0.36, 0.27, 0.36, 0.73, 0.74, 0.5].map((v) => v * size);
    const s = (px1, py1, px2, py2) => (x - px2) * (py1 - py2) - (px1 - px2) * (y - py2);
    const d1 = s(ax, ay, bx, by);
    const d2 = s(bx, by, cx, cy);
    const d3 = s(cx, cy, ax, ay);
    return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0));
  };
  const inDiamond = (x, y) => Math.abs(x - size * 0.76) + Math.abs(y - size * 0.76) <= size * 0.11;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < samples; sy++) {
        for (let sx = 0; sx < samples; sx++) {
          const fx = x + (sx + 0.5) / samples;
          const fy = y + (sy + 0.5) / samples;
          if (!inRoundRect(fx, fy)) continue;
          const c = inDiamond(fx, fy) ? amber : inTriangle(fx, fy) ? white : blue;
          r += c[0]; g += c[1]; b += c[2]; a += 255;
        }
      }
      const n = samples * samples;
      const covered = a / 255;
      const i = (y * size + x) * 4;
      px[i] = covered ? Math.round(r / covered) : 0;
      px[i + 1] = covered ? Math.round(g / covered) : 0;
      px[i + 2] = covered ? Math.round(b / covered) : 0;
      px[i + 3] = Math.round(a / n);
    }
  }
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) px.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (buf) => {
    let c = 0xffffffff;
    for (const byte of buf) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
    const sum = Buffer.alloc(4);
    sum.writeUInt32BE(crc(body));
    return Buffer.concat([len, body, sum]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}
