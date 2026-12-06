import { defineConfig } from "@playwright/test";

const PORT = 5199;

export default defineConfig({
  testDir: "e2e",
  timeout: 60_000,
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  use: {
    baseURL: `http://localhost:${PORT}`,
    browserName: "chromium",
    headless: true,
    viewport: { width: 1280, height: 900 },
    locale: "tr-TR",
    // Hazır kurulu bir Chromium kullanılacaksa yolu PW_CHROMIUM ile verilebilir.
    launchOptions: process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {},
  },
  webServer: {
    command: `rm -rf build/e2e-veri && node dist/server/server.mjs --http-only --port ${PORT} --data-dir build/e2e-veri`,
    url: `http://localhost:${PORT}/api/durum`,
    reuseExistingServer: false,
    env: { HALUKU_CEVRIMDISI: "1" },
    timeout: 30_000,
  },
});
