import "../layers.css";
import "../globals.css";

import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Theme } from "@astryxdesign/core/theme";
import { themes, defaultThemeSlug } from "../../astryx-themes";

export const metadata: Metadata = {
  title: "RailBird — OBS Stream Overlay",
  description:
    "Broadcast-ready transparent OBS overlay showing live RailBird on-chain odds, frame score, escrowed pot, and scannable QR code.",
};

export default function OverlayRootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" data-theme="dark" className="bg-transparent">
      <body className="bg-transparent">
        <Theme theme={themes[defaultThemeSlug]} mode="dark">
          {children}
        </Theme>
      </body>
    </html>
  );
}
