import { cn } from "@/lib/utils";

// Guante hexagonal de la marca como separador "VS" del cara a cara: sustituye
// a los antiguos octágonos con el texto "VS" (dueño, 11-jul). El asset
// (glove-hex.webp, con alfa) se genera desde brand/mark-hex.png.
//
// A plain <img>, NOT next/image (1-dic-2026): two skeletons draw it
// (fights/[id] and enfrentamiento loading.tsx), and Next 16.2 writes the
// scripts of a loading.tsx WITHOUT the CSP nonce, so next/image's client chunk
// was blocked on /fights/<id> once the footer stopped loading it (u-c7).
// Images are `unoptimized` (next.config.ts): next/image added only client JS
// around this same tag. vs-glove.test.ts guards both things.
export function VsGlove({
  className,
  size = 48,
}: {
  className?: string;
  size?: number;
}) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- see above: no client JS in the skeletons
    <img
      src="/brand/glove-hex.webp"
      alt="VS"
      width={size}
      height={size}
      loading="lazy"
      decoding="async"
      className={cn("drop-shadow-md", className)}
      style={{ color: "transparent" }}
    />
  );
}
