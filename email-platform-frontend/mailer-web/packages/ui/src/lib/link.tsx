"use client";

import * as React from "react";

type LinkLike = React.ComponentType<React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }>;

const Plain: LinkLike = (props) => <a {...props} />;

/**
 * Lets apps supply their router's link (e.g. next/link) so library links
 * navigate client-side. Defaults to a plain <a>.
 */
export const LinkContext = React.createContext<LinkLike>(Plain);

export function LinkProvider({ component, children }: { component: LinkLike; children: React.ReactNode }) {
  return <LinkContext.Provider value={component}>{children}</LinkContext.Provider>;
}

export function useLinkComponent() {
  return React.useContext(LinkContext);
}
