import { PublicKey, type Connection } from "@solana/web3.js";
import { getAssociatedTokenAddressSync } from "@solana/spl-token";
import type {
  BetPositionAccount,
  BetVaultAccount,
  MarketAccount,
  PmAmmClient,
} from "@pm-amm/sdk";
import { decodeOnChainName, parseRailBirdName, type ParsedMatch } from "./match-format";
import { deriveRailOdds, type RailOdds } from "./pm-amm-helpers";
import type { RailLifecycleStateInput } from "./rail-lifecycle";

const DEFAULT_PUBKEY_STR = PublicKey.default.toBase58();
const MICRO_USDC = 1_000_000;

export interface LoadedRailDetail {
  pda: string;
  marketPda: string | null;
  vault: BetVaultAccount;
  market: MarketAccount | null;
  position: BetPositionAccount | null;
  match: ParsedMatch;
  odds: RailOdds;
  yesTotalUsdc: number;
  noTotalUsdc: number;
  minTotalUsdc: number;
  payoutPoolUsdc: number;
  userYesStakeUsdc: number;
  userNoStakeUsdc: number;
  userYesSharesUsdc: number;
  userNoSharesUsdc: number;
  allowlist: string[];
}

async function fetchSplBalance(
  connection: Connection,
  mint: PublicKey,
  owner: PublicKey,
): Promise<number> {
  try {
    const ata = getAssociatedTokenAddressSync(mint, owner);
    const bal = await connection.getTokenAccountBalance(ata);
    const parsed = Number(bal.value.uiAmount ?? bal.value.uiAmountString ?? 0);
    return Number.isFinite(parsed) ? parsed : 0;
  } catch {
    return 0;
  }
}

export async function fetchRailDetail(
  client: PmAmmClient,
  pdaStr: string,
  walletPubkey: PublicKey | null,
  now = Math.floor(Date.now() / 1000),
): Promise<LoadedRailDetail | null> {
  const vaultPda = new PublicKey(pdaStr);
  const vault = await client.fetchBetVault(vaultPda);
  if (!vault) {
    return null;
  }

  const marketStr = vault.market.toBase58();
  const hasMarket = vault.launched && marketStr !== DEFAULT_PUBKEY_STR;

  const [market, position] = await Promise.all([
    hasMarket ? client.fetchMarket(vault.market) : Promise.resolve(null),
    walletPubkey
      ? client.fetchBetPosition(vaultPda, walletPubkey).catch(() => null)
      : Promise.resolve(null),
  ]);

  let userYesSharesUsdc = 0;
  let userNoSharesUsdc = 0;
  if (market && walletPubkey) {
    [userYesSharesUsdc, userNoSharesUsdc] = await Promise.all([
      fetchSplBalance(client.connection, market.yesMint, walletPubkey),
      fetchSplBalance(client.connection, market.noMint, walletPubkey),
    ]);
  }

  const rawName = decodeOnChainName(vault.name);
  const match = parseRailBirdName(rawName);
  const odds = deriveRailOdds(vault, market, now);

  const allowlistLen = Math.max(0, Math.min(vault.allowlistLen ?? 0, vault.allowlist?.length ?? 0));
  const allowlist = (vault.allowlist ?? [])
    .slice(0, allowlistLen)
    .map((pk) => pk.toBase58())
    .filter((pk) => pk !== DEFAULT_PUBKEY_STR);

  return {
    pda: vaultPda.toBase58(),
    marketPda: hasMarket ? marketStr : null,
    vault,
    market,
    position,
    match,
    odds,
    yesTotalUsdc: vault.yesTotal.toNumber() / MICRO_USDC,
    noTotalUsdc: vault.noTotal.toNumber() / MICRO_USDC,
    minTotalUsdc: vault.minTotal.toNumber() / MICRO_USDC,
    payoutPoolUsdc: vault.payoutPool.toNumber() / MICRO_USDC,
    userYesStakeUsdc: position ? position.yesAmount.toNumber() / MICRO_USDC : 0,
    userNoStakeUsdc: position ? position.noAmount.toNumber() / MICRO_USDC : 0,
    userYesSharesUsdc,
    userNoSharesUsdc,
    allowlist,
  };
}

export function toLifecycleStateInput(
  detail: LoadedRailDetail,
  walletPubkey: string | null,
  now = Math.floor(Date.now() / 1000),
): RailLifecycleStateInput {
  return {
    authority: detail.vault.authority.toBase58(),
    resolver: detail.vault.resolver.toBase58(),
    commitEndTs: detail.vault.commitEndTs.toNumber(),
    marketEndTs: (detail.market?.endTs ?? detail.vault.marketEndTs).toNumber(),
    voidGraceSecs: detail.vault.voidGraceSecs.toNumber(),
    yesTotalUsdc: detail.yesTotalUsdc,
    noTotalUsdc: detail.noTotalUsdc,
    minTotalUsdc: detail.minTotalUsdc,
    launched: detail.vault.launched,
    settled: detail.vault.settled,
    voided: detail.vault.voided,
    refunding: detail.vault.refunding,
    winningSide: detail.vault.winningSide,
    payoutPoolUsdc: detail.payoutPoolUsdc,
    allowlist: detail.allowlist,
    marketResolved: Boolean(detail.market?.resolved),
    marketWinningSide: detail.market?.winningSide ?? 0,
    userYesStakeUsdc: detail.userYesStakeUsdc,
    userNoStakeUsdc: detail.userNoStakeUsdc,
    userYesSharesUsdc: detail.userYesSharesUsdc,
    userNoSharesUsdc: detail.userNoSharesUsdc,
    walletPubkey,
    now,
  };
}
