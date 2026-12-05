# Coding Standards

Judgement-call standards enforced during `/code-review` (mechanical checks live in `yarn typecheck`, `yarn lint`, `yarn test`, and `yarn astryx doctor --built components`).

## Supabase Enrichment & Schema Evolution (ADR-0002)

- **Backward-compatible column rollouts:** When adding a column in `supabase/migrations/`, reads (`lib/supabase-server.ts`) and writes (`lib/rail-metadata-write.ts`) must handle missing-column errors (`42703` / `PGRST204`) by falling back to the prior column set so the live app stays functional before `npx supabase db push` runs.
- **Per-table failure isolation:** An error on one enrichment table (such as `rail_metadata`) must not wipe out independent tables (`verified_resolvers`, `odds_snapshots`).
- **Public read key discipline:** Public GET routes read strictly with `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` / `ANON_KEY` (never secret/service-role keys).

## Domain Language (`GLOSSARY.md`)

- Use canonical terms from `GLOSSARY.md` in all user-facing UI labels, badges, and errors (e.g., **Practice Mode** / **Live Mode** — never *"Mainnet"*, *"Real"*, *"test mode"*, or *"market"*).

## UI & Spec Precedence

- Follow the Astryx rules in `AGENTS.md` by default. Where an explicit user-approved spec overrides a generic layout rule (such as clickable cards instead of `<Table>` or mobile-responsive container widths), honor the spec rather than flagging it as a violation.
