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
import { ed25519 } from "@noble/curves/ed25519";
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
  getNetworkConfig,
  type NetworkConfig,
  type NetworkId,
} from "@/lib/solana-config";

export interface RailBirdContextValue {
  network: NetworkId;
  networkConfig: NetworkConfig;
  isPracticeMode: boolean;
  setNetwork: (network: NetworkId) => void;
  burnerKeypair: Keypair | null;
  publicKey: PublicKey | null;
  balances: WalletBalances;
  isLoadingBalances: boolean;
  isFunding: boolean;
  faucetNotice: FaucetResult | null;
  refreshBalances: () => Promise<void>;
  topUpPracticeWallet: () => Promise<FaucetResult | null>;
  resetPracticeBurner: () => Promise<FaucetResult>;
  exportPracticeKey: () => string | null;
  importPracticeKey: (raw: string) => Promise<void>;
  /** Signs an arbitrary message with the active Practice Mode burner (Live Mode Wallet Standard wired in #8). */
  signMessage: ((message: Uint8Array) => Promise<Uint8Array>) | null;
}

const RailBirdContext = createContext<RailBirdContextValue | null>(null);

export function RailBirdProvider({ children }: { children: ReactNode }) {
  const [network, setNetwork] = useState<NetworkId>("devnet");
  const [burnerKeypair, setBurnerKeypair] = useState<Keypair | null>(null);
  const [balances, setBalances] = useState<WalletBalances>({ sol: 0, usdc: 0 });
  const [isLoadingBalances, setIsLoadingBalances] = useState(true);
  const [isFunding, setIsFunding] = useState(false);
  const [faucetNotice, setFaucetNotice] = useState<FaucetResult | null>(null);
  const autoFundedPubkeyRef = useRef<string | null>(null);

  const networkConfig = useMemo(() => getNetworkConfig(network), [network]);
  const isPracticeMode = network === "devnet";

  const loadBalancesFor = useCallback(
    async (owner: PublicKey, targetNetwork: NetworkId): Promise<WalletBalances> => {
      setIsLoadingBalances(true);
      try {
        const cfg = getNetworkConfig(targetNetwork);
        const connection = createBrowserConnection(targetNetwork);
        const next = await fetchWalletBalances(connection, owner, cfg.usdcMint);
        setBalances(next);
        return next;
      } catch {
        setBalances({ sol: 0, usdc: 0 });
        return { sol: 0, usdc: 0 };
      } finally {
        setIsLoadingBalances(false);
      }
    },
    [],
  );

  const fundAndRefresh = useCallback(
    async (keypair: Keypair): Promise<FaucetResult> => {
      setIsFunding(true);
      setFaucetNotice(null);
      try {
        const result = await requestPracticeFaucet(keypair.publicKey);
        setFaucetNotice(result);
        await loadBalancesFor(keypair.publicKey, "devnet");
        return result;
      } finally {
        setIsFunding(false);
      }
    },
    [loadBalancesFor],
  );

  // Initialize Practice Mode burner wallet once on client mount and auto-fund if empty.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const { keypair, created } = loadOrCreateBurnerKeypair();
      if (cancelled) return;
      setBurnerKeypair(keypair);

      const current = await loadBalancesFor(keypair.publicKey, "devnet");
      if (cancelled) return;
      const pubkeyStr = keypair.publicKey.toBase58();
      const needsFunding = created || (current.sol < 0.005 && current.usdc < 1);
      if (needsFunding && autoFundedPubkeyRef.current !== pubkeyStr) {
        autoFundedPubkeyRef.current = pubkeyStr;
        await fundAndRefresh(keypair);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [fundAndRefresh, loadBalancesFor]);

  const publicKey = isPracticeMode ? (burnerKeypair?.publicKey ?? null) : null;

  const refreshBalances = useCallback(async () => {
    if (!publicKey) {
      setBalances({ sol: 0, usdc: 0 });
      return;
    }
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

  const signMessage = useMemo(() => {
    if (!isPracticeMode || !burnerKeypair) return null;
    const secret = burnerKeypair.secretKey.slice(0, 32);
    return async (message: Uint8Array): Promise<Uint8Array> => ed25519.sign(message, secret);
  }, [burnerKeypair, isPracticeMode]);

  const value = useMemo<RailBirdContextValue>(
    () => ({
      network,
      networkConfig,
      isPracticeMode,
      setNetwork,
      burnerKeypair,
      publicKey,
      balances,
      isLoadingBalances,
      isFunding,
      faucetNotice,
      refreshBalances,
      topUpPracticeWallet,
      resetPracticeBurner,
      exportPracticeKey,
      importPracticeKey,
      signMessage,
    }),
    [
      network,
      networkConfig,
      isPracticeMode,
      burnerKeypair,
      publicKey,
      balances,
      isLoadingBalances,
      isFunding,
      faucetNotice,
      refreshBalances,
      topUpPracticeWallet,
      resetPracticeBurner,
      exportPracticeKey,
      importPracticeKey,
      signMessage,
    ],
  );

  return <RailBirdContext.Provider value={value}>{children}</RailBirdContext.Provider>;
}

export function useRailBird(): RailBirdContextValue {
  const ctx = useContext(RailBirdContext);
  if (!ctx) {
    throw new Error("useRailBird must be used within a RailBirdProvider");
  }
  return ctx;
}
