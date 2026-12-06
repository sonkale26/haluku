import { defineConfig } from "vitest/config";

// Tarayıcı testleri (e2e/) Playwright ile ayrıca çalışır.
export default defineConfig({
  test: {
    include: ["test/**/*.test.ts"],
  },
});
