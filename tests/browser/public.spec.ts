import { test, expect } from "@playwright/test";
test("landing connects to honest setup dashboard", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    "Your YouTube.",
  );
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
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
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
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
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
});
test("theme persists and setup endpoint reveals no credentials", async ({
  page,
  request,
}) => {
  await page.goto("/connect");
  const button = page.getByRole("button", { name: /Switch to/ });
  const before = await page.locator("html").getAttribute("data-theme");
  await button.click();
  await expect(page.locator("html")).not.toHaveAttribute("data-theme", before!);
  await page.reload();
  await expect(page.locator("html")).not.toHaveAttribute("data-theme", before!);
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
