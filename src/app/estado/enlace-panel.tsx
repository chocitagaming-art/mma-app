import Link from "next/link";

import { cn } from "@/lib/utils";

// LA PUERTA ENTRE LOS DOS DESPACHOS.
//
// El panel son dos rutas con dos preguntas distintas —`/estado` («¿el sitio
// está sano?») y `/directo` («¿se está grabando AHORA?»)— y el dueño pidió
// «tenerlo todo junto». Fusionarlas sería peor: el veredicto de la velada
// quedaría enterrado bajo el catálogo y las fotos, justo cuando hay que verlo
// en dos segundos con el móvil en una mano. Lo que sobraba era la fricción de
// recordar DOS urls, y eso lo arregla una puerta, no una mudanza.
//
// 🔑 LA CLAVE VIAJA EN EL ENLACE, y es deliberado: sin ella el destino
// responde 404 igual que una URL inventada (ver `proxy.ts`), así que un enlace
// pelado llevaría a una puerta cerrada. No filtra nada nuevo — la clave ya está
// en la URL desde la que se hace clic, y el salto es al mismo dominio.
//
// `prefetch={false}`: sin esto Next pediría el destino al pasar el ratón por
// encima, y en un panel que se refresca solo cada 15 s durante una velada eso
// son consultas a Neon que nadie ha pedido.

// [n-7] El diseño nuevo: un marco de tinta a lo ancho, con el rótulo pequeño
// encima, el nombre del otro despacho en condensada y la flecha.
export function EnlacePanel({
  a,
  clave,
  className,
}: {
  /** A qué despacho se va desde aquí. */
  a: "estado" | "directo";
  /** La clave con la que se entró, para no dejar al otro fuera. */
  clave: string;
  className?: string;
}) {
  const destino = a === "directo" ? "/directo" : "/estado";
  const texto = a === "directo" ? "Control del directo" : "Estado del sistema";
  const detalle = a === "directo" ? "¿se está grabando?" : "¿está sano el sitio?";

  return (
    <Link
      href={`${destino}?k=${encodeURIComponent(clave)}`}
      prefetch={false}
      className={cn("dp-enlace", className)}
    >
      <span className="min-w-0">
        <span className="lbl">Ir al otro despacho · {detalle}</span>
        <span className="cond">{texto}</span>
      </span>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M5 12h14M13 6l6 6-6 6" />
      </svg>
    </Link>
  );
}
