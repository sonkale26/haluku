import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";

// paket-oynatici/: LMS'e yüklenen paketlerdeki oynatıcı (haluku 0.6.6: 0.6.5 + H5P gibi açılış).
const fakeYouTube = readFileSync(new URL("./fake-youtube.js", import.meta.url), "utf8");
const dir = new URL("../paket-oynatici/", import.meta.url);
const TYPES: Record<string, string> = { html: "text/html; charset=utf-8", js: "text/javascript; charset=utf-8", css: "text/css; charset=utf-8" };

// YouTube'un açılış ekranı yerine: ortada kırmızı ▶; tıklanınca oynatıcıya "kullanıcı YouTube'a tıkladı" der.
const fakeEmbed = `<!doctype html><meta charset="utf-8"><body style="margin:0;height:100vh;display:grid;place-items:center;background:#2b7bd8">
<button id="yt" aria-label="YouTube oynat" style="width:68px;height:48px;border:0;border-radius:12px;background:red;color:#fff">▶</button>
<script>document.getElementById("yt").onclick=function(){this.remove();parent.postMessage("fake-click","*");};</script></body>`;

let server: Server;
let origin = "";

test.beforeAll(async () => {
  server = createServer((req, res) => {
    const path = new URL(req.url ?? "/", "http://x").pathname;
    // LMS sayfası: paketi aynı kökenli bir iframe'de açar, allow="autoplay" vermez (sorunun görüldüğü LMS'teki gibi).
    if (path === "/lms") {
      res.writeHead(200, { "Content-Type": TYPES.html });
      res.end(`<!doctype html><title>LMS</title><iframe id="material-displayer" src="/ornek.html" width="100%" frameborder="0" allowfullscreen style="height:720px"></iframe>`);
      return;
    }
    const name = path.slice(1);
    if (!/^[a-z]+\.(html|js|css)$/.test(name)) {
      res.writeHead(404);
      res.end();
      return;
    }
    try {
      const body = readFileSync(new URL(name, dir));
      res.writeHead(200, { "Content-Type": TYPES[name.split(".").pop()!] });
      res.end(body);
    } catch {
      res.writeHead(404);
      res.end();
    }
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

test.afterAll(() => {
  server?.close();
});

async function mockYouTube(page: Page) {
  // En kötü durum: tarayıcı, kullanıcı YouTube'a tıklamadan kendi düğmelerimizle oynatmaya izin vermiyor.
  await page.addInitScript(() => {
    (window as unknown as { __fakeBlockPlay: boolean }).__fakeBlockPlay = true;
  });
  await page.route("https://www.youtube.com/iframe_api", (route) => route.fulfill({ contentType: "text/javascript", body: fakeYouTube }));
  await page.route("https://www.youtube.com/embed/**", (route) => route.fulfill({ contentType: "text/html", body: fakeEmbed }));
  await page.route("https://i.ytimg.com/**", (route) => route.abort());
}

for (const where of ["LMS iframe'i", "yeni sekme"] as const) {
  test(`paket oynatıcı (${where}): H5P gibi YouTube düğmesiyle başlar, sonra kendi kontrollerimiz çalışır`, async ({ page }) => {
    await mockYouTube(page);
    await page.goto(where === "yeni sekme" ? `${origin}/ornek.html` : `${origin}/lms`);
    const app = where === "yeni sekme" ? page.locator("body") : page.frameLocator("#material-displayer").locator("body");

    // Açılış: yalnızca YouTube'un ekranı; bizim kontrollerimiz, menü ve yazılı uyarılar görünmez.
    const play = app.locator(".play-toggle");
    await expect(play).toBeAttached();
    await expect(app.locator(".controls")).toBeHidden();
    await expect(app.locator(".menu-button")).toBeHidden();
    await expect(app.locator(".video-toast")).toBeHidden();
    await expect(app.locator(".unmute-button")).toBeHidden();

    // Kullanıcı YouTube'un kendi ▶ düğmesine basar: video oynar, kontroller gelir.
    await app.frameLocator(".video-host iframe").getByRole("button", { name: "YouTube oynat" }).click();
    await expect(app.locator(".controls")).toBeVisible();
    await expect(play).toHaveAttribute("aria-label", "Duraklat");

    // Artık kendi düğmelerimiz çalışır.
    await play.click();
    await expect(play).toHaveAttribute("aria-label", "Oynat");
    await play.click();
    await expect(play).toHaveAttribute("aria-label", "Duraklat");
    const volume = app.locator(".volume-button");
    await expect(volume).toHaveAttribute("aria-label", "Sesi kapat");
    await volume.click();
    await expect(volume).toHaveAttribute("aria-label", "Sesi aç");
    await volume.click();
    await expect(volume).toHaveAttribute("aria-label", "Sesi kapat");

    // Hiçbir aşamada yazılı uyarı ya da "Sesi aç" notu çıkmadı.
    await expect(app.locator(".video-toast")).toBeHidden();
    await expect(app.locator(".unmute-button")).toBeHidden();
  });
}
