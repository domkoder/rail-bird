"use client";

import NextLink from "next/link";
import type { AnchorHTMLAttributes, Ref } from "react";

interface AppLinkProps extends AnchorHTMLAttributes<HTMLAnchorElement> {
  href?: string;
  /** Injected by Astryx's `useLinkComponent`; stripped so it never leaks to DOM attributes. */
  to?: string;
  ref?: Ref<HTMLAnchorElement>;
}

function isExternalHref(href: string): boolean {
  return /^(https?:|mailto:|tel:)/i.test(href);
}

/**
 * Adapter passed to Astryx's `<LinkProvider>` so internal routes use Next.js
 * client-side SPA navigation while external links remain native anchors.
 */
export function AppLink({ href, to: _to, target, ref, ...rest }: AppLinkProps) {
  void _to;

  if (!href || target === "_blank" || isExternalHref(href)) {
    return <a ref={ref} href={href} target={target} {...rest} />;
  }

  return <NextLink ref={ref} href={href} target={target} {...rest} />;
}
