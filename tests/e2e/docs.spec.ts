import { test, expect, type Page } from "@playwright/test";
import { Connection, Keypair, PublicKey } from "@solana/web3.js";
import { BN } from "@anchor-lang/core";
import { PmAmmClient } from "@pm-amm/sdk";
import { DEVNET_USDC_MINT_STR, PROGRAM_ID_STR } from "../../lib/network-constants";

const PROGRAM_ID = new PublicKey(PROGRAM_ID_STR);
const USDC_MINT = new PublicKey(DEVNET_USDC_MINT_STR);

function nameBytes(raw: string): number[] {
  const buf = new Uint8Array(64);
  buf.set(new TextEncoder().encode(raw).slice(0, 64));
  return Array.from(buf);
}

function toI80F48(n: number): BN {
  return new BN((BigInt(Math.round(n)) << BigInt(48)).toString());
}

function createSdkClient(): PmAmmClient {
  return PmAmmClient.readOnly(
    new Connection("https://api.devnet.solana.com"),
    PROGRAM_ID,
    USDC_MINT,
  );
}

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

  test("contextual deep-links from Live Mode banner, Main Board Community Rails, and Create Rail navigate to /docs#<anchor>", async ({
    page,
  }) => {
    await stubShellNetworkCalls(page);

    // 1. Live Mode disclosure banner -> /docs#modes-and-wallets
    await page.goto("/");
    await page.getByRole("radiogroup", { name: "Mode" }).getByRole("radio", { name: "Live" }).click();
    const liveModeLink = page.getByRole("link", {
      name: /Learn more about Live Mode & limits/i,
    });
    await expect(liveModeLink).toBeVisible();
    await liveModeLink.click();
    await expect(page).toHaveURL(/\/docs#modes-and-wallets$/);
    await expect(page.locator("#modes-and-wallets")).toBeVisible();

    // 2. Main Board Community Rails warning -> /docs#trust-and-edge-cases
    await page.goto("/");
    await page.getByRole("tab", { name: /Community Rails/i }).click();
    const communityLink = page.getByRole("link", {
      name: /Learn about Community Rail risks/i,
    });
    await expect(communityLink).toBeVisible();
    await communityLink.click();
    await expect(page).toHaveURL(/\/docs#trust-and-edge-cases$/);
    await expect(page.locator("#trust-and-edge-cases")).toBeVisible();

    // 3. Create Rail form -> /docs#hosts-and-streamers
    await page.goto("/create");
    const hostGuideLink = page.getByRole("link", { name: /Host & Resolver guide/i });
    await expect(hostGuideLink).toBeVisible();
    await hostGuideLink.click();
    await expect(page).toHaveURL(/\/docs#hosts-and-streamers$/);
    await expect(page.locator("#hosts-and-streamers")).toBeVisible();
  });

  test("contextual deep-links from Rail terminal (Community Rail, Opening Stake, Fair Odds, and Live Trade) navigate to /docs#<anchor>", async ({
    page,
  }) => {
    const client = createSdkClient();
    const now = Math.floor(Date.now() / 1000);
    const authority = Keypair.generate().publicKey;
    const resolver = Keypair.generate().publicKey;
    const openingRailPda = Keypair.generate().publicKey.toBase58();
    const liveRailPda = Keypair.generate().publicKey.toBase58();
    const marketPda = Keypair.generate().publicKey;
    const yesMint = Keypair.generate().publicKey;
    const noMint = Keypair.generate().publicKey;

    const openingVaultB64 = Buffer.from(
      await client.program.coder.accounts.encode("betVault", {
        authority,
        resolver,
        vaultId: new BN(101),
        collateralMint: USDC_MINT,
        name: nameBytes("RB|9-Ball|R7|Filler vs Gorst"),
        commitEndTs: new BN(now + 1800),
        marketEndTs: new BN(now + 7200),
        yesTotal: new BN(40_000_000),
        noTotal: new BN(60_000_000),
        commitCount: 3,
        minTotal: new BN(20_000_000),
        lpBps: 5000,
        effectiveLpBps: 5000,
        allowlistLen: 0,
        allowlist: Array.from({ length: 8 }, () => PublicKey.default),
        launched: false,
        priceBps: 4000,
        market: PublicKey.default,
        winningSide: 0,
        settled: false,
        payoutPool: new BN(0),
        claimedStake: new BN(0),
        paidOut: new BN(0),
        refunding: false,
        voidGraceSecs: new BN(3600),
        voided: false,
        bump: 255,
        reserved: new Array(54).fill(0),
      }),
    ).toString("base64");

    const liveVaultB64 = Buffer.from(
      await client.program.coder.accounts.encode("betVault", {
        authority,
        resolver,
        vaultId: new BN(102),
        collateralMint: USDC_MINT,
        name: nameBytes("RB|Snooker|R10|O'Sullivan vs Trump"),
        commitEndTs: new BN(now - 600),
        marketEndTs: new BN(now + 3600),
        yesTotal: new BN(50_000_000),
        noTotal: new BN(50_000_000),
        commitCount: 4,
        minTotal: new BN(20_000_000),
        lpBps: 5000,
        effectiveLpBps: 5000,
        allowlistLen: 0,
        allowlist: Array.from({ length: 8 }, () => PublicKey.default),
        launched: true,
        priceBps: 5000,
        market: marketPda,
        winningSide: 0,
        settled: false,
        payoutPool: new BN(0),
        claimedStake: new BN(0),
        paidOut: new BN(0),
        refunding: false,
        voidGraceSecs: new BN(3600),
        voided: false,
        bump: 255,
        reserved: new Array(54).fill(0),
      }),
    ).toString("base64");

    const marketB64 = Buffer.from(
      await client.program.coder.accounts.encode("market", {
        authority,
        marketId: new BN(102),
        collateralMint: USDC_MINT,
        yesMint,
        noMint,
        vault: Keypair.generate().publicKey,
        startTs: new BN(now - 600),
        endTs: new BN(now + 3600),
        lZero: toI80F48(1_000_000),
        reserveYes: toI80F48(23_936_537),
        reserveNo: toI80F48(23_936_537),
        lastAccrualTs: new BN(now - 600),
        cumYesPerShare: new BN(0),
        cumNoPerShare: new BN(0),
        totalYesDistributed: new BN(0),
        totalNoDistributed: new BN(0),
        totalLpShares: new BN(0),
        resolved: false,
        winningSide: 0,
        bump: 254,
        name: nameBytes("RB|Snooker|R10|O'Sullivan vs Trump"),
        initialPriceBps: 5000,
        group: PublicKey.default,
        unclaimedExcessYes: new BN(0),
        unclaimedExcessNo: new BN(0),
      }),
    ).toString("base64");

    const accountMap: Record<string, { data: string; owner: string }> = {
      [openingRailPda]: { data: openingVaultB64, owner: PROGRAM_ID_STR },
      [liveRailPda]: { data: liveVaultB64, owner: PROGRAM_ID_STR },
      [marketPda.toBase58()]: { data: marketB64, owner: PROGRAM_ID_STR },
    };

    await page.route("**/api/rpc/**", async (route) => {
      const body = route.request().postDataJSON() as {
        id?: number;
        method?: string;
        params?: unknown[];
      } | null;
      const id = body?.id ?? 1;
      const method = body?.method ?? "";

      if (method === "getAccountInfo") {
        const pubkey = String(body?.params?.[0] ?? "");
        const hit = accountMap[pubkey];
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            jsonrpc: "2.0",
            id,
            result: {
              context: { slot: 1 },
              value: hit
                ? {
                    data: [hit.data, "base64"],
                    executable: false,
                    lamports: 1_000_000,
                    owner: hit.owner,
                    rentEpoch: 0,
                  }
                : null,
            },
          }),
        });
        return;
      }

      if (method === "getMultipleAccounts") {
        const pubkeys = (body?.params?.[0] as string[]) ?? [];
        const values = pubkeys.map((pk) => {
          const hit = accountMap[pk];
          return hit
            ? {
                data: [hit.data, "base64"],
                executable: false,
                lamports: 1_000_000,
                owner: hit.owner,
                rentEpoch: 0,
              }
            : null;
        });
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            jsonrpc: "2.0",
            id,
            result: { context: { slot: 1 }, value: values },
          }),
        });
        return;
      }

      if (method === "getBalance") {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ jsonrpc: "2.0", id, result: { context: { slot: 1 }, value: 0 } }),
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

    await page.route("**/api/rails/*/enrichment**", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          network: "devnet",
          pda: openingRailPda,
          degraded: false,
          verifiedResolvers: {},
          railMetadata: {
            betVaultPda: openingRailPda,
            network: "devnet",
            title: "Filler vs Gorst",
            streamUrl: null,
            venue: "Hall Table 1",
            scoreA: 4,
            scoreB: 2,
            raceTarget: 7,
            frameNote: "Rack 7",
            updatedAt: new Date().toISOString(),
          },
          oddsSnapshots: [],
        }),
      });
    });

    // Opening Stakes Rail: Community Rail warning, Opening Stake lockup, and Fair Odds links
    await page.goto(`/rail/${openingRailPda}`);
    await expect(page.getByText("Community Rail — Unverified Resolver")).toBeVisible();

    await page.getByRole("link", { name: /Learn about Community Rail risks/i }).click();
    await expect(page).toHaveURL(/\/docs#trust-and-edge-cases$/);
    await expect(page.locator("#trust-and-edge-cases")).toBeVisible();

    await page.goto(`/rail/${openingRailPda}`);
    await page.getByRole("link", { name: /How Opening Stakes work/i }).click();
    await expect(page).toHaveURL(/\/docs#rail-lifecycle$/);
    await expect(page.locator("#rail-lifecycle")).toBeVisible();

    await page.goto(`/rail/${openingRailPda}`);
    await page.getByRole("link", { name: /How Score-Implied Fair Odds work/i }).click();
    await expect(page).toHaveURL(/\/docs#fair-odds$/);
    await expect(page.locator("#fair-odds")).toBeVisible();

    // Live Trading Rail: Live Trade panel link -> /docs#live-trading
    await page.goto(`/rail/${liveRailPda}`);
    await expect(page.getByRole("heading", { name: /Phase 3 · Live Trading Active/i })).toBeVisible();
    await page.getByRole("link", { name: /Learn about Live Trades & fees/i }).click();
    await expect(page).toHaveURL(/\/docs#live-trading$/);
    await expect(page.locator("#live-trading")).toBeVisible();
  });
});
