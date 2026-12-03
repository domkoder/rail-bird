import {
  Connection,
  PublicKey,
  type Keypair,
  type Transaction,
  type VersionedTransaction,
} from "@solana/web3.js";
import { AnchorProvider } from "@anchor-lang/core";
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
  const connection = new Connection(endpoint ?? getBrowserRpcEndpoint(network), "confirmed");

  // Next.js /api/rpc/[network] is an HTTP-only JSON-RPC proxy (no WebSocket endpoint).
  // Override confirmTransaction to poll getSignatureStatuses over HTTP so Anchor/SDK
  // transactions confirm reliably in the browser without hanging on a dead ws:// upgrade.
  const pollConfirm = async (
    strategyOrSignature: string | { signature: string },
  ) => {
    const signature =
      typeof strategyOrSignature === "string"
        ? strategyOrSignature
        : strategyOrSignature.signature;
    const deadline = Date.now() + 30_000;

    while (Date.now() < deadline) {
      const statuses = await connection.getSignatureStatuses([signature]);
      const status = statuses.value[0];
      if (status) {
        if (status.err) {
          return {
            context: statuses.context,
            value: { err: status.err },
          };
        }
        if (
          status.confirmationStatus === "confirmed" ||
          status.confirmationStatus === "finalized"
        ) {
          return {
            context: statuses.context,
            value: { err: null },
          };
        }
      }
      await new Promise((resolve) => setTimeout(resolve, 400));
    }

    throw new Error(`Transaction ${signature} was not confirmed within 30 seconds.`);
  };

  connection.confirmTransaction = pollConfirm as Connection["confirmTransaction"];
  return connection;
}

export function createReadOnlyClient(network: NetworkId, endpoint?: string): PmAmmClient {
  const cfg = getNetworkConfig(network);
  const connection = createBrowserConnection(network, endpoint);
  return PmAmmClient.readOnly(connection, cfg.programId, cfg.usdcMint, {
    commitment: "confirmed",
  });
}

export function createBurnerSigningClient(
  network: NetworkId,
  keypair: Keypair,
  endpoint?: string,
): PmAmmClient {
  const cfg = getNetworkConfig(network);
  const connection = createBrowserConnection(network, endpoint);
  const wallet = {
    publicKey: keypair.publicKey,
    payer: keypair,
    signTransaction: async <T extends Transaction | VersionedTransaction>(tx: T): Promise<T> => {
      if ("version" in tx) {
        tx.sign([keypair]);
      } else {
        tx.partialSign(keypair);
      }
      return tx;
    },
    signAllTransactions: async <T extends Transaction | VersionedTransaction>(
      txs: T[],
    ): Promise<T[]> =>
      txs.map((tx) => {
        if ("version" in tx) {
          tx.sign([keypair]);
        } else {
          tx.partialSign(keypair);
        }
        return tx;
      }),
  };

  const provider = new AnchorProvider(connection, wallet, {
    commitment: "confirmed",
  });
  return PmAmmClient.fromProvider(provider, cfg.programId, cfg.usdcMint);
}
