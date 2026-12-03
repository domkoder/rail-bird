# Verified Resolver Tier on Untouched Bet Vault v2

RailBird integrates Predict's deployed Bet Vault v2 contract on Solana without writing or deploying custom on-chain settlement, multisig, or dispute-arbitration contracts. Product-layer trust is enforced by separating **Verified Rails** (settled by curated, named **Verified Resolvers**) from permissionless **Community Rails** (displayed in a separate section with an explicit trust warning).

## Considered Options

- **Custom multisig / dispute-resolution smart contract:** Rejected because auditing and hardening a custom Solana escrow/dispute program within a 5-day hackathon sprint introduces severe security risk and slows delivery of the core trading loop.
- **Admin-only Rail creation:** Rejected because permissionless creation is core to RailBird's grassroots cue-sports and local money-match use cases.

## Consequences

- On-chain, every **Rail** has a single **Resolver** authority with permissionless timeout void/refund protection if the **Resolver** disappears, but no on-chain slashing for dishonest settlement.
- All UI surfaces must clearly distinguish **Verified Rails** from **Community Rails** and surface human-readable **Verified Resolver** identities rather than raw pubkeys.
