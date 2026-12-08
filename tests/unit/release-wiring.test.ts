import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();

describe("Release wiring & flagship seed (#11)", () => {
  it("wires demo, x, and repo URLs in landing/index.html with no stale Coming soon badge", () => {
    const html = readFileSync(path.join(ROOT, "landing/index.html"), "utf8");

    const linksMatch = html.match(/var LINKS=(\{[^;]+\});/);
    expect(linksMatch).not.toBeNull();
    const linksLiteral = linksMatch![1];

    expect(linksLiteral).toContain('demo:"https://rail-bird-mocha.vercel.app/"');
    expect(linksLiteral).toContain('x:"https://x.com/railbird_b"');
    expect(linksLiteral).toContain('repo:"https://github.com/domkoder/rail-bird"');
    expect(html).toContain(
      '<meta property="og:url" content="https://rail-bird-landing.vercel.app/">',
    );
    expect(html).toContain(
      '<meta property="og:image" content="https://rail-bird-landing.vercel.app/og.png">',
    );
    expect(html).toContain('href="chalkboard/"');
    expect(html).not.toContain("railbird-chalkboard-gamma.vercel.app");
    expect(html).not.toContain('<p class="soon">Coming soon</p>');
  });

  it("updates Chalkboard default handle and site domain", () => {
    const html = readFileSync(
      path.join(ROOT, "landing/chalkboard/index.html"),
      "utf8",
    );

    expect(html).toContain('id="xpHandle">@railbird_b</span>');
    expect(html).not.toContain(">@railbird<");
    expect(html).toContain("site: 'rail-bird-mocha.vercel.app'");
  });

  it("defines an idempotent flagship Verified Resolver seed for devnet and mainnet", () => {
    const sql = readFileSync(path.join(ROOT, "supabase/seed.sql"), "utf8");

    for (const pubkey of [
      "8Gd9MmYPjDTM95LbbfWn45tdFgzjng4wUkrkiWKWG2Ey",
      "4kDSX6pUkSMDXgKLMFVm1itSFfVDDcMQCSUb7cXsEFjP",
    ]) {
      expect(sql).toContain(`'${pubkey}'`);
    }
    expect(sql).toContain("'devnet'");
    expect(sql).toContain("'mainnet'");
    expect(sql).toContain("'RailBird'");
    expect(sql).toContain("'Verified'");
    expect(sql).toContain("'@railbird_b'");
    expect(sql.toLowerCase()).toContain("on conflict (pubkey, network) do update");
  });
});
