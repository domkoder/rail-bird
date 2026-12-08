# RailBird

Live, escrowed prediction markets for head-to-head cue sports where spectators can back players before break-off and trade shifting odds as frames unfold.

## Language

**Match**:
A real-world head-to-head cue-sports contest defined by a discipline, race length, and two competing players.
_Avoid_: Game, event, bout

**Rail**:
A single prediction market attached to a **Match**, spanning pre-match staking, live trading, and final settlement. Multiple **Rails** may exist for the same **Match**.
_Avoid_: Market, Bet Vault, pool, table

**Opening Stake**:
Collateral locked on one side of a **Rail** before break-off to establish initial odds and seed live trading liquidity; it remains locked in escrow until final settlement.
_Avoid_: Commit, pre-bet, trade

**Outcome Share**:
A tradeable claim acquired via a **Live Trade** that pays out if its chosen player wins a **Rail**'s **Match**, priced dynamically between zero and full payout while the **Match** is live.
_Avoid_: YES/NO token, ticket, chip

**Live Trade**:
Buying, selling, or flipping **Outcome Shares** on a **Rail** while the **Match** is underway.
_Avoid_: Bet, commit, wager

**Flip**:
A **Live Trade** that swaps **Outcome Shares** directly from one player to the other on a **Rail** without first cashing out to collateral.
_Avoid_: Switch, reverse bet, cross-swap

**Redeem Pair**:
Exchanging equal amounts of both players' **Outcome Shares** on a **Rail** for their combined full-payout collateral before final settlement.
_Avoid_: Merge, burn pair, cancel shares

**Score-Implied Fair Odds**:
The theoretical win probability implied by the live frame score of a race-format **Match**, used as a benchmark against a **Rail**'s live odds.
_Avoid_: Model odds, expected price, true odds

**Void & Refund**:
The permissionless cancellation of a **Rail** that unlocks pro-rata refunds of **Opening Stakes** when its **Resolver** fails to declare a winner within the void grace window.
_Avoid_: Force cancel, timeout slash, emergency withdraw

**Broadcast Overlay**:
A live, chromeless status display for a **Rail** showing the **Match** score, live odds, escrowed collateral, and a scannable link for stream viewers.
_Avoid_: Stream widget, OBS HUD, ticker

**Resolver**:
The single designated party authorized to declare the winning player of a **Rail** once its **Match** finishes.
_Avoid_: Oracle, admin, host

**Verified Resolver**:
A **Resolver** whose identity and role (such as an official watch-party operator, broadcaster, or hall referee) are recognized and badged by RailBird.
_Avoid_: Trusted admin, whitelisted wallet

**Verified Rail**:
A **Rail** whose **Resolver** is a **Verified Resolver**, featured by default on the main board.
_Avoid_: Official market, featured vault

**Community Rail**:
A permissionless **Rail** whose **Resolver** is not a **Verified Resolver**, displayed separately with an explicit trust warning.
_Avoid_: Custom rail, unverified market, user vault

**Practice Mode**:
The default play-money mode where spectators can place **Opening Stakes**, make **Live Trades**, and create **Rails** with zero real-money risk.
_Avoid_: Devnet mode, test mode, demo mode

**Live Mode**:
The opt-in real-money mode subject to a per-action stake cap and unaudited-risk disclosure.
_Avoid_: Mainnet mode, production mode, real mode
