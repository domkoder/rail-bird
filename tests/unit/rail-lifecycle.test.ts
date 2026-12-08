import { describe, expect, it } from "vitest";
import {
  LIVE_MODE_MAX_STAKE_USDC,
  MIN_OPENING_STAKE_USDC,
  buildRailShareLinks,
  deriveRailActions,
  validateOpeningStakeAmount,
  type RailLifecycleStateInput,
} from "@/lib/rail-lifecycle";

const AUTHORITY = "Auth111111111111111111111111111111111111111";
const RESOLVER = "Resv111111111111111111111111111111111111111";
const SPECTATOR = "Spec111111111111111111111111111111111111111";

function baseInput(overrides: Partial<RailLifecycleStateInput> = {}): RailLifecycleStateInput {
  return {
    authority: AUTHORITY,
    resolver: RESOLVER,
    commitEndTs: 1_000,
    marketEndTs: 5_000,
    voidGraceSecs: 3_600,
    yesTotalUsdc: 30,
    noTotalUsdc: 20,
    minTotalUsdc: 20,
    launched: false,
    settled: false,
    voided: false,
    refunding: false,
    winningSide: 0,
    payoutPoolUsdc: 0,
    allowlist: [],
    marketResolved: false,
    marketWinningSide: 0,
    userYesStakeUsdc: 0,
    userNoStakeUsdc: 0,
    userYesSharesUsdc: 0,
    userNoSharesUsdc: 0,
    walletPubkey: SPECTATOR,
    now: 500,
    ...overrides,
  };
}

describe("deriveRailActions", () => {
  it("enables Opening Stakes during Phase 1 and blocks unauthorized wallets when allowlisted", () => {
    const open = deriveRailActions(baseInput({ now: 500 }));
    expect(open.phase).toBe("opening-stakes");
    expect(open.canCommitOpeningStake).toBe(true);
    expect(open.canLaunch).toBe(false);
    expect(open.canRefundOpeningStake).toBe(false);

    const restricted = deriveRailActions(
      baseInput({
        now: 500,
        allowlist: [AUTHORITY, RESOLVER],
        walletPubkey: SPECTATOR,
      }),
    );
    expect(restricted.canCommitOpeningStake).toBe(false);
    expect(restricted.isAllowlisted).toBe(false);
    expect(restricted.commitDisabledReason).toContain("allowlist");
  });

  it("enables Launch Live Trading for creator or Resolver when commit closes with valid two-sided pot", () => {
    const asCreator = deriveRailActions(
      baseInput({
        now: 1_200,
        walletPubkey: AUTHORITY,
      }),
    );
    expect(asCreator.phase).toBe("ready-to-launch");
    expect(asCreator.canLaunch).toBe(true);
    expect(asCreator.canRefundOpeningStake).toBe(false);

    const asResolver = deriveRailActions(
      baseInput({
        now: 1_200,
        walletPubkey: RESOLVER,
      }),
    );
    expect(asResolver.canLaunch).toBe(true);

    const asSpectator = deriveRailActions(
      baseInput({
        now: 1_200,
        walletPubkey: SPECTATOR,
      }),
    );
    expect(asSpectator.phase).toBe("ready-to-launch");
    expect(asSpectator.canLaunch).toBe(false);
    expect(asSpectator.launchDisabledReason).toContain("Resolver");

    // On-chain launchBetVault rejects with InvalidDuration (6012) if < 300s remain
    const tooLateToLaunch = deriveRailActions(
      baseInput({
        now: 4_750,
        marketEndTs: 5_000,
        walletPubkey: RESOLVER,
      }),
    );
    expect(tooLateToLaunch.canLaunch).toBe(false);
    expect(tooLateToLaunch.launchDisabledReason).toContain("5 minutes");
  });

  it("enables permissionless Refund Opening Stake when commit closes below minimum pot or one-sided", () => {
    const belowMin = deriveRailActions(
      baseInput({
        now: 1_200,
        yesTotalUsdc: 5,
        noTotalUsdc: 5,
        minTotalUsdc: 20,
        userYesStakeUsdc: 5,
        walletPubkey: SPECTATOR,
      }),
    );
    expect(belowMin.phase).toBe("refunding");
    expect(belowMin.minPotMet).toBe(false);
    expect(belowMin.canLaunch).toBe(false);
    expect(belowMin.canRefundOpeningStake).toBe(true);

    const oneSided = deriveRailActions(
      baseInput({
        now: 1_200,
        yesTotalUsdc: 25,
        noTotalUsdc: 0,
        minTotalUsdc: 20,
        userYesStakeUsdc: 25,
        walletPubkey: AUTHORITY,
      }),
    );
    expect(oneSided.hasValidTwoSidedOdds).toBe(false);
    expect(oneSided.canLaunch).toBe(false);
    expect(oneSided.canRefundOpeningStake).toBe(true);

    const expiredUnlaunched = deriveRailActions(
      baseInput({
        now: 5_100,
        yesTotalUsdc: 30,
        noTotalUsdc: 20,
        minTotalUsdc: 20,
        userYesStakeUsdc: 10,
        walletPubkey: SPECTATOR,
      }),
    );
    expect(expiredUnlaunched.phase).toBe("refunding");
    expect(expiredUnlaunched.canLaunch).toBe(false);
    expect(expiredUnlaunched.canRefundOpeningStake).toBe(true);
  });

  it("enables Phase 4 Resolve (Resolver-only), Settle (permissionless), and Void (post-grace)", () => {
    const awaitingResolveAsResolver = deriveRailActions(
      baseInput({
        launched: true,
        now: 5_100,
        walletPubkey: RESOLVER,
      }),
    );
    expect(awaitingResolveAsResolver.phase).toBe("awaiting-resolution");
    expect(awaitingResolveAsResolver.canResolve).toBe(true);
    expect(awaitingResolveAsResolver.canSettle).toBe(false);
    expect(awaitingResolveAsResolver.canVoid).toBe(false);
    expect(awaitingResolveAsResolver.voidOpensAtTs).toBe(8_600);

    const awaitingResolveAsSpectator = deriveRailActions(
      baseInput({
        launched: true,
        now: 5_100,
        walletPubkey: SPECTATOR,
      }),
    );
    expect(awaitingResolveAsSpectator.canResolve).toBe(false);
    expect(awaitingResolveAsSpectator.canVoid).toBe(false);

    const pastGrace = deriveRailActions(
      baseInput({
        launched: true,
        now: 8_600,
        walletPubkey: SPECTATOR,
      }),
    );
    expect(pastGrace.canVoid).toBe(true);

    const awaitingSettle = deriveRailActions(
      baseInput({
        launched: true,
        marketResolved: true,
        marketWinningSide: 1,
        now: 5_200,
        walletPubkey: SPECTATOR,
      }),
    );
    expect(awaitingSettle.phase).toBe("awaiting-settlement");
    expect(awaitingSettle.phaseLabel).toBe("Awaiting Settlement");
    expect(awaitingSettle.canSettle).toBe(true);
    expect(awaitingSettle.canResolve).toBe(false);
    expect(awaitingSettle.canVoid).toBe(false);
  });

  it("computes Claim Payout eligibility and estimates for Opening Stakes (settled & voided) and winning Outcome Shares", () => {
    const settledWinner = deriveRailActions(
      baseInput({
        launched: true,
        settled: true,
        marketResolved: true,
        winningSide: 1,
        marketWinningSide: 1,
        yesTotalUsdc: 40,
        noTotalUsdc: 60,
        payoutPoolUsdc: 108, // includes live trading fees accrued
        userYesStakeUsdc: 10,
        userYesSharesUsdc: 15,
        userNoSharesUsdc: 4,
        now: 6_000,
      }),
    );
    expect(settledWinner.phase).toBe("settled");
    expect(settledWinner.canClaimOpeningStake).toBe(true);
    expect(settledWinner.openingStakeClaimEstimateUsdc).toBeCloseTo(27, 6); // 108 * 10 / 40
    expect(settledWinner.canClaimOutcomeShares).toBe(true);
    expect(settledWinner.winningOutcomeSharesUsdc).toBe(15);

    const voidedRefund = deriveRailActions(
      baseInput({
        launched: true,
        voided: true,
        yesTotalUsdc: 40,
        noTotalUsdc: 60,
        payoutPoolUsdc: 100,
        userYesStakeUsdc: 10,
        userNoStakeUsdc: 5,
        now: 9_000,
      }),
    );
    expect(voidedRefund.phase).toBe("voided");
    expect(voidedRefund.canClaimOpeningStake).toBe(true);
    expect(voidedRefund.hasOpeningStakePayout).toBe(true);
    expect(voidedRefund.openingStakeClaimEstimateUsdc).toBeCloseTo(15, 6);
    expect(voidedRefund.canClaimOutcomeShares).toBe(false);

    const settledLoser = deriveRailActions(
      baseInput({
        launched: true,
        settled: true,
        marketResolved: true,
        winningSide: 1,
        marketWinningSide: 1,
        yesTotalUsdc: 40,
        noTotalUsdc: 60,
        payoutPoolUsdc: 108,
        userNoStakeUsdc: 10,
        now: 6_000,
      }),
    );
    expect(settledLoser.canClaimOpeningStake).toBe(true);
    expect(settledLoser.hasOpeningStakePayout).toBe(false);
    expect(settledLoser.openingStakeClaimEstimateUsdc).toBe(0);
  });
});

describe("validateOpeningStakeAmount", () => {
  it("enforces minimum stake, wallet balance, and Live Mode $10 stake cap", () => {
    expect(
      validateOpeningStakeAmount({
        rawAmount: "0.5",
        walletUsdcBalance: 100,
        isLiveMode: false,
      }).ok,
    ).toBe(false);

    expect(
      validateOpeningStakeAmount({
        rawAmount: "50",
        walletUsdcBalance: 25,
        isLiveMode: false,
      }).ok,
    ).toBe(false);

    const liveCapped = validateOpeningStakeAmount({
      rawAmount: String(LIVE_MODE_MAX_STAKE_USDC + 5),
      walletUsdcBalance: 100,
      isLiveMode: true,
    });
    expect(liveCapped.ok).toBe(false);
    if (!liveCapped.ok) {
      expect(liveCapped.error).toContain("$10");
    }

    const valid = validateOpeningStakeAmount({
      rawAmount: String(MIN_OPENING_STAKE_USDC + 4),
      walletUsdcBalance: 100,
      isLiveMode: true,
    });
    expect(valid).toEqual({ ok: true, amountUsdc: 5 });
  });
});

describe("buildRailShareLinks", () => {
  it("builds Rail URL, OBS Overlay URL, and Solscan account URL", () => {
    const links = buildRailShareLinks({
      origin: "https://railbird.app/",
      pda: "7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU",
      cluster: "devnet",
    });
    expect(links.railUrl).toBe(
      "https://railbird.app/rail/7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU",
    );
    expect(links.overlayUrl).toBe(
      "https://railbird.app/overlay/7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU",
    );
    expect(links.solscanUrl).toBe(
      "https://solscan.io/account/7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU?cluster=devnet",
    );
  });

  it("includes network=mainnet in OBS Overlay URL for Live Mode (mainnet-beta) Rails", () => {
    const links = buildRailShareLinks({
      origin: "https://railbird.app",
      pda: "7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU",
      cluster: "mainnet-beta",
    });
    expect(links.railUrl).toBe(
      "https://railbird.app/rail/7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU",
    );
    expect(links.overlayUrl).toBe(
      "https://railbird.app/overlay/7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU?network=mainnet",
    );
    expect(links.solscanUrl).toBe(
      "https://solscan.io/account/7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU",
    );
  });
});
