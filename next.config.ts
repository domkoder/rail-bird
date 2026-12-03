import type { NextConfig } from "next";

const emptyBrowserModule = { browser: "./lib/empty-module.ts" };

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    resolveAlias: {
      fs: emptyBrowserModule,
      path: emptyBrowserModule,
      os: emptyBrowserModule,
      crypto: emptyBrowserModule,
      net: emptyBrowserModule,
      tls: emptyBrowserModule,
    },
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
