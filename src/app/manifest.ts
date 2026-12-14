import type { MetadataRoute } from "next";

// Manifest PWA (convención de Next: se sirve en /manifest.webmanifest y el <link>
// se inyecta solo). Sin service worker a propósito: Chrome/Edge modernos instalan
// con manifest válido + HTTPS + iconos 192/512; iOS usa apple-icon.png y el
// metadata.appleWebApp del layout. No leer headers()/cookies() aquí: la ruta
// queda estática y cacheada.
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "MMA STATUS",
    short_name: "MMA STATUS",
    description:
      "La UFC en español: carteleras, resultados en directo, predicciones de cada combate y fichas de luchadores.",
    start_url: "/",
    display: "standalone",
    lang: "es",
    // Remodelación s22: the plató black of the always-dark header.
    background_color: "#08080a",
    theme_color: "#08080a",
    icons: [
      { src: "/brand/v2/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/brand/v2/icon-512.png", sizes: "512x512", type: "image/png" },
      {
        src: "/brand/v2/icon-maskable-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "maskable",
      },
      {
        src: "/brand/v2/icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
