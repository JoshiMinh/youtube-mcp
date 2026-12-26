import { test, expect, type Page } from "@playwright/test";

const fits = (page: Page) =>
  page.evaluate(
    () => document.documentElement.scrollWidth <= window.innerWidth,
  );

test("landing connects to honest setup dashboard", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    "Your YouTube.",
  );
  expect(await fits(page)).toBe(true);
  await page.getByRole("link", { name: "Open dashboard" }).click();
  await expect(
    page.getByRole("heading", { name: "A little more in sync." }),
  ).toBeVisible();
  await expect(
    page.getByText("This instance is waiting for setup."),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Connect YouTube" }),
  ).toBeDisabled();
  expect(await fits(page)).toBe(true);
});
test("the home page copies a setup line for an agent", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/");
  await page.getByRole("button", { name: "Copy", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Copied");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(
    /by following http.+\/setup\.md$/,
  );
  await page.getByRole("button", { name: "MCP URL" }).click();
  await page.getByRole("button", { name: "Copy", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Copied");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(
    /\/mcp$/,
  );
});
test("the demo can be paused and switched", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /Find a talk and save it/ }).click();
  await expect(
    page.getByRole("heading", { name: "Find a talk and save it" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Play", exact: true }),
  ).toBeVisible();
  expect(await fits(page)).toBe(true);
});
test("tool search and filters work", async ({ page }) => {
  await page.goto("/tools");
  await page.getByRole("searchbox").fill("delete_playlist");
  await expect(
    page.getByRole("heading", { name: "Delete playlist", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Read", exact: true }).click();
  await expect(page.getByText("No matching tools.")).toBeVisible();
  await page.getByRole("button", { name: "All tools" }).click();
  await expect(
    page.getByRole("heading", { name: "Delete playlist", exact: true }),
  ).toBeVisible();
  expect(await fits(page)).toBe(true);
});
test("the site is dark and setup endpoint reveals no credentials", async ({
  page,
  request,
}) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/connect");
  await expect(page.locator("body")).toHaveCSS(
    "background-color",
    "rgb(15, 15, 15)",
  );
  expect(await fits(page)).toBe(true);
  const r = await request.post("/mcp", {
    data: { jsonrpc: "2.0", id: 1, method: "initialize" },
  });
  expect(r.status()).toBe(503);
  expect(await r.text()).not.toMatch(
    /client_secret|refresh_token|DATABASE_URL|TOKEN_ENCRYPTION_KEY/,
  );
});
test("docs and agent instructions are accessible", async ({
  page,
  request,
}) => {
  await page.goto("/docs");
  await expect(
    page.getByRole("heading", { name: "Get started", exact: true }),
  ).toBeVisible();
  expect((await request.get("/llms.txt")).status()).toBe(200);
  expect(await (await request.get("/setup.md")).text()).toContain(
    "Do not paste tokens",
  );
});
