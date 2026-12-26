import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "tests/browser",
  use: { baseURL: "http://localhost:3100", headless: true },
  webServer: {
    command: "node node_modules/next/dist/bin/next start -p 3100",
    url: "http://localhost:3100",
    reuseExistingServer: !process.env.CI,
    timeout: 60000,
  },
  projects: [
    { name: "desktop", use: { viewport: { width: 1440, height: 1000 } } },
    { name: "mobile", use: { viewport: { width: 320, height: 844 } } },
    { name: "tablet", use: { viewport: { width: 768, height: 1000 } } },
    { name: "laptop", use: { viewport: { width: 1024, height: 900 } } },
  ],
});
