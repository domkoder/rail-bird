import { test, expect, type Page } from "@playwright/test";

async function stubShellNetworkCalls(page: Page) {
  await page.route("**/api/rpc/**", async (route) => {
    const body = route.request().postDataJSON() as { id?: number; method?: string } | null;
    const id = body?.id ?? 1;
    const method = body?.method ?? "";

    if (method === "getBalance") {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ jsonrpc: "2.0", id, result: { context: { slot: 1 }, value: 0 } }),
      });
      return;
    }

    if (method === "getTokenAccountBalance") {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          jsonrpc: "2.0",
          id,
          result: {
            context: { slot: 1 },
            value: { amount: "100000000", decimals: 6, uiAmount: 100, uiAmountString: "100" },
          },
        }),
      });
      return;
    }

    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ jsonrpc: "2.0", id, result: [] }),
    });
  });

  await page.route("**/api/faucet", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ok: true }),
    });
  });

  await page.route("**/api/rails/enrichment**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        degraded: false,
        verifiedResolvers: {},
        railMetadata: {},
        oddsSnapshots: {},
      }),
    });
  });
}

test.describe("/docs user documentation", () => {
  test("navigates from global top nav to /docs, jumps via desktop TOC, and toggles Under the Hood callouts", async ({
    page,
  }) => {
    await stubShellNetworkCalls(page);
    await page.setViewportSize({ width: 1280, height: 900 });

    await page.goto("/");
    const docsNavLink = page.getByRole("link", { name: "Docs", exact: true });
    await expect(docsNavLink).toBeVisible();
    await docsNavLink.click();

    await expect(page).toHaveURL(/\/docs$/, { timeout: 20_000 });
    await expect(
      page.getByRole("heading", { level: 1, name: /RailBird User Guide/i }),
    ).toBeVisible();

    // No custom search bar on /docs (users rely on browser Cmd+F / Ctrl+F)
    await expect(page.getByRole("searchbox")).toHaveCount(0);

    // Desktop sticky TOC is visible and jumps to Section 3
    const desktopToc = page.getByTestId("docs-desktop-toc");
    await expect(desktopToc).toBeVisible();
    await desktopToc.getByRole("link", { name: /Board & Watch Parties/i }).click();
    await expect(page).toHaveURL(/\/docs#board-and-watch-parties$/);

    // All 8 sections and both sub-anchors are present
    await expect(page.locator("#quick-start")).toBeVisible();
    await expect(page.locator("#modes-and-wallets")).toBeVisible();
    await expect(page.locator("#board-and-watch-parties")).toBeVisible();
    await expect(page.locator("#fair-odds")).toBeVisible();
    await expect(page.locator("#rail-lifecycle")).toBeVisible();
    await expect(page.locator("#live-trading")).toBeVisible();
    await expect(page.locator("#trust-and-edge-cases")).toBeVisible();
    await expect(page.locator("#hosts-and-streamers")).toBeVisible();
    await expect(page.locator("#analytics")).toBeVisible();
    await expect(page.locator("#glossary-and-faq")).toBeVisible();

    // Comparison tables, lifecycle diagram, and worked payout example render cleanly
    await expect(page.getByText("$10 USDC").first()).toBeVisible();
    await expect(page.getByText("Verified Rail").first()).toBeVisible();
    await expect(page.getByText("Community Rail").first()).toBeVisible();
    await expect(page.getByTestId("docs-lifecycle-diagram")).toBeVisible();
    await expect(page.getByTestId("docs-worked-example")).toBeVisible();
    await expect(page.getByText(/0\.5% \/ 1\.0% \/ 2\.0%/i)).toBeVisible();
    await expect(page.getByText(/Single-Resolver Trust Boundary/i)).toBeVisible();
    await expect(page.getByText(/OBS Broadcast Overlay Setup/i)).toBeVisible();
    await expect(page.getByText(/pollMs/i)).toBeVisible();
    await expect(page.getByText(/Verified Resolver Track Record/i)).toBeVisible();

    // Collapsible "Under the Hood" callouts start collapsed and expand on click
    const underTheHoodTrigger = page.getByRole("button", {
      name: /Under the Hood: Solana Clusters & Browser Burner Storage/i,
    });
    await expect(underTheHoodTrigger).toBeVisible();
    await expect(underTheHoodTrigger).toHaveAttribute("aria-expanded", "false");
    await underTheHoodTrigger.click();
    await expect(underTheHoodTrigger).toHaveAttribute("aria-expanded", "true");
    await expect(page.getByText(/Solana Devnet/i).first()).toBeVisible();

    const protocolTrigger = page.getByRole("button", {
      name: /Under the Hood: Bet Vault v2, pm-AMM & Server-Verified Enrichment/i,
    });
    await expect(protocolTrigger).toBeVisible();
    await expect(protocolTrigger).toHaveAttribute("aria-expanded", "false");
    await protocolTrigger.click();
    await expect(protocolTrigger).toHaveAttribute("aria-expanded", "true");
    await expect(page.getByText(/GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y/i)).toBeVisible();
  });

  test("renders compact mobile jump-to-section index on narrow screens", async ({ page }) => {
    await stubShellNetworkCalls(page);
    await page.setViewportSize({ width: 390, height: 844 });

    await page.goto("/docs");

    const mobileIndex = page.getByTestId("docs-mobile-jump-index");
    await expect(mobileIndex).toBeVisible();
    await expect(page.getByTestId("docs-desktop-toc")).toBeHidden();

    await mobileIndex.getByRole("link", { name: /Modes & Wallets/i }).click();
    await expect(page).toHaveURL(/\/docs#modes-and-wallets$/);
    await expect(page.locator("#modes-and-wallets")).toBeVisible();
  });
});
