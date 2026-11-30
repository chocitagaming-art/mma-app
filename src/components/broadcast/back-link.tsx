"use client";

import { useSyncExternalStore, type MouseEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { ArrowIcon } from "@/components/broadcast/arrow-icon";
import { canGoBackNow, subscribeNavHistory } from "@/lib/nav-history";

// The «back» link of the detail pages (ficha, evento, pelea, cabecera de
// detalle). r-2, owner's review of 30-nov-2026: installed as an app (PWA) there
// is no browser back button, and every «back» went to a FIXED parent (Salón →
// ficha → «Luchadores» landed on the fighters list).
//
// It keeps the fixed parent in its href — direct entry, open in a new tab, no
// JS, and navegacion.spec.ts asserts it — and turns into a real history «back»
// only when this tab has an in-site page behind (src/lib/nav-history.ts). Then
// it reads «Volver», since it no longer goes to the named parent.
//
// The server (and the hydration render) always shows the parent: the
// useSyncExternalStore server snapshot is false, so there is no mismatch.
export function BackLink({ href, label }: { href: string; label: string }) {
  const router = useRouter();
  const goesBack = useSyncExternalStore(subscribeNavHistory, canGoBackNow, () => false);

  const onClick = (event: MouseEvent<HTMLAnchorElement>) => {
    // Let the browser handle new-tab / new-window clicks on the href.
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return;
    }
    if (!canGoBackNow()) return;
    event.preventDefault();
    router.back();
  };

  return (
    <Link
      className="back"
      href={href}
      onClick={onClick}
      aria-label={goesBack ? "Volver a la página anterior" : `Volver a ${label}`}
    >
      <ArrowIcon />
      {goesBack ? "Volver" : label}
    </Link>
  );
}
