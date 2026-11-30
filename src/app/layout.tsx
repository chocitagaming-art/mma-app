import type { Metadata, Viewport } from "next";
import { Saira, Saira_Condensed, Archivo, IBM_Plex_Mono } from "next/font/google";
import { headers } from "next/headers";

import { AnalyticsLazy } from "@/components/analytics-lazy";
import { BrandLogo } from "@/components/broadcast/brand-logo";
import { headerIcons } from "@/components/header-icons";
import { PlaybackTurnProvider } from "@/components/playback/playback-turn-provider";
import { ServiceWorkerRegistrar } from "@/components/pwa/service-worker-registrar";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { ThemeProvider } from "@/components/theme-provider";
import { SITE_URL } from "@/lib/site-url";

import "./globals.css";

const saira = Saira_Condensed({
  variable: "--font-saira",
  subsets: ["latin"],
  weight: ["500", "600", "700", "800"],
});

// Retransmisión (s22): Saira variable with the width axis, one family for two voices
// (narrow names via font-stretch 60-72 %, wide figures via 118-125 %). Self-hosted by
// next/font (the CSP blocks Google's <link>). Preloaded: since batch 2 the header
// strip and the footer use it on every page (~99 KB woff2, measured 28-nov).
const sairaVar = Saira({
  variable: "--font-saira-var",
  subsets: ["latin"],
  axes: ["wdth"],
});

const archivo = Archivo({
  variable: "--font-archivo",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

const plexMono = IBM_Plex_Mono({
  variable: "--font-plex-mono",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
});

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
    "Perfiles profesionales de peleadores de MMA, historial de peleas y comparaciones de estadísticas impulsadas por una base de datos Neon PostgreSQL en vivo.",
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
  // Remodelación s22: the header is always on air (dark) in both themes, so the
  // browser bar above it is the plató black in both too.
  themeColor: "#08080a",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // El proxy (src/proxy.ts) pone un nonce único por petición en esta cabecera. Leerlo
  // aquí cumple dos funciones: (1) pasarlo a next-themes para que su <script> de tema
  // inline lleve el nonce y no lo bloquee la CSP; (2) opta a TODO el árbol a render
  // dinámico, imprescindible para que Next estampe el nonce en sus scripts.
  const nonce = (await headers()).get("x-nonce") ?? undefined;

  return (
    <html
      lang="es"
      suppressHydrationWarning
      className={`${saira.variable} ${sairaVar.variable} ${archivo.variable} ${plexMono.variable} h-full antialiased`}
    >
      <body className="min-h-full bg-background text-foreground">
        {/* No renderiza nada: registra el service worker de /offline. */}
        <ServiceWorkerRegistrar />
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
        <ThemeProvider
          nonce={nonce}
          attribute="class"
          defaultTheme="system"
          enableSystem
          disableTransitionOnChange
        >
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
              <SiteHeader logo={<BrandLogo />} icons={headerIcons()} />
              <main id="main-content" tabIndex={-1} className="flex-1">
                {children}
              </main>
              <SiteFooter />
            </div>
          </PlaybackTurnProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
