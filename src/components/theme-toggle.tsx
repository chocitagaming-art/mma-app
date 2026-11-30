"use client";

import type { ReactNode } from "react";
import { useTheme } from "next-themes";

// No look of its own (remodelación s22): the header gives it the system's
// .icon-btn, and Tailwind utilities would win over the system's component layer.
// The old shadcn-styled variant (and its `bare` switch) is gone with its cn()
// and its class list, which travelled in the root layout's JavaScript for
// nothing: only the header used it, always bare (Lighthouse, 30-nov).
// `icon`: <HalfSunMoon /> (theme-icon.tsx), rendered by the server and passed down
// by the header, so its SVG is not in the root layout's JavaScript.
export function ThemeToggle({ className, icon }: { className?: string; icon: ReactNode }) {
  const { resolvedTheme, setTheme } = useTheme();
  const isDark = resolvedTheme === "dark";

  return (
    <button
      type="button"
      aria-label="Cambiar tema"
      onClick={() => setTheme(isDark ? "light" : "dark")}
      className={className}
    >
      {/* Símbolo fijo (no depende del tema) → sin flash de hidratación. */}
      {icon}
    </button>
  );
}
