/* eslint-disable @typescript-eslint/no-require-imports */
/**
 * RailBird Devnet Quickstart & Smoke Check
 *
 * Creates (or reuses) ./.devnet-quickstart-wallet.json, tops up free Devnet mUSDC + SOL
 * via Predict's Devnet faucet, creates a real RailBird cue-sports Rail on Solana Devnet,
 * and places initial Opening Stakes on both sides.
 *
 * Run: yarn quickstart:devnet
 */
const fs = require("fs");
const path = require("path");
const { Connection, Keypair, PublicKey, LAMPORTS_PER_SOL } = require("@solana/web3.js");
const { AnchorProvider, Wallet } = require("@anchor-lang/core");
const { PmAmmClient, solscanTxUrl, solscanAccountUrl } = require("@pm-amm/sdk");

const RPC = process.env.SOLANA_DEVNET_RPC_URL || "https://api.devnet.solana.com";
const PROGRAM_ID = new PublicKey("GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y");
const DEVNET_USDC_MINT = new PublicKey("3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ");
const FAUCET_URL = "https://pm-amm-devnet.vercel.app/api/faucet";
const WALLET_PATH = path.join(__dirname, "..", ".devnet-quickstart-wallet.json");

function loadOrCreateWallet() {
  if (fs.existsSync(WALLET_PATH)) {
    const secret = JSON.parse(fs.readFileSync(WALLET_PATH, "utf8"));
    return Keypair.fromSecretKey(Uint8Array.from(secret));
  }
  const kp = Keypair.generate();
  fs.writeFileSync(WALLET_PATH, JSON.stringify(Array.from(kp.secretKey)));
  console.log("Created new Devnet builder wallet:", WALLET_PATH);
  return kp;
}

async function ensureFaucet(connection, pubkey) {
  const sol = (await connection.getBalance(pubkey)) / LAMPORTS_PER_SOL;
  console.log(`Builder wallet: ${pubkey.toBase58()} (SOL: ${sol.toFixed(4)})`);
  const res = await fetch(FAUCET_URL, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ wallet: pubkey.toBase58() }),
  });
  const body = await res.json();
  if (res.ok && body.ok) {
    console.log(`Faucet funded: ${body.amount} mUSDC, ${body.sol ?? 0} SOL`);
    console.log("Faucet tx:", solscanTxUrl(body.signature, "devnet"));
    await connection.confirmTransaction(body.signature, "confirmed");
  } else {
    console.log(`Faucet note (${res.status}):`, body.error || body);
  }
}

async function main() {
  const connection = new Connection(RPC, "confirmed");
  const keypair = loadOrCreateWallet();
  await ensureFaucet(connection, keypair.publicKey);

  const solAfter = (await connection.getBalance(keypair.publicKey)) / LAMPORTS_PER_SOL;
  if (solAfter < 0.06) {
    console.log(
      `\nYour Devnet builder wallet needs ~0.06+ Devnet SOL for Rail account rent (current: ${solAfter.toFixed(4)} SOL).`,
    );
    console.log(`  Wallet pubkey: ${keypair.publicKey.toBase58()}`);
    console.log("  Top up via POST /api/practice-topup or https://faucet.solana.com");
    console.log("  Then re-run: yarn quickstart:devnet");
    process.exit(0);
  }

  const provider = new AnchorProvider(connection, new Wallet(keypair), {
    commitment: "confirmed",
  });
  const client = PmAmmClient.fromProvider(provider, PROGRAM_ID, DEVNET_USDC_MINT);

  const matchName = "RB|9-Ball|R7|Ade vs Tunde";
  console.log(`\nCreating RailBird Rail: "${matchName}"...`);

  const created = await client.send.createBetVault({
    name: matchName,
    commitDurationSecs: 300,
    marketDurationSecs: 3600,
    minTotal: 10,
    lpBps: 5000,
    resolver: keypair.publicKey,
    voidGraceSecs: 600,
  });

  console.log("Rail Created!");
  console.log("  Vault ID: ", created.vaultId);
  console.log("  Rail PDA: ", created.betVaultPda);
  console.log("  Tx:       ", solscanTxUrl(created.signature, "devnet"));
  console.log("  Account:  ", solscanAccountUrl(created.betVaultPda, "devnet"));

  const vaultPk = new PublicKey(created.betVaultPda);
  console.log("\nPlacing Opening Stakes (14 mUSDC on Ade / YES, 6 mUSDC on Tunde / NO)...");
  const sigYes = await client.send.betCommit(vaultPk, "yes", 14);
  console.log("  Committed 14 mUSDC on YES (Ade):  ", solscanTxUrl(sigYes, "devnet"));
  const sigNo = await client.send.betCommit(vaultPk, "no", 6);
  console.log("  Committed  6 mUSDC on NO  (Tunde):", solscanTxUrl(sigNo, "devnet"));

  console.log(`\nDone! Open in RailBird app: /rail/${created.betVaultPda}`);
}

main().catch((err) => {
  console.error("Quickstart error:", err);
  process.exit(1);
});
