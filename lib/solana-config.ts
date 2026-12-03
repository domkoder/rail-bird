import { Connection, PublicKey } from "@solana/web3.js";
import { PmAmmClient } from "@pm-amm/sdk";
import {
  DEVNET_FAUCET_URL,
  DEVNET_USDC_MINT_STR,
  MAINNET_USDC_MINT_STR,
  PROGRAM_ID_STR,
  PUBLIC_RPC_URLS,
  isNetworkId,
  type NetworkId,
} from "./network-constants";

export {
  DEVNET_FAUCET_URL,
  DEVNET_USDC_MINT_STR,
  MAINNET_USDC_MINT_STR,
  PROGRAM_ID_STR,
  PUBLIC_RPC_URLS,
  isNetworkId,
  type NetworkId,
};

export interface NetworkConfig {
  id: NetworkId;
  label: string;
  clusterLabel: string;
  rpcProxyPath: string;
  publicRpcUrl: string;
  programId: PublicKey;
  usdcMint: PublicKey;
  usdcSymbol: string;
  faucetUrl: string | null;
  solscanCluster: "devnet" | "mainnet-beta";
}

const NETWORK_CONFIGS: Record<NetworkId, NetworkConfig> = {
  devnet: {
    id: "devnet",
    label: "Practice Mode",
    clusterLabel: "Devnet",
    rpcProxyPath: "/api/rpc/devnet",
    publicRpcUrl: PUBLIC_RPC_URLS.devnet,
    programId: new PublicKey(PROGRAM_ID_STR),
    usdcMint: new PublicKey(DEVNET_USDC_MINT_STR),
    usdcSymbol: "mUSDC",
    faucetUrl: DEVNET_FAUCET_URL,
    solscanCluster: "devnet",
  },
  mainnet: {
    id: "mainnet",
    label: "Live Mode",
    clusterLabel: "Mainnet",
    rpcProxyPath: "/api/rpc/mainnet",
    publicRpcUrl: PUBLIC_RPC_URLS.mainnet,
    programId: new PublicKey(PROGRAM_ID_STR),
    usdcMint: new PublicKey(MAINNET_USDC_MINT_STR),
    usdcSymbol: "USDC",
    faucetUrl: null,
    solscanCluster: "mainnet-beta",
  },
};

export function getNetworkConfig(network: NetworkId): NetworkConfig {
  return NETWORK_CONFIGS[network];
}

export function getBrowserRpcEndpoint(network: NetworkId): string {
  const path = NETWORK_CONFIGS[network].rpcProxyPath;
  if (typeof window !== "undefined" && window.location?.origin) {
    return `${window.location.origin}${path}`;
  }
  return `http://127.0.0.1:3000${path}`;
}

export function createBrowserConnection(network: NetworkId, endpoint?: string): Connection {
  return new Connection(endpoint ?? getBrowserRpcEndpoint(network), "confirmed");
}

export function createReadOnlyClient(network: NetworkId, endpoint?: string): PmAmmClient {
  const cfg = getNetworkConfig(network);
  const connection = createBrowserConnection(network, endpoint);
  return PmAmmClient.readOnly(connection, cfg.programId, cfg.usdcMint, {
    commitment: "confirmed",
  });
}
