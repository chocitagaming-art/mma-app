import type { Metadata } from "next";

import { BroadcastLink } from "@/components/broadcast/broadcast-link";
import { CurrentAddress, CurrentUrl } from "@/components/broadcast/current-address";
import { StatusScreen } from "@/components/broadcast/status-screen";
import { NotFoundLinks } from "@/components/not-found-links";
import { NotFoundSearch } from "@/components/not-found-search";

// Next already injects noindex on a 404; it is declared here as well so that it
// does not depend on that (seo.spec checks every robots tag by its value).
export const metadata: Metadata = {
  title: "Página no encontrada",
  robots: { index: false, follow: true },
};

// This page renders for every unknown URL. Its links carry the site's figures
// and the next velada (final/errores.html, glob-13), but it never depends on the
// database: see not-found-links.tsx.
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
      <NotFoundSearch />
      <div className="est__act">
        <BroadcastLink href="/" variant="line">
          Volver a la portada
        </BroadcastLink>
      </div>
      <NotFoundLinks />
    </StatusScreen>
  );
}
