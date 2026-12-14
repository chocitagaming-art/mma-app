import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";

import { AnalyticsLazy } from "@/components/analytics-lazy";
import { BrandLogo } from "@/components/broadcast/brand-logo";
import { HashHistory } from "@/components/hash-history";
import { headerIcons } from "@/components/header-icons";
import { PlaybackTurnProvider } from "@/components/playback/playback-turn-provider";
import { ServiceWorkerRegistrar } from "@/components/pwa/service-worker-registrar";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { SITE_URL } from "@/lib/site-url";

import { fontClasses } from "./fonts";
import "./fonts.css";
import "./globals.css";

export const metadata: Metadata = {
  // Con metadataBase puesto aquí, cada página declara su canónica como ruta
  // relativa ("/eventos") y Next compone la absoluta. Así el dominio vive en un
  // único sitio (src/lib/site-url.ts) y no hay 12 sitios que actualizar.
  metadataBase: new URL(SITE_URL),
  title: {
    default: "MMA STATUS",
    template: "%s | MMA STATUS",
  },
  description:
    "La UFC en español: carteleras, resultados en directo, predicciones de cada combate y la ficha de cada luchador con su récord, su historial y sus estadísticas.",
  // PWA: nombre de la app instalada y modo standalone en iOS (Android/desktop
  // leen el manifest; iOS ignora sus iconos y usa apple-icon.png).
  applicationName: "MMA STATUS",
  appleWebApp: {
    capable: true,
    title: "MMA STATUS",
    statusBarStyle: "default",
  },
};

// En Next 16 themeColor va en viewport, no en metadata (aviso de deprecación).
export const viewport: Viewport = {
  // Remodelación s22: the header is always on air (dark), so the browser bar
  // above it is the plató black.
  themeColor: "#08080a",
  // d-9 «todo negro» (8-dic-2026): dark only, also for what the browser paints
  // before the stylesheet arrives.
  colorScheme: "dark",
};

// The routes whose page root carries .no-watermark: the home (owner, 17-oct), and
// the fighter page and /clasificacion, whose bands cover it on every pixel
// (0 pixels differ, 30-nov). Keep it in step with those pages.
const SIN_MARCA_DE_AGUA = /^\/(?:fighters\/\d+\/?|clasificacion\/?)?$/;

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // Reading the request headers opts the WHOLE tree into dynamic rendering,
  // which Next needs to stamp the proxy's per-request nonce (src/proxy.ts) on its
  // own scripts. Since d-9 (8-dic-2026, «todo negro») no theme script needs it.
  const requestHeaders = await headers();
  // The pages without the avatar watermark (.no-watermark on their root) still
  // fetched it, 210 KB at high priority: when the stylesheet arrives late, the
  // parser waits on a script at the top of <body>, and the
  // style pass at that moment has no <main> yet, so «body:has(.no-watermark)»
  // cannot match (Lighthouse, 30-nov: the home's LCP 7.4 s instead of 5.7 s in
  // 3 of 5 runs; the fighter page fetched it on every load). Only <body> itself
  // exists that early: this marks the INITIAL document of those pages, and
  // globals.css reads it only until the page's own root is the first thing in
  // <main>, so a client navigation never sees it.
  const pathname = requestHeaders.get("x-pathname") ?? "";
  const marcaInicial = SIN_MARCA_DE_AGUA.test(pathname) ? "off" : undefined;
  // /offline is the page the service worker serves with no network (it caches it
  // when it installs: the proxy sets x-pathname on that request too). There the
  // header and the footer must not show a card from the last answer the tab
  // kept (u-c7, 1-dic). Exact match: anywhere else this would hide the way into
  // the live broadcast (e2e/logo-rec.spec.ts and pwa-offline.spec.ts watch it).
  const sinRed = pathname === "/offline";

  return (
    <html
      lang="es"
      // d-9 «todo negro» (8-dic-2026): dark only. The inline color-scheme is what
      // next-themes used to set: native scrollbars and form controls stay dark
      // even when the system asks for light (a .dark rule in globals.css did not
      // survive the CSS build, measured).
      style={{ colorScheme: "dark" }}
      className={`dark ${fontClasses} h-full antialiased`}
    >
      <body className="min-h-full bg-background text-foreground" data-marca-inicial={marcaInicial}>
        {/* No renderiza nada: registra el service worker de /offline. */}
        <ServiceWorkerRegistrar />
        {/* Tampoco: «Atrás» después de un enlace a un punto de la página (#…). */}
        <HashHistory />
        {/*
          Analítica sin cookies. No lleva nonce a propósito y NO le hace falta: el
          componente no emite ningún <script> en el HTML, sino que lo inserta con
          document.createElement desde su bundle de cliente — que sí va firmado con
          el nonce. 'strict-dynamic' propaga esa confianza al script insertado.
          El script y su endpoint son del propio dominio (/_vercel/insights/*), así
          que connect-src 'self' basta y la CSP no se toca.
        */}
        {/* Mounted after hydration (analytics-lazy.tsx): its code is no longer
            one of the chunks every page downloads before it can hydrate. */}
        <AnalyticsLazy />
        {/* d-9 «todo negro» (owner, 8-dic-2026): the site is dark only. The
            .dark class is on <html> in the served HTML, so it never paints light,
            whatever prefers-color-scheme or an old «theme» in localStorage say. */}
        {/* Skip-link: invisible hasta recibir foco con teclado. */}
        <a
          href="#main-content"
          className="sr-only rounded-md bg-primary px-4 py-2 font-display text-sm font-semibold uppercase tracking-wide text-primary-foreground focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50"
        >
          Saltar al contenido
        </a>
        {/*
          The turn manager of the YouTube players (components/playback): it
          decides which one may be mounted, one at most and only in view.
          It goes HERE, once per document, and not in each page:
            · it wraps the header, whose mobile menu can then stop every
              player while open (useTurnBlocker needs the provider above);
            · the home, /en-vivo and the event page (the live broadcast) do
              not have to remember it: a TurnSlot without a provider fails on
              purpose instead of autoplaying outside the turn;
            · it survives client navigation: the leaving player unregisters
              and the arriving one registers with the same controller.
          A page without players pays nothing noticeable for it: five event
          listeners and an IntersectionObserver with nothing to observe.
        */}
        <PlaybackTurnProvider>
          <div className="relative flex min-h-screen flex-col">
            {/* The static SVGs are rendered here, on the server, and handed to
                the client header: they stay out of the root layout's JS. */}
            <SiteHeader logo={<BrandLogo />} icons={headerIcons()} sinRed={sinRed} />
            <main id="main-content" tabIndex={-1} className="flex-1">
              {children}
            </main>
            <SiteFooter sinRed={sinRed} />
          </div>
        </PlaybackTurnProvider>
      </body>
    </html>
  );
}
