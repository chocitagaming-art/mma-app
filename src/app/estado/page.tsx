import { notFound } from "next/navigation";
import type { Metadata } from "next";

import { PanelEstado } from "@/app/estado/panel";
import { claveValidaDirecta } from "@/lib/estado/clave";
import { obtenerEstado } from "@/lib/estado/consulta";

// Un estado cacheado miente sobre el estado. Mismo criterio que /api/health.
export const dynamic = "force-dynamic";

// `noindex` y NO tocar robots.txt: el robots es público, así que un
// `Disallow: /estado` sería un cartel anunciando la ruta. Se esconde no
// enlazándola desde ningún sitio, dejándola fuera del sitemap, y devolviendo la
// página de "no encontrado" a quien llegue sin clave — indistinguible de
// cualquier URL inventada.
export const metadata: Metadata = {
  title: "Estado",
  robots: { index: false, follow: false, nocache: true },
};

// [n-7] El dibujo vive en `panel.tsx` (opción 2, «Primero lo que falla»), para
// poder probarlo con datos sin pasar por la base. Aquí queda la puerta.
export default async function EstadoPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { k } = await searchParams;
  const clave = Array.isArray(k) ? k[0] : k;

  // notFound() y no un 401: un 401 confirmaría que la ruta existe.
  if (!claveValidaDirecta(clave)) {
    notFound();
  }

  return <PanelEstado estado={await obtenerEstado()} clave={clave} />;
}
