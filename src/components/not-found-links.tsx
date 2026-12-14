import Link from "next/link";
import { Suspense } from "react";

import { ArrowIcon } from "@/components/broadcast/arrow-icon";
import { notFoundShortcuts, PLAIN_SHORTCUTS, type Shortcut } from "@/lib/not-found-shortcuts";
import { getNextEventHero } from "@/lib/queries/events";
import { getHomeStats } from "@/lib/queries/fighters";

// The 404 never waits for the database nor fails with it (glob-13): it goes out
// with the plain sentences, and the figures (the home's two reads, cached 30
// minutes) replace them when they arrive. Too slow or failed: the plain ones stay.
const TOO_SLOW_MS = 3_000;

function orNull<T>(read: () => Promise<T>): Promise<T | null> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), TOO_SLOW_MS);
    // Promise.resolve().then: a read that throws before its first await is caught too.
    Promise.resolve()
      .then(read)
      .catch(() => null)
      .then((value) => {
        clearTimeout(timer);
        resolve(value);
      });
  });
}

function Links({ shortcuts }: { shortcuts: readonly Shortcut[] }) {
  return (
    <ul className="salidas" aria-label="Por dónde seguir">
      {shortcuts.map((s) => (
        <li key={s.title}>
          <Link href={s.href}>
            <span>
              <b>{s.title}</b>
              <small>{s.sub}</small>
            </span>
            <ArrowIcon />
          </Link>
        </li>
      ))}
    </ul>
  );
}

export async function LinksWithFigures() {
  const [stats, next] = await Promise.all([orNull(getHomeStats), orNull(getNextEventHero)]);
  return <Links shortcuts={notFoundShortcuts(stats, next)} />;
}

export function NotFoundLinks() {
  return (
    <Suspense fallback={<Links shortcuts={PLAIN_SHORTCUTS} />}>
      <LinksWithFigures />
    </Suspense>
  );
}
