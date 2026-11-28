"use client";

import type { ReactNode } from "react";

// «Reintentar» of /offline. It is an <a>, never a <Link>: a client navigation
// simply fails with no network, while an <a> is a full document load, which is
// what the service worker tries against the network again. With JS (hydrated),
// it reloads the page the visitor wanted (the worker serves /offline under the
// original URL); without JS, or on /offline itself, it goes to the home page.
export function ReloadLink({ className, children }: { className: string; children: ReactNode }) {
  return (
    // eslint-disable-next-line @next/next/no-html-link-for-pages
    <a
      className={className}
      href="/"
      onClick={(e) => {
        if (window.location.pathname === "/offline") return;
        e.preventDefault();
        window.location.reload();
      }}
    >
      {children}
    </a>
  );
}
