import type { NextConfig } from "next";
import { fileURLToPath } from "node:url";

import { mergedFighterRedirects } from "./src/lib/merged-fighters";
import { buildSecurityHeaders } from "./src/lib/security-headers";

const nextConfig: NextConfig = {
  // r-1 (30-nov-2026): until 16.2 a new page kept the scroll of the previous one
  // unless `experimental.appNewScrollHandler` was on. Since 16.4 that handler is
  // the only one and the flag is gone [seg-3]. e2e/scroll-al-navegar.spec.ts
  // still guards it.
  serverExternalPackages: ["@anthropic-ai/sdk"],
  // [crece-2] The share cards read these from disk when they are drawn: without
  // this, a deploy could leave them out and only production would notice.
  outputFileTracingIncludes: {
    "/**/opengraph-image*": ["./src/lib/share-card/assets/*", "./public/fighters/*"],
  },
  images: {
    // Servimos las imágenes SIN pasar por el optimizador de Vercel (/_next/image).
    // Con ~1.000+ fotos externas (ufc.com/espn) el plan Hobby agota su cuota de
    // Image Optimization y /_next/image devuelve 402 → las fotos aún no cacheadas
    // caen a iniciales. `unoptimized` sirve el src directo (ufc.com responde 200;
    // la CSP ya permite img-src https:). `remotePatterns` se conserva por si algún
    // día se reactiva la optimización (p.ej. tras subir de plan).
    unoptimized: true,
    remotePatterns: [
      {
        protocol: "https",
        hostname: "a.espncdn.com",
      },
      {
        protocol: "https",
        hostname: "ufc.com",
      },
      {
        protocol: "https",
        hostname: "www.ufc.com",
      },
      // Miniaturas de YouTube (Data API + RSS) para la columna/página de vídeos.
      {
        protocol: "https",
        hostname: "i.ytimg.com",
      },
      {
        protocol: "https",
        hostname: "*.ytimg.com",
      },
      // Avatares de canal de YouTube (channels.list) para el directorio de vídeos.
      {
        protocol: "https",
        hostname: "yt3.ggpht.com",
      },
    ],
  },
  turbopack: {
    // Portable project root: resolves to this repo's directory both locally and
    // on Vercel (Linux). Avoids hardcoding a machine-specific absolute path.
    root: fileURLToPath(new URL(".", import.meta.url)),
  },
  // T3-B: /news se fusionó en /tendencias. Redirección aquí (edge, 308 REAL
  // para SEO) y no con permanentRedirect en una page: en esta versión de Next
  // el redirect de página en un GET de documento llega como 200 + redirección
  // en cliente. Los query params antiguos (?category, ?page) se PASAN solos al
  // destino y la página de Tendencias los acepta como alias legados.
  async redirects() {
    return [
      {
        source: "/news",
        destination: "/tendencias?tipo=noticias",
        permanent: true,
      },
      // El Maestro y Gimnasios se quitaron el 11-oct-2026 (decisión del dueño
      // del 9-oct). `:path*` cubre la ruta sola y cualquier subruta. Solo las
      // PÁGINAS: /api/maestro y /api/gyms dan 404, porque un 308 de un POST a
      // la portada repetiría el POST contra ella. Ojo: el navegador guarda el
      // 308 para siempre; si alguna vuelve, quien ya pasó seguirá saltando aquí.
      { source: "/maestro/:path*", destination: "/", permanent: true },
      { source: "/gimnasios/:path*", destination: "/", permanent: true },
      // s22, tanda 4 (29-nov-2026): the channel directory that lived in /videos
      // is the «Canales» tab of Tendencias (DESIGN.md rule 1: «Vídeos» left the
      // header). A real 308, like /news; an old link's query travels with it
      // (Next appends it to the destination's ?tipo=canales).
      { source: "/videos", destination: "/tendencias?tipo=canales", permanent: true },
      // u-i6b/u-i6c (2-dic-2026): the profiles merged in the base (a duplicate of
      // one person) are a 308 to the one that stays, not a 404. The list and why
      // live in src/lib/merged-fighters.ts.
      ...mergedFighterRedirects(),
    ];
  },
  // Cabeceras de seguridad ESTÁTICAS (HSTS, nosniff, …) a toda respuesta. La CSP NO
  // va aquí: la emite src/proxy.ts porque lleva un nonce único por petición (definirla
  // también aquí mandaría dos cabeceras Content-Security-Policy en conflicto).
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: buildSecurityHeaders(),
      },
      // El service worker NUNCA se sirve de caché: es la mitad del interruptor
      // de emergencia. Si algún día hay que desinstalarlo (un worker defectuoso
      // deja la web rota para quien ya la visitó, y arreglar el servidor no
      // basta), el navegador tiene que ver el fichero nuevo en la visita
      // siguiente. Recomendación explícita de la guía de PWA de Next.
      {
        source: "/sw.js",
        headers: [
          {
            key: "Content-Type",
            value: "application/javascript; charset=utf-8",
          },
          {
            key: "Cache-Control",
            value: "no-cache, no-store, must-revalidate",
          },
        ],
      },
      // The home hero's arena photo (globals.css, .home-hero) is that page's
      // LCP element: with /public's default max-age=0 every visit revalidated
      // it before painting. A year, immutable: the files carry a version in
      // their name (arena.v1.avif) and are NEVER overwritten, only bumped.
      {
        source: "/hero/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=31536000, immutable",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
