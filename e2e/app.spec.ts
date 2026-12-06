import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

const fakeYouTube = readFileSync(new URL("./fake-youtube.js", import.meta.url), "utf8");
const VIDEO = "M7lc1UVf-VE";
const HEADERS = { "X-Haluku": "1" };

async function mockYouTube(page: Page, speed = 1) {
  await page.addInitScript((s) => {
    (window as unknown as { __fakeSpeed: number }).__fakeSpeed = s;
  }, speed);
  await page.route("https://www.youtube.com/iframe_api", (route) =>
    route.fulfill({ contentType: "text/javascript", body: fakeYouTube }),
  );
  await page.route("https://www.youtube.com/embed/**", (route) =>
    route.fulfill({ contentType: "text/html", body: "<html><body style='margin:0;background:#000'></body></html>" }),
  );
  await page.route("https://i.ytimg.com/**", (route) => route.abort());
}

const question = (id: string, at: number, prompt: string) => ({
  id,
  type: "question",
  at,
  kind: "single",
  prompt,
  options: [
    { id: "a", text: "Doğru cevap", correct: true },
    { id: "b", text: "Yanlış cevap", correct: false },
  ],
  feedbackCorrect: "Aferin",
  feedbackWrong: "Bir daha düşünün",
  required: true,
  retryFrom: null,
});

async function createProject(request: APIRequestContext, title: string, items: unknown[] = [], duration = 300) {
  const created = await request.post("/api/projeler", { headers: HEADERS, data: { link: `https://youtu.be/${VIDEO}`, title } });
  expect(created.status()).toBe(201);
  const { project } = await created.json();
  const saved = await request.put(`/api/projeler/${project.id}`, {
    headers: HEADERS,
    data: { project: { ...project, video: { ...project.video, duration }, items } },
  });
  expect(saved.status(), await saved.text()).toBe(200);
  return (await saved.json()).project as { id: string };
}

test("editörde elle soru, pop-up ve yer imi eklenir, düzenlenir ve kaydedilir", async ({ page, request }) => {
  await mockYouTube(page);
  await page.goto("/");
  await page.getByLabel("YouTube bağlantısı").fill(`https://www.youtube.com/watch?v=${VIDEO}`);
  await page.getByLabel("Proje adı (isteğe bağlı)").fill("Deneme Dersi");
  await page.getByRole("button", { name: "Proje oluştur" }).click();
  await expect(page).toHaveURL(/\/duzenle\/deneme-dersi$/);
  // Video süresi öğrenilince zaman çizelgesi görünür.
  await expect(page.locator(".timeline")).toBeVisible();

  // Soru
  await page.getByRole("button", { name: "+ Soru" }).click();
  await expect(page.getByRole("heading", { name: "Yeni soru" })).toBeVisible();
  await page.getByLabel("Zaman", { exact: true }).fill("0:12");
  await page.getByLabel("Soru metni").fill("İki kere iki kaçtır?");
  await page.getByLabel("1. seçenek", { exact: true }).fill("Dört");
  await page.getByLabel("2. seçenek", { exact: true }).fill("Beş");
  await page.getByLabel("3. seçenek", { exact: true }).fill("Altı");
  await page.getByRole("button", { name: "Kaydet", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Öğeler (1)" })).toBeVisible();
  await expect(page.locator(".item-row").filter({ hasText: "İki kere iki kaçtır?" })).toContainText("0:12");

  // Pop-up
  await page.getByRole("button", { name: "+ Pop-up" }).click();
  await page.getByLabel("Zaman", { exact: true }).fill("0:05");
  await page.getByLabel("Metin", { exact: true }).fill("Çarpma, tekrarlı toplamadır.");
  await page.getByLabel("Bağlantı (isteğe bağlı)").fill("https://tr.wikipedia.org/wiki/%C3%87arpma");
  await page.getByRole("button", { name: "Kaydet", exact: true }).click();

  // Yer imi
  await page.getByRole("button", { name: "+ Yer imi" }).click();
  await page.getByLabel("Zaman", { exact: true }).fill("0");
  await page.getByLabel("Başlık", { exact: true }).fill("Giriş");
  await page.getByRole("button", { name: "Kaydet", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Öğeler (3)" })).toBeVisible();
  await expect(page.locator(".timeline-marker")).toHaveCount(3);

  // Boş soru kaydedilemez, Türkçe hata gösterilir.
  await page.getByRole("button", { name: "+ Soru" }).click();
  await page.getByRole("button", { name: "Kaydet", exact: true }).click();
  await expect(page.locator(".form-errors")).toContainText("Soru metni boş olamaz");
  await page.getByRole("button", { name: "Vazgeç" }).click();

  // Düzenleme
  await page.locator(".item-row").filter({ hasText: "İki kere iki" }).getByRole("button", { name: "Düzenle" }).click();
  await page.getByLabel("Soru metni").fill("2 × 2 kaçtır?");
  await page.getByRole("button", { name: "Kaydet", exact: true }).click();
  await expect(page.locator(".item-row").filter({ hasText: "2 × 2 kaçtır?" })).toBeVisible();

  // Diskte de kayıtlı
  const bundle = await (await request.get("/api/projeler/deneme-dersi")).json();
  expect(bundle.project.video.duration).toBe(300);
  expect(bundle.project.items.map((i: { type: string }) => i.type)).toEqual(["bookmark", "popup", "question"]);
  expect(bundle.project.items[2].prompt).toBe("2 × 2 kaçtır?");
});

test("izleyici ekranı soruda durur, cevap alır ve devam eder", async ({ page, request }) => {
  const project = await createProject(request, "Oynatma Testi", [
    { id: "y_1", type: "bookmark", at: 0, title: "Başlangıç" },
    { id: "y_2", type: "bookmark", at: 60, title: "Son bölüm" },
    { id: "p_1", type: "popup", at: 0.5, duration: 30, pause: false, title: "Not", body: "Bu bir bilgi kartıdır.", link: null },
    question("s_1", 2, "Hangisi doğru?"),
  ]);
  await mockYouTube(page);
  await page.goto(`/oynat/${project.id}`);
  const play = page.getByRole("button", { name: "Oynat" });
  await expect(play).toBeEnabled();

  // Zorunlu soruyu atlayarak son bölüme gitmeye çalış: soruda durdurulur.
  await page.getByRole("button", { name: /Son bölüm/ }).click();
  await expect(page.getByText("Bu noktadaki soruyu cevaplamadan ileri geçilemez.")).toBeVisible();

  await page.getByRole("button", { name: "Oynat" }).click();
  await expect(page.getByText("Hangisi doğru?")).toBeVisible({ timeout: 10_000 });
  await expect(page.getByRole("button", { name: "Oynat" })).toBeDisabled();

  await page.getByLabel("Yanlış cevap").check();
  await page.getByRole("button", { name: "Cevapla" }).click();
  await expect(page.getByText("Yanlış.")).toBeVisible();
  await expect(page.getByText("Bir daha düşünün")).toBeVisible();
  await page.getByRole("button", { name: "Tekrar dene" }).click();
  await page.getByLabel("Doğru cevap").check();
  await page.getByRole("button", { name: "Cevapla" }).click();
  await expect(page.getByText("Doğru!")).toBeVisible();
  await page.getByRole("button", { name: "Devam et" }).click();

  // Video devam ediyor, bilgi kartı ve bölümler panelde.
  await expect(page.getByRole("button", { name: "Duraklat" })).toBeVisible();
  await expect(page.getByText("Bu bir bilgi kartıdır.")).toBeVisible();
  await page.getByRole("button", { name: /Son bölüm/ }).click();
  await expect(page.locator(".bookmark.is-active")).toContainText("Son bölüm");
});

test("Claude önerileri canlı görünür, içe aktarılır ve onaylanır", async ({ page, request }) => {
  const project = await createProject(request, "Öneri Testi");
  await mockYouTube(page);
  await page.goto(`/duzenle/${project.id}`);
  await expect(page.getByRole("heading", { name: "Öğeler (0)" })).toBeVisible();

  // Claude'un MCP ile eklediği öneriler gibi, sayfa yenilenmeden görünmeli.
  const answer = '```json\n{"konum_tahmini": true, "oneriler": [{"type":"question","at":30,"kind":"truefalse","prompt":"Dünya düzdür.","options":[{"text":"Doğru","correct":false},{"text":"Yanlış","correct":true}],"feedbackWrong":"Dünya yuvarlaktır."}]}\n```';
  const posted = await request.post(`/api/projeler/${project.id}/oneriler`, { headers: HEADERS, data: { text: answer } });
  expect(posted.status()).toBe(201);
  await expect(page.getByRole("heading", { name: /Öneriler \(1\)/ })).toBeVisible();
  await expect(page.getByText("Konum tahmini")).toBeVisible();
  await page.locator(".suggestions .item-row").getByRole("button", { name: "Onayla" }).click();
  await expect(page.getByRole("heading", { name: "Öğeler (1)" })).toBeVisible();
  await expect(page.locator(".suggestions")).toHaveCount(0);

  // Kopyala-yapıştır yolu: istem ve içe aktarma.
  await page.getByRole("button", { name: "Claude için istem" }).click();
  await expect(page.locator(".modal .prompt-text")).toHaveValue(/Öneri kuralları/);
  await page.getByRole("button", { name: "Kapat" }).first().click();
  await page.getByRole("button", { name: "Cevabı içe aktar" }).click();
  await page.locator(".modal textarea").fill('{"oneriler":[{"type":"bookmark","at":0,"title":"Açılış"}]}');
  await page.getByRole("button", { name: "İçe aktar" }).click();
  await expect(page.getByText("1 öneri eklendi.")).toBeVisible();
  await page.locator(".modal .actions").getByRole("button", { name: "Kapat" }).click();

  // Öneriyi düzenleyerek onayla.
  await page.locator(".suggestions .item-row").getByRole("button", { name: "Düzenle" }).click();
  await page.getByLabel("Başlık", { exact: true }).fill("Açılış bölümü");
  await page.getByRole("button", { name: "Kaydet ve onayla" }).click();
  await expect(page.getByRole("heading", { name: "Öğeler (2)" })).toBeVisible();
  await expect(page.locator(".item-row").filter({ hasText: "Açılış bölümü" })).toBeVisible();
});
