export type NetworkId = "devnet" | "mainnet";

export const PROGRAM_ID_STR = "GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y";
export const DEVNET_USDC_MINT_STR = "3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ";
export const MAINNET_USDC_MINT_STR = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

export const PUBLIC_RPC_URLS: Record<NetworkId, string> = {
  devnet: "https://api.devnet.solana.com",
  mainnet: "https://api.mainnet-beta.solana.com",
};

export const DEVNET_FAUCET_URL =
  process.env.DEVNET_FAUCET_URL ||
  process.env.NEXT_PUBLIC_DEVNET_FAUCET_URL ||
  "https://pm-amm-devnet.vercel.app/api/faucet";

export const PRACTICE_TOPUP_TARGET_SOL = 0.08;

export function isNetworkId(value: string): value is NetworkId {
  return value === "devnet" || value === "mainnet";
}
