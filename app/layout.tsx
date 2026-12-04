import "./layers.css";
import "./globals.css";

import type { Metadata } from "next";
import { Theme } from "@astryxdesign/core/theme";
import { themes, defaultThemeSlug, themeModes } from "../astryx-themes";
import { RailBirdProvider } from "@/components/RailBirdProvider";

export const metadata: Metadata = {
  title: "RailBird — Live Cue-Sports Prediction Markets",
  description:
    "Live, escrowed prediction markets for head-to-head cue sports on Solana where spectators back players before break-off and trade shifting odds as frames unfold.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" data-theme="light">
      <body>
        <Theme theme={themes[defaultThemeSlug]} mode={themeModes[defaultThemeSlug] ?? "light"}>
          <RailBirdProvider>{children}</RailBirdProvider>
        </Theme>
      </body>
    </html>
  );
}
