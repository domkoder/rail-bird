import { describe, expect, it } from "vitest";
import {
  DOCS_ALL_ANCHORS,
  DOCS_CONTEXTUAL_LINKS,
  DOCS_SECTIONS,
  DOCS_SUB_ANCHORS,
  buildDocsHref,
  isDocsAnchorId,
} from "@/lib/docs-anchors";

describe("docs anchor registry", () => {
  it("defines all 8 canonical /docs sections and both sub-anchors with unique IDs", () => {
    expect(DOCS_SECTIONS.map((section) => section.id)).toEqual([
      "quick-start",
      "modes-and-wallets",
      "board-and-watch-parties",
      "rail-lifecycle",
      "trust-and-edge-cases",
      "hosts-and-streamers",
      "analytics",
      "glossary-and-faq",
    ]);

    expect(DOCS_SUB_ANCHORS.map((sub) => sub.id)).toEqual([
      "fair-odds",
      "live-trading",
    ]);

    const sectionIds = new Set<string>(DOCS_SECTIONS.map((s) => s.id));
    for (const sub of DOCS_SUB_ANCHORS) {
      expect(sectionIds.has(sub.parentSectionId)).toBe(true);
    }

    expect(new Set(DOCS_ALL_ANCHORS).size).toBe(DOCS_ALL_ANCHORS.length);
    expect(DOCS_ALL_ANCHORS).toHaveLength(10);
  });

  it("builds canonical /docs#<anchor> hrefs", () => {
    expect(buildDocsHref("quick-start")).toBe("/docs#quick-start");
    expect(buildDocsHref("fair-odds")).toBe("/docs#fair-odds");
    expect(buildDocsHref("live-trading")).toBe("/docs#live-trading");
  });

  it("ensures every exported contextual UI deep-link resolves to a defined anchor", () => {
    const definedAnchors = new Set<string>(DOCS_ALL_ANCHORS);

    expect(DOCS_CONTEXTUAL_LINKS.liveModeBanner.anchor).toBe("modes-and-wallets");
    expect(DOCS_CONTEXTUAL_LINKS.communityRailWarning.anchor).toBe("trust-and-edge-cases");
    expect(DOCS_CONTEXTUAL_LINKS.openingStakeLockup.anchor).toBe("rail-lifecycle");
    expect(DOCS_CONTEXTUAL_LINKS.liveTradePanel.anchor).toBe("live-trading");
    expect(DOCS_CONTEXTUAL_LINKS.fairOddsCard.anchor).toBe("fair-odds");
    expect(DOCS_CONTEXTUAL_LINKS.createRailForm.anchor).toBe("hosts-and-streamers");

    for (const entry of Object.values(DOCS_CONTEXTUAL_LINKS)) {
      expect(definedAnchors.has(entry.anchor)).toBe(true);
      expect(isDocsAnchorId(entry.anchor)).toBe(true);
      expect(entry.href).toBe(`/docs#${entry.anchor}`);
      expect(entry.label.trim().length).toBeGreaterThan(0);
    }
  });
});
