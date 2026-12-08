import { test, expect } from "@playwright/test";
import { PublicKey } from "@solana/web3.js";
import { MintLayout, TOKEN_PROGRAM_ID } from "@solana/spl-token";
import { DEVNET_USDC_MINT_STR } from "../../lib/network-constants";

function buildMockUsdcMintBase64(): string {
  const buf = Buffer.alloc(MintLayout.span);
  MintLayout.encode(
    {
      mintAuthorityOption: 0,
      mintAuthority: PublicKey.default,
      supply: BigInt(1_000_000_000_000),
      decimals: 6,
      isInitialized: true,
      freezeAuthorityOption: 0,
      freezeAuthority: PublicKey.default,
    },
    buf,
  );
  return buf.toString("base64");
}

test("Create Rail supports presets, 64-byte validation, Advanced overrides, auto Practice top-up, metadata write, and redirect", async ({
  page,
}) => {
  const captured: {
    topupCalled: boolean;
    topupBody: { wallet?: string; network?: string } | null;
    metadataCalled: boolean;
    metadataBody: { streamUrl?: string | null; venue?: string | null; signature?: string } | null;
  } = {
    topupCalled: false,
    topupBody: null,
    metadataCalled: false,
    metadataBody: null,
  };

  await page.route("**/api/faucet", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ok: true }),
    });
  });

  await page.route("**/api/practice-topup", async (route) => {
    captured.topupCalled = true;
    captured.topupBody = route.request().postDataJSON() as { wallet?: string; network?: string };
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        ok: true,
        status: "topped-up",
        toppedUpSol: 0.05,
        balanceSol: 0.08,
        targetSol: 0.08,
        signature: "mock-topup-sig",
      }),
    });
  });

  await page.route("**/api/rails/*/metadata", async (route) => {
    captured.metadataCalled = true;
    captured.metadataBody = route.request().postDataJSON() as {
      streamUrl?: string | null;
      venue?: string | null;
      signature?: string;
    };
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ok: true, degraded: false, metadata: null }),
    });
  });

  await page.route("**/api/rpc/devnet", async (route) => {
    const req = route.request().postDataJSON() as {
      id: number;
      method: string;
      params?: unknown[];
    };

    const respond = (result: unknown) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ jsonrpc: "2.0", id: req.id, result }),
      });

    switch (req.method) {
      case "getBalance":
        return respond({
          context: { slot: 100 },
          // Below 0.08 SOL before top-up, 0.08 SOL after top-up
          value: captured.topupCalled ? 80_000_000 : 30_000_000,
        });
      case "getTokenAccountBalance":
        return respond({
          context: { slot: 100 },
          value: {
            amount: "100000000",
            decimals: 6,
            uiAmount: 100,
            uiAmountString: "100",
          },
        });
      case "getBlockHeight":
      case "getSlot":
        return respond(101);
      case "getAccountInfo": {
        const pubkey = req.params?.[0] as string | undefined;
        if (pubkey === DEVNET_USDC_MINT_STR) {
          return respond({
            context: { slot: 100 },
            value: {
              data: [buildMockUsdcMintBase64(), "base64"],
              executable: false,
              lamports: 1_461_600,
              owner: TOKEN_PROGRAM_ID.toBase58(),
              rentEpoch: 0,
            },
          });
        }
        return respond({ context: { slot: 100 }, value: null });
      }
      case "getLatestBlockhash":
        return respond({
          context: { slot: 100 },
          value: {
            blockhash: "11111111111111111111111111111111",
            lastValidBlockHeight: 999999,
          },
        });
      case "sendTransaction":
        return respond(
          "5VERv8NMvzbJMEkV8xnrLkEaWRtSz9CosKDYjCJjBRnbJLgp8uirBgmQpjKhoR4tjF3ZpRzrFmBV6UjKdiSZkQUW",
        );
      case "getSignatureStatuses":
        return respond({
          context: { slot: 101 },
          value: [
            {
              slot: 101,
              confirmations: 1,
              err: null,
              confirmationStatus: "confirmed",
            },
          ],
        });
      default:
        return respond(null);
    }
  });

  await page.goto("/create");

  // 1. All 3 presets visible, Advanced overrides collapsed by default
  await expect(page.getByRole("heading", { name: "Create a Rail" })).toBeVisible();
  await expect(page.getByText("Quick Hall Match", { exact: true })).toBeVisible();
  await expect(page.getByText("Stream / League Set", { exact: true })).toBeVisible();
  await expect(page.getByText("Pro Watch-Party Final", { exact: true })).toBeVisible();
  await expect(page.getByLabel("AMM Liquidity Slice (%)")).toHaveCount(0);

  // 2. Selecting Pro Watch-Party Final updates preview to Snooker R10
  await page.getByRole("button", { name: "Select Pro Watch-Party Final" }).click();
  await expect(
    page.getByText("RB|Snooker|R10|Ronnie O'Sullivan vs Judd Trump", { exact: true }),
  ).toBeVisible();

  // 3. Oversized Match title (> 64 UTF-8 bytes) blocks submit
  const playerAInput = page.getByLabel("Player A");
  await playerAInput.fill("Alexander Superlongname-Championship-Finalist");
  await expect(page.getByText(/max 64/i)).toBeVisible();
  await expect(page.getByRole("button", { name: "Create Rail in Practice Mode" })).toBeDisabled();

  // Restore valid name
  await playerAInput.fill("Ronnie O'Sullivan");
  await expect(page.getByRole("button", { name: "Create Rail in Practice Mode" })).toBeEnabled();

  // 4. Toggle Advanced protocol overrides and adjust AMM Liquidity Slice
  await page.getByRole("switch", { name: /Advanced protocol overrides/i }).click();
  const lpInput = page.getByLabel("AMM Liquidity Slice (%)");
  await expect(lpInput).toBeVisible();
  await lpInput.fill("55");

  // 5. Enter optional YouTube stream URL and venue
  await page
    .getByLabel(/Stream URL/i)
    .fill("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
  await page.getByLabel(/Venue/i).fill("York Barbican");

  // 6. Submit -> auto Practice SOL top-up + signed metadata + redirect to /rail/[pda]
  await page.getByRole("button", { name: "Create Rail in Practice Mode" }).click();

  await page.waitForURL(/\/rail\/[1-9A-HJ-NP-Za-km-z]{32,44}$/);
  await expect(page.getByRole("button", { name: "Share & QR" })).toBeVisible();
  expect(captured.topupCalled).toBe(true);
  expect(captured.topupBody?.network).toBe("devnet");
  expect(captured.metadataCalled).toBe(true);
  expect(captured.metadataBody?.streamUrl).toBe("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
  expect(captured.metadataBody?.venue).toBe("York Barbican");
  expect(captured.metadataBody?.signature).toBeTruthy();
});
