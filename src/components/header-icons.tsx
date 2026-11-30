import type { ReactNode } from "react";

import { ArrowIcon } from "@/components/broadcast/arrow-icon";
import { HalfSunMoon } from "@/components/theme-icon";

// The header's static SVGs, rendered by the root layout (a Server Component) and
// handed to the client header (site-header.tsx) as elements: they travel in the
// HTML once, not in the root layout's JavaScript, which every page downloads
// before it can hydrate (Lighthouse, 30-nov: «0 KB of new JS in the root
// layout», plan goal 5). The markup is exactly what the header drew itself.

export type HeaderIcons = {
  arrow: ReactNode;
  theme: ReactNode;
  menu: ReactNode;
  close: ReactNode;
  chevron: ReactNode;
};

function Ico({ d }: { d: string }) {
  return (
    <svg className="ico" aria-hidden="true" viewBox="0 0 24 24">
      <path d={d} />
    </svg>
  );
}

export function headerIcons(): HeaderIcons {
  return {
    arrow: <ArrowIcon />,
    theme: <HalfSunMoon />,
    menu: <Ico d="M4 7h16M4 12h16M4 17h16" />,
    close: <Ico d="M6 6l12 12M18 6L6 18" />,
    chevron: <Ico d="M6 9l6 6 6-6" />,
  };
}
