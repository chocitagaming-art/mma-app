import Link from "next/link";

import { ArrowIcon } from "@/components/broadcast/arrow-icon";
import { BrandLogo } from "@/components/broadcast/brand-logo";
import { JaulaBand } from "@/components/broadcast/jaula-band";
import { FooterShowLazy, FooterShowSlot } from "@/components/footer-show-lazy";

// Footer 3 «Volvemos el sábado» (remodelación s22, chosen by the owner 27-nov;
// mock-up final/cabecera-pie/propuestas.html?pie=3). Always on air (dark): a
// headline over the cage that says when we come back (FooterShow, client: it
// depends on «now»), then the index of the whole site in three rows.
//
// The index keeps every route the old footer linked (they were added on 2-ago
// because half the site had no internal link: see src/app/sitemap.ts). Left out
// on purpose: /estado (hidden; linking it would announce it), /offline (served
// by the service worker), /compare, /predict and /videos (redirects: the
// channel directory is the «Canales» tab of Tendencias since batch 4, 29-nov).
//
// Credits (owner, 28-nov): fighter photos and data only. The arena and cage
// backgrounds are images generated with AI and are not credited (DECISIONS 28-nov).
const INDEX: { title: string; links: { href: string; label: string }[] }[] = [
  {
    title: "Plantilla",
    links: [
      { href: "/fighters", label: "Luchadores" },
      { href: "/salon-de-la-fama", label: "Salón de la Fama" },
      { href: "/clasificacion", label: "Clasificación" },
      { href: "/enfrentamiento", label: "Enfrentamiento" },
    ],
  },
  {
    title: "Veladas",
    links: [
      { href: "/eventos", label: "Eventos" },
      { href: "/en-vivo", label: "En directo" },
      { href: "/ufc-hoy", label: "¿Hay UFC hoy?" },
      { href: "/tendencias", label: "Tendencias" },
      { href: "/tendencias?tipo=videos", label: "Vídeos (en Tendencias)" },
    ],
  },
  {
    title: "La web",
    links: [
      // [p-5] Here and next to every forecast of the model; never in the top menu (owner, 9-dic).
      { href: "/como-predecimos", label: "Cómo predecimos" },
      { href: "/contacto", label: "Contacto" },
      { href: "/creditos", label: "Créditos" },
      { href: "/aviso-legal", label: "Aviso legal" },
      { href: "/privacidad", label: "Privacidad" },
    ],
  },
];

/**
 * `sinRed`: the page is /offline (the root layout reads it from x-pathname).
 * With no network the «Volvemos…» band goes: its words come from the last
 * /api/live/now answer the tab kept, so any date or «Estamos en directo» there
 * could be stale, and the band also asks for the cage photo (u-c7, owner 1-dic).
 * The index and the legal links stay.
 */
export function SiteFooter({ sinRed = false }: { sinRed?: boolean }) {
  const year = new Date().getFullYear();

  return (
    <footer className="p3 air">
      {/* The band is drawn here, on the server, and stays; its words come with
          the island when the footer gets near (footer-show-lazy.tsx). */}
      {sinRed ? null : (
        <FooterShowLazy>
          <JaulaBand frente className="p3__show">
            <FooterShowSlot />
          </JaulaBand>
        </FooterShowLazy>
      )}

      <div className="wrap p3__end">
        <div className="p3__brand">
          {/* The logo «Piloto y placa» (u-c7, owner 1-dic: on every page), the
              same inline SVG as the header: no request, so it also paints on
              /offline. A Server Component, so its outlines never travel in the
              root layout's JS (e2e/presupuesto-layout.spec.ts). */}
          <Link href="/" aria-label="MMA STATUS — portada" className="logo">
            <BrandLogo />
          </Link>
          <a href="#main-content" className="btn btn--line p3__up">
            Volver arriba
            <ArrowIcon />
          </a>
        </div>
        <nav className="p3__idx" aria-label="Todas las secciones">
          {INDEX.map((row) => (
            <div key={row.title}>
              <h2>{row.title}</h2>
              <ul>
                {row.links.map((link) => (
                  <li key={link.href}>
                    <Link href={link.href}>{link.label}</Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
      </div>

      <div className="wrap p3__legal">
        <p>© {year} MMA STATUS · Web independiente: no está afiliada a la UFC ni respaldada por ella.</p>
      </div>
      <p className="wrap p3__cred">
        Créditos de imágenes · Fotos de luchadores: ufc.com y ESPN. Salón de la Fama: ufc.com y Wikimedia Commons (CC).
        Datos: ufc.com, ESPN y ufcstats.com.
      </p>
    </footer>
  );
}
