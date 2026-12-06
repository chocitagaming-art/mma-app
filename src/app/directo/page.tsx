import { notFound } from "next/navigation";
import type { Metadata } from "next";

import { PanelDirecto } from "@/app/directo/panel";
import { claveValidaDirecta } from "@/lib/estado/clave";
import { obtenerDirecto } from "@/lib/directo/consulta";

// EL CONTROL ROOM. Hermano de /estado y con su misma puerta, pero contesta a
// otra pregunta: /estado dice "¿el sitio está sano?" y esto dice "¿SE ESTÁ
// GRABANDO AHORA?". Sólo importa unas horas a la semana, y en esas horas es lo
// único que importa.
//
// [n-7] El dibujo vive en `panel.tsx` («Marcador + Pulso», diseño nuevo), para
// poder probarlo con datos de una velada sin pasar por la base. Aquí queda la
// puerta: la clave, el `noindex` y que nada se cachee.

export const dynamic = "force-dynamic";
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function DirectoPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { k } = await searchParams;
  const clave = Array.isArray(k) ? k[0] : k;

  // notFound() y no 401: un 401 confirmaría que la ruta existe. Mismo criterio
  // que /estado, y por el mismo motivo — ver lib/estado/clave.ts.
  if (!claveValidaDirecta(clave)) {
    notFound();
  }

  return <PanelDirecto d={await obtenerDirecto()} clave={clave} />;
}
