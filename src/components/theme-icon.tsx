// A Server Component (no "use client"): the root layout renders it and hands it
// to the theme button through the header (theme-toggle.tsx), so the SVG travels
// in the HTML and not in the JavaScript of every page (Lighthouse, 30-nov).

// Icono fijo mitad-sol-mitad-luna (dueño): un solo símbolo, idéntico en ambos
// temas. La mitad derecha rellena = luna; los rayos de la izquierda = sol. Usa
// currentColor para heredar el color del botón (y su hover/focus).
export function HalfSunMoon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className={className}
    >
      {/* Disco */}
      <circle cx="12" cy="12" r="6" />
      {/* Mitad derecha rellena = luna */}
      <path d="M12 6a6 6 0 0 1 0 12z" fill="currentColor" stroke="none" />
      {/* Rayos de sol (mitad izquierda) */}
      <path d="M6.6 6.6 5.1 5.1" />
      <path d="M4.4 12H2.4" />
      <path d="M6.6 17.4 5.1 18.9" />
    </svg>
  );
}

