import type { Metadata } from "next";
import Link from "next/link";

import { ArrowIcon } from "@/components/broadcast/arrow-icon";
import { BroadcastLink } from "@/components/broadcast/broadcast-link";
import { CurrentAddress, CurrentUrl } from "@/components/broadcast/current-address";
import { StatusScreen } from "@/components/broadcast/status-screen";

// Next already injects noindex on a 404; it is declared here as well so that it
// does not depend on that (seo.spec checks every robots tag by its value).
export const metadata: Metadata = {
  title: "Página no encontrada",
  robots: { index: false, follow: true },
};

// The ways out of final/errores.html, without the figures: this page renders
// for every unknown URL and must not touch the database (the counts and the
// next event would make a 404 fail when the DB does).
const SHORTCUTS = [
  { href: "/fighters", title: "Luchadores", sub: "Todas las fichas con su récord" },
  { href: "/eventos", title: "Eventos", sub: "Todas las veladas con su cartelera" },
  { href: "/ufc-hoy", title: "¿Hay UFC hoy?", sub: "La próxima velada y su horario" },
  { href: "/clasificacion", title: "Clasificación", sub: "Rankings por división y libra por libra" },
];

export default function NotFound() {
  return (
    <StatusScreen
      kind="404"
      title="Esta página salió de la jaula"
      lead={
        <>
          <CurrentAddress /> no lleva a ninguna página: puede que el enlace esté mal copiado o que la página
          ya no exista. Busca lo que querías o sigue por aquí.
        </>
      }
      bug="Fuera de plano"
      big={
        <>
          <span className="num num-xl">404</span>
          <small>No encontrado</small>
        </>
      }
      caption={<CurrentUrl />}
      label="Error 404: página no encontrada"
    >
      {/* No JS needed: a plain GET to the roster's own search (?q=). */}
      <form className="search" role="search" action="/fighters" method="get">
        <label className="sr" htmlFor="est-q">
          Buscar un luchador
        </label>
        <div className="search__box">
          <svg className="ico" aria-hidden="true" viewBox="0 0 24 24">
            <circle cx="11" cy="11" r="7.5" />
            <path d="m20.5 20.5-4.2-4.2" />
          </svg>
          <input id="est-q" name="q" type="search" autoComplete="off" placeholder="Busca un luchador…" />
        </div>
      </form>
      <div className="est__act">
        <BroadcastLink href="/" variant="line">
          Volver a la portada
        </BroadcastLink>
      </div>
      <ul className="salidas" aria-label="Por dónde seguir">
        {SHORTCUTS.map((s) => (
          <li key={s.href}>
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
    </StatusScreen>
  );
}
