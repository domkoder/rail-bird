#!/usr/bin/env node
/**
 * Live dev-server smoke check for Supabase enrichment.
 * Fails non-zero if /api/rails/enrichment returns degraded=true (e.g. unapplied migration / 42703).
 */
const baseUrl = (process.env.RAILBIRD_URL || "http://127.0.0.1:3000").replace(/\/$/, "");
const network = process.env.RAILBIRD_NETWORK || "devnet";

async function main() {
  const url = `${baseUrl}/api/rails/enrichment?network=${encodeURIComponent(network)}`;
  const res = await fetch(url);
  if (!res.ok) {
    console.error(`FAIL: ${url} returned HTTP ${res.status}`);
    process.exit(1);
  }
  const data = await res.json();
  if (data.degraded) {
    console.error("FAIL: enrichment payload is degraded=true (check Supabase env vars and applied migrations)");
    process.exit(1);
  }
  const resolvers = Object.keys(data.verifiedResolvers || {}).length;
  const metadata = Object.keys(data.railMetadata || {}).length;
  console.log(`PASS: ${url} (${resolvers} verified resolvers, ${metadata} rail metadata rows)`);
}

main().catch((err) => {
  console.error(`FAIL: could not reach ${baseUrl} (${err.message})`);
  process.exit(1);
});
