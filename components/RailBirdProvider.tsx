"use client";

import "@/lib/polyfills";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { Keypair, PublicKey } from "@solana/web3.js";
import type { PmAmmClient } from "@pm-amm/sdk";
import { WalletProvider, useWallet } from "@solana/wallet-adapter-react";
import type { Adapter, WalletError } from "@solana/wallet-adapter-base";
import { ed25519 } from "@noble/curves/ed25519";
import { LinkProvider } from "@astryxdesign/core/Link";
import { AppLink } from "@/components/AppLink";
import { readSessionNetwork, writeSessionNetwork } from "@/lib/network-session";
import {
  exportBurnerSecretKey,
  fetchWalletBalances,
  importBurnerSecretKey,
  loadOrCreateBurnerKeypair,
  requestPracticeFaucet,
  resetBurnerKeypair,
  type FaucetResult,
  type WalletBalances,
} from "@/lib/burner-wallet";
import {
  createBrowserConnection,
  createBurnerSigningClient,
  createWalletSigningClient,
  getNetworkConfig,
  type NetworkConfig,
  type NetworkId,
} from "@/lib/solana-config";

const EMPTY_WALLET_ADAPTERS: Adapter[] = [];

export interface RailBirdContextValue {
  network: NetworkId;
  networkConfig: NetworkConfig;
  isPracticeMode: boolean;
  setNetwork: (network: NetworkId) => void;
  burnerKeypair: Keypair | null;
  publicKey: PublicKey | null;
  isWalletConnected: boolean;
  connectedWalletName: string | null;
  balances: WalletBalances;
  isLoadingBalances: boolean;
  isFunding: boolean;
  faucetNotice: FaucetResult | null;
  walletError: string | null;
  clearWalletError: () => void;
  isWalletPickerOpen: boolean;
  openWalletPicker: () => void;
  closeWalletPicker: () => void;
  refreshBalances: () => Promise<void>;
  topUpPracticeWallet: () => Promise<FaucetResult | null>;
  resetPracticeBurner: () => Promise<FaucetResult>;
  exportPracticeKey: () => string | null;
  importPracticeKey: (raw: string) => Promise<void>;
  /** Creates a signing PmAmmClient bound strictly to the active mode's wallet (Practice burner or Live Wallet Standard). */
  createSigningClient: () => PmAmmClient;
  /** Signs an arbitrary message with the active wallet (Practice burner or Live Wallet Standard `signMessage`). */
  signMessage: ((message: Uint8Array) => Promise<Uint8Array>) | null;
}

const RailBirdContext = createContext<RailBirdContextValue | null>(null);

function RailBirdProviderInner({
  children,
  network,
  hasHydratedNetwork,
  onNetworkChange,
  walletError,
  clearWalletError,
}: {
  children: ReactNode;
  network: NetworkId;
  hasHydratedNetwork: boolean;
  onNetworkChange: (next: NetworkId) => void;
  walletError: string | null;
  clearWalletError: () => void;
}) {
  const walletAdapter = useWallet();

  const [burnerKeypair, setBurnerKeypair] = useState<Keypair | null>(null);
  const [balanceState, setBalanceState] = useState<{
    network: NetworkId | null;
    walletKey: string | null;
    balances: WalletBalances;
  }>({
    network: null,
    walletKey: null,
    balances: { sol: 0, usdc: 0 },
  });
  const [isFunding, setIsFunding] = useState(false);
  const [faucetNotice, setFaucetNotice] = useState<FaucetResult | null>(null);
  const [isWalletPickerOpen, setIsWalletPickerOpen] = useState(false);

  const autoFundedPubkeyRef = useRef<string | null>(null);
  const balanceReqIdRef = useRef(0);
  const inFlightBalanceRef = useRef<Map<string, Promise<WalletBalances>>>(new Map());
  const networkRef = useRef<NetworkId>(network);

  useEffect(() => {
    networkRef.current = network;
  }, [network]);

  const networkConfig = useMemo(() => getNetworkConfig(network), [network]);
  const isPracticeMode = network === "devnet";

  const burnerPublicKey = useMemo(
    () => burnerKeypair?.publicKey ?? null,
    [burnerKeypair],
  );

  const publicKey = useMemo(
    () =>
      isPracticeMode
        ? burnerPublicKey
        : walletAdapter.connected
          ? (walletAdapter.publicKey ?? null)
          : null,
    [burnerPublicKey, isPracticeMode, walletAdapter.connected, walletAdapter.publicKey],
  );

  const isWalletConnected = isPracticeMode
    ? Boolean(burnerKeypair)
    : Boolean(walletAdapter.connected && walletAdapter.publicKey);

  const connectedWalletName =
    !isPracticeMode && walletAdapter.connected
      ? (walletAdapter.wallet?.adapter.name ?? null)
      : null;

  const setNetwork = useCallback(
    (next: NetworkId) => {
      if (next === networkRef.current) return;
      networkRef.current = next;
      balanceReqIdRef.current += 1;
      onNetworkChange(next);
      clearWalletError();
      if (next === "mainnet") {
        setFaucetNotice(null);
      } else {
        setIsWalletPickerOpen(false);
      }
    },
    [clearWalletError, onNetworkChange],
  );

  const openWalletPicker = useCallback(() => {
    clearWalletError();
    setIsWalletPickerOpen(true);
  }, [clearWalletError]);

  const closeWalletPicker = useCallback(() => {
    setIsWalletPickerOpen(false);
  }, []);

  const loadBalancesFor = useCallback(
    (owner: PublicKey, targetNetwork: NetworkId): Promise<WalletBalances> => {
      const ownerKey = owner.toBase58();
      const dedupeKey = `${targetNetwork}:${ownerKey}`;
      const existing = inFlightBalanceRef.current.get(dedupeKey);
      if (existing) {
        return existing;
      }

      const reqId = ++balanceReqIdRef.current;
      const promise = (async (): Promise<WalletBalances> => {
        try {
          const cfg = getNetworkConfig(targetNetwork);
          const connection = createBrowserConnection(targetNetwork);
          const next = await fetchWalletBalances(connection, owner, cfg.usdcMint);
          if (balanceReqIdRef.current === reqId && networkRef.current === targetNetwork) {
            setBalanceState({ network: targetNetwork, walletKey: ownerKey, balances: next });
          }
          return next;
        } catch {
          if (balanceReqIdRef.current === reqId && networkRef.current === targetNetwork) {
            setBalanceState({
              network: targetNetwork,
              walletKey: ownerKey,
              balances: { sol: 0, usdc: 0 },
            });
          }
          return { sol: 0, usdc: 0 };
        } finally {
          inFlightBalanceRef.current.delete(dedupeKey);
        }
      })();

      inFlightBalanceRef.current.set(dedupeKey, promise);
      return promise;
    },
    [],
  );

  const fundAndRefresh = useCallback(
    async (keypair: Keypair): Promise<FaucetResult> => {
      setIsFunding(true);
      setFaucetNotice(null);
      try {
        const result = await requestPracticeFaucet(keypair.publicKey);
        if (networkRef.current === "devnet") {
          setFaucetNotice(result);
          await loadBalancesFor(keypair.publicKey, "devnet");
        }
        return result;
      } finally {
        setIsFunding(false);
      }
    },
    [loadBalancesFor],
  );

  // Initialize Practice Mode burner wallet lazily once Practice Mode is active after session hydration.
  // Initialize Practice Mode burner wallet once Devnet is active (lazy if the
  // session started in Live Mode), then auto-fund play-money balances once.
  const burnerInitStartedRef = useRef(false);
  useEffect(() => {
    if (!hasHydratedNetwork || network !== "devnet" || burnerInitStartedRef.current) {
      return;
    }
    burnerInitStartedRef.current = true;
    const { keypair, created } = loadOrCreateBurnerKeypair();
    setBurnerKeypair(keypair);

    void (async () => {
      const current = await loadBalancesFor(keypair.publicKey, "devnet");
      const pubkeyStr = keypair.publicKey.toBase58();
      const needsFunding = created || (current.sol < 0.005 && current.usdc < 1);
      if (needsFunding && autoFundedPubkeyRef.current !== pubkeyStr) {
        autoFundedPubkeyRef.current = pubkeyStr;
        await fundAndRefresh(keypair);
      }
    })();
  }, [fundAndRefresh, hasHydratedNetwork, loadBalancesFor, network]);

  // Reload balances whenever active network or active publicKey changes.
  const activePubkeyStr = publicKey?.toBase58() ?? null;
  useEffect(() => {
    if (!publicKey) {
      balanceReqIdRef.current += 1;
      return;
    }
    let cancelled = false;
    void (async () => {
      if (cancelled) return;
      await loadBalancesFor(publicKey, network);
    })();
    return () => {
      cancelled = true;
    };
  }, [activePubkeyStr, loadBalancesFor, network, publicKey]);

  const balances = useMemo<WalletBalances>(() => {
    if (
      activePubkeyStr &&
      balanceState.network === network &&
      balanceState.walletKey === activePubkeyStr
    ) {
      return balanceState.balances;
    }
    return { sol: 0, usdc: 0 };
  }, [activePubkeyStr, balanceState, network]);

  const effectiveIsLoadingBalances =
    Boolean(activePubkeyStr) &&
    (balanceState.network !== network || balanceState.walletKey !== activePubkeyStr);

  const refreshBalances = useCallback(async () => {
    if (!publicKey) return;
    await loadBalancesFor(publicKey, network);
  }, [loadBalancesFor, network, publicKey]);

  const topUpPracticeWallet = useCallback(async () => {
    if (!burnerKeypair) return null;
    return fundAndRefresh(burnerKeypair);
  }, [burnerKeypair, fundAndRefresh]);

  const resetPracticeBurner = useCallback(async () => {
    const next = resetBurnerKeypair();
    setBurnerKeypair(next);
    autoFundedPubkeyRef.current = next.publicKey.toBase58();
    return fundAndRefresh(next);
  }, [fundAndRefresh]);

  const exportPracticeKey = useCallback(() => {
    if (!burnerKeypair) return null;
    return exportBurnerSecretKey(burnerKeypair);
  }, [burnerKeypair]);

  const importPracticeKey = useCallback(
    async (raw: string) => {
      const imported = importBurnerSecretKey(raw);
      setBurnerKeypair(imported);
      autoFundedPubkeyRef.current = imported.publicKey.toBase58();
      setFaucetNotice({ ok: true, message: "Imported Practice Mode burner wallet." });
      await loadBalancesFor(imported.publicKey, "devnet");
    },
    [loadBalancesFor],
  );

  const createSigningClient = useCallback((): PmAmmClient => {
    if (isPracticeMode) {
      if (!burnerKeypair) {
        throw new Error(
          "Practice Mode burner wallet is still initializing. Wait a moment and retry.",
        );
      }
      return createBurnerSigningClient("devnet", burnerKeypair);
    }

    if (
      !walletAdapter.connected ||
      !walletAdapter.publicKey ||
      !walletAdapter.signTransaction
    ) {
      throw new Error(
        "Connect a Solana wallet in Live Mode before signing transactions.",
      );
    }

    return createWalletSigningClient("mainnet", {
      publicKey: walletAdapter.publicKey,
      signTransaction: walletAdapter.signTransaction,
      signAllTransactions: walletAdapter.signAllTransactions,
    });
  }, [
    burnerKeypair,
    isPracticeMode,
    walletAdapter.connected,
    walletAdapter.publicKey,
    walletAdapter.signAllTransactions,
    walletAdapter.signTransaction,
  ]);

  const signMessage = useMemo(() => {
    if (isPracticeMode) {
      if (!burnerKeypair) return null;
      const secret = burnerKeypair.secretKey.slice(0, 32);
      return async (message: Uint8Array): Promise<Uint8Array> => ed25519.sign(message, secret);
    }

    if (
      !walletAdapter.connected ||
      !walletAdapter.publicKey ||
      !walletAdapter.signMessage
    ) {
      return null;
    }

    return walletAdapter.signMessage;
  }, [
    burnerKeypair,
    isPracticeMode,
    walletAdapter.connected,
    walletAdapter.publicKey,
    walletAdapter.signMessage,
  ]);

  const value = useMemo<RailBirdContextValue>(
    () => ({
      network,
      networkConfig,
      isPracticeMode,
      setNetwork,
      burnerKeypair,
      publicKey,
      isWalletConnected,
      connectedWalletName,
      balances,
      isLoadingBalances: effectiveIsLoadingBalances,
      isFunding,
      faucetNotice,
      walletError,
      clearWalletError,
      isWalletPickerOpen,
      openWalletPicker,
      closeWalletPicker,
      refreshBalances,
      topUpPracticeWallet,
      resetPracticeBurner,
      exportPracticeKey,
      importPracticeKey,
      createSigningClient,
      signMessage,
    }),
    [
      network,
      networkConfig,
      isPracticeMode,
      setNetwork,
      burnerKeypair,
      publicKey,
      isWalletConnected,
      connectedWalletName,
      balances,
      effectiveIsLoadingBalances,
      isFunding,
      faucetNotice,
      walletError,
      clearWalletError,
      isWalletPickerOpen,
      openWalletPicker,
      closeWalletPicker,
      refreshBalances,
      topUpPracticeWallet,
      resetPracticeBurner,
      exportPracticeKey,
      importPracticeKey,
      createSigningClient,
      signMessage,
    ],
  );

  return <RailBirdContext.Provider value={value}>{children}</RailBirdContext.Provider>;
}

export function RailBirdProvider({ children }: { children: ReactNode }) {
  const [network, setNetworkState] = useState<NetworkId>("devnet");
  const [hasHydratedNetwork, setHasHydratedNetwork] = useState(false);
  const [walletError, setWalletError] = useState<string | null>(null);

  useEffect(() => {
    const persisted = readSessionNetwork();
    // Hydrate tab-scoped mode after mount so SSR and initial client render stay identical.
    queueMicrotask(() => {
      setNetworkState(persisted);
      setHasHydratedNetwork(true);
    });
  }, []);

  const handleNetworkChange = useCallback((next: NetworkId) => {
    writeSessionNetwork(next);
    setNetworkState(next);
  }, []);

  const handleWalletError = useCallback((error: WalletError) => {
    setWalletError(error.message || "Wallet action failed.");
  }, []);

  const clearWalletError = useCallback(() => {
    setWalletError(null);
  }, []);

  return (
    <LinkProvider component={AppLink}>
      <WalletProvider
        wallets={EMPTY_WALLET_ADAPTERS}
        autoConnect={hasHydratedNetwork && network === "mainnet"}
        onError={handleWalletError}
      >
        <RailBirdProviderInner
          network={network}
          hasHydratedNetwork={hasHydratedNetwork}
          onNetworkChange={handleNetworkChange}
          walletError={walletError}
          clearWalletError={clearWalletError}
        >
          {children}
        </RailBirdProviderInner>
      </WalletProvider>
    </LinkProvider>
  );
}

export function useRailBird(): RailBirdContextValue {
  const ctx = useContext(RailBirdContext);
  if (!ctx) {
    throw new Error("useRailBird must be used within a RailBirdProvider");
  }
  return ctx;
}
