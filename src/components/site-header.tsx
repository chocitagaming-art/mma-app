"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { LiveNavChip } from "@/components/live/live-nav-chip";
import { useLiveNow } from "@/components/live/use-live-now";
import { useTurnBlocker } from "@/components/playback/playback-turn-provider";
import type { HeaderIcons } from "@/components/header-icons";
import { ThemeToggle } from "@/components/theme-toggle";
import { useNow } from "@/components/use-now";
import { etiquetaFranja } from "@/lib/franja-velada";
import { trackVisit } from "@/lib/nav-history";
import { cuentaAtras } from "@/lib/cuenta-atras";
import { headerHasStrip, isLivePage } from "@/lib/header-strip";
import { pilotOnAir } from "@/lib/pilot-on-air";

// Header 1 «Señal en directo» (remodelación s22, chosen by the owner 27-nov;
// mock-up final/cabecera-pie/propuestas.html?cab=1). Always on air (dark).
//
//   · A thin strip above the menu, like a TV caption: the next card with its
//     countdown and Spain's clock, or «En directo» with the red light. It scrolls
//     away with the page (the header is sticky with a negative top) and the state
//     moves into «En directo» (desktop) or the chip of the bar (phone).
//   · The 3+3 menu with the logo in the middle (owner decisions 11-oct and
//     27-nov): Luchadores (with the Salón de la Fama under it, decided 28-nov) ·
//     Clasificación · Eventos / Tendencias · En directo · Enfrentamiento. «Vídeos»
//     is a tab of Tendencias now (owner decision 5, 27-nov).
//   · On pages that carry the results ticker there is no strip, two strips,
//     never three (lib/header-strip.ts: the fighter page and /en-vivo).
//   · The mobile menu (#mobile-nav, below 981 px) keeps focus inside, makes the
//     page behind it inert, closes with Escape and on every navigation.
//
// e2e/interfaz.spec.ts pins the 3+3 and the logo centred; the jump bar of
// /clasificacion and the video turn manager measure the bar row that sticks
// ([data-header-row]) plus the bottom border.

const contentLinks = [
  { href: "/fighters", label: "Luchadores" },
  { href: "/clasificacion", label: "Clasificación" },
  { href: "/eventos", label: "Eventos" },
];

const toolLinks = [
  { href: "/tendencias", label: "Tendencias" },
  { href: "/en-vivo", label: "En directo" },
  { href: "/enfrentamiento", label: "Enfrentamiento" },
];

const fightersFlyoutLinks = [
  { href: "/fighters", label: "Todos los luchadores", note: "La plantilla de la UFC, por división" },
  { href: "/salon-de-la-fama", label: "Salón de la Fama", note: "Los miembros, con foto y bandera" },
];

// Pages that already carry the results ticker under the header go without the
// strip (owner decision 2, 27-nov): the list lives in lib/header-strip.ts, with
// the fighter page (batch 4, s22) and /en-vivo (3-dic, [h-11]).

const POLL_EN_VELADA_MS = 2 * 60_000;

function isActive(pathname: string, href: string) {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}

const DAY_PLACE = new Intl.DateTimeFormat("es-ES", {
  timeZone: "Europe/Madrid",
  weekday: "short",
  day: "numeric",
  month: "short",
});
const SPAIN_CLOCK = new Intl.DateTimeFormat("es-ES", {
  timeZone: "Europe/Madrid",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** «Sáb 5 dic · Riad» from the prelims time and the city (Spanish, from the API). */
function dayAndPlace(prelimsAt: string, city: string | null | undefined): string {
  const day = DAY_PLACE.format(new Date(prelimsAt)).replace(/\./g, "").replace(",", "");
  const label = day.charAt(0).toUpperCase() + day.slice(1);
  return city ? `${label} · ${city}` : label;
}

function Countdown({ target, now }: { target: number; now: number }) {
  const left = cuentaAtras(target, now);
  return (
    <span className="cd" aria-hidden="true">
      {left.days}
      <small>d</small>
      {String(left.hours).padStart(2, "0")}
      <small>h</small>
      {String(left.minutes).padStart(2, "0")}
      <small>m</small>
    </span>
  );
}

// «Luchadores» (with the Salón de la Fama under it) is a DISCLOSURE (s22, 28-nov):
// a button with aria-expanded + aria-controls that shows a list of plain links.
// Until then it imitated role=menu without the arrow keys a menu promises. Enter,
// Space or a click toggle it; Escape closes it and gives the focus back to the
// button; a click outside, the focus moving to something outside it or a
// navigation close it.
function FightersNavFlyout({ pathname, chevron }: { pathname: string; chevron: ReactNode }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const active = isActive(pathname, "/fighters") || isActive(pathname, "/salon-de-la-fama");

  // Every navigation closes it (state adjusted while rendering).
  const [shownFor, setShownFor] = useState(pathname);
  if (shownFor !== pathname) {
    setShownFor(pathname);
    setOpen(false);
  }

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      buttonRef.current?.focus();
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div
      ref={rootRef}
      className="dd"
      onBlur={(event) => {
        // Only when the focus goes to a real element outside (Tab out of the
        // list). WebKit does not focus a link on click: the button blurs with
        // relatedTarget = null on mousedown, and closing then ate the click on
        // «Salón de la Fama». Clicks outside are the pointerdown listener's job.
        const next = event.relatedTarget as Node | null;
        if (next && !rootRef.current?.contains(next)) setOpen(false);
      }}
    >
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={open}
        aria-controls="nav-luchadores"
        data-nav="/fighters"
        onClick={() => setOpen((value) => !value)}
        className={active ? "nav-a is-cur" : "nav-a"}
      >
        Luchadores
        {chevron}
      </button>
      <ul id="nav-luchadores" hidden={!open} className="dd__p air">
        {fightersFlyoutLinks.map((item) => (
          <li key={item.href}>
            <Link
              href={item.href}
              aria-current={isActive(pathname, item.href) ? "page" : undefined}
              onClick={() => setOpen(false)}
              className="dd__a"
            >
              <b>{item.label}</b>
              <small>{item.note}</small>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * `logo` and `icons`: the static SVGs (BrandLogo, ArrowIcon, the theme's
 * half-sun-half-moon, the menu's three lines and its cross, the disclosure's
 * chevron: header-icons.tsx), rendered by the root layout, a Server Component,
 * and passed in as elements. They travel once in the HTML instead of in the
 * JavaScript every page downloads, the logo's ~4 KB of outlines above all
 * (Lighthouse, 30-nov: «0 KB of new JS in the root layout», plan goal 5).
 *
 * `sinRed`: the page is /offline (the root layout reads it from x-pathname). With
 * no network the strip shows no card: useLiveNow would paint the last answer the
 * tab kept in sessionStorage («En directo», «Ir al directo», a stale countdown,
 * the blinking pilot) and its request fails, so it would stay there (u-c7). Only
 * Spain's clock stays: it is the local time. Known limit: if the network comes
 * back and the visitor follows a link from that screen, the strip stays empty
 * until the next full load (the root layout is not rendered again); «Reintentar»
 * is a full load.
 */
export function SiteHeader({
  logo,
  icons,
  sinRed = false,
}: {
  logo: ReactNode;
  icons: HeaderIcons;
  sinRed?: boolean;
}) {
  const arrow = icons.arrow;
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [compact, setCompact] = useState(false);
  const hamburgerRef = useRef<HTMLButtonElement>(null);
  const headerRef = useRef<HTMLElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const inkRef = useRef<HTMLSpanElement>(null);
  // The hook runs on every render (rules of hooks); with no network its answer
  // is just not used.
  const livePayload = useLiveNow(POLL_EN_VELADA_MS);
  const payload = sinRed ? null : livePayload;
  // Minute clock: null on the server and the first client render (no
  // hydration mismatch), then the real time.
  const now = useNow(30_000);
  // While the mobile menu is open no YouTube player starts on its own, and
  // the automatic one is unmounted (see components/playback): the menu covers
  // what is behind it. What the visitor chose to watch keeps playing.
  useTurnBlocker("menu", open);
  const closeMenu = () => setOpen(false);

  // Every navigation closes the menu. Left open, it kept every player blocked
  // on the next page (state adjusted while rendering, React's pattern for
  // "reset on a prop change"); the logo and the chip also close it on click,
  // because the logo on the home, or the chip on /en-vivo, is the same route.
  // The tab's in-site history, for the «Volver» of the detail pages (r-2:
  // installed as an app there is no browser back button). Lives here because
  // the header is the one client component every page already mounts.
  useEffect(() => {
    trackVisit(pathname);
  }, [pathname]);

  const [menuPathname, setMenuPathname] = useState(pathname);
  if (menuPathname !== pathname) {
    setMenuPathname(pathname);
    setOpen(false);
  }

  const fused = !headerHasStrip(pathname);
  // On /en-vivo the state line («Próxima», «Ir al directo») repeats what the
  // page and its ticker already say, or leads to the page itself: the mobile
  // menu leaves it out as well, like the strip.
  const onLivePage = isLivePage(pathname);
  const live = payload?.phase === "live";
  const onAir = pilotOnAir(payload?.phase);
  const soon = payload?.phase === "pre";
  const prelims = payload?.prelimsAt ? Date.parse(payload.prelimsAt) : NaN;
  // A card still to come: once its prelims are past (and it is not live) the
  // strip stops counting (adversarial review 28-nov: «0d 00h» after the card).
  const hasCard =
    Boolean(payload?.eventId) && !Number.isNaN(prelims) && (now === null || prelims > now);
  const cardHref = live || soon ? "/en-vivo" : `/eventos/${payload?.eventId}`;

  // «Compact» = the strip has scrolled away (it is 48 px tall: 3 px red line +
  // 44 px + 1 px rule). Only visual (the badge in «En directo», the red line on the
  // bar): it changes no layout, so the threshold needs no hysteresis.
  useEffect(() => {
    const onScroll = () => {
      setCompact(window.scrollY > 48);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // The menu (and its button) only exists below 981 px: if the window grows
  // past that while it is open, close it, or the invisible menu would keep
  // every player blocked with no button left to close it.
  useEffect(() => {
    if (!open) return;
    const desktop = window.matchMedia("(min-width: 981px)");
    const handleChange = () => {
      if (desktop.matches) setOpen(false);
    };
    desktop.addEventListener("change", handleChange);
    return () => desktop.removeEventListener("change", handleChange);
  }, [open]);

  // Open menu: Escape closes it and gives focus back to the button; Tab never
  // leaves the header; everything outside the header is inert; the menu starts
  // right under the header, wherever it is.
  useEffect(() => {
    if (!open) return;
    const header = headerRef.current;
    if (header) {
      const bottom = header.getBoundingClientRect().bottom;
      header.style.setProperty("--hb", `${Math.max(0, bottom)}px`);
    }
    // Only what was not inert already, so closing never wakes up something
    // another dialog put to sleep (the same filter as the Salón's modal).
    const outside = Array.from(document.querySelectorAll<HTMLElement>("body > *, main, footer")).filter(
      (el) => header && !el.contains(header) && !header.contains(el) && !el.inert,
    );
    outside.forEach((el) => el.setAttribute("inert", ""));
    // No scrolling behind the open menu: dragging it moved the strip and left a
    // 48 px gap, or covered the top of the menu (adversarial review 28-nov).
    const root = document.documentElement;
    const previousOverflow = root.style.overflow;
    root.style.overflow = "hidden";
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        hamburgerRef.current?.focus();
        return;
      }
      if (event.key !== "Tab" || !header) return;
      const focusables = Array.from(
        header.querySelectorAll<HTMLElement>("#mobile-nav a, #mobile-nav button, button[aria-controls='mobile-nav']"),
      ).filter((el) => el.offsetParent !== null);
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      outside.forEach((el) => el.removeAttribute("inert"));
      root.style.overflow = previousOverflow;
    };
  }, [open]);

  // The one sliding line under the menu: rests on the current section in ink,
  // follows the pointer and the keyboard in red (DESIGN rule 3: red = action).
  useEffect(() => {
    const bar = barRef.current;
    const ink = inkRef.current;
    if (!bar || !ink) return;
    const place = (el: HTMLElement | null, hot: boolean) => {
      if (!el) {
        ink.style.setProperty("--o", "0");
        return;
      }
      const b = bar.getBoundingClientRect();
      const r = el.getBoundingClientRect();
      // Under the label, not the padding (10 px, or 6 px at 981-1179 since the new logo).
      const pad = parseFloat(getComputedStyle(el).paddingLeft) || 0;
      ink.style.setProperty("--x", `${r.left - b.left + pad}px`);
      ink.style.setProperty("--k", `${Math.max(0, r.width - 2 * pad) / 100}`);
      ink.style.setProperty("--o", "1");
      ink.classList.toggle("is-hot", hot);
    };
    // `.is-cur`, not aria-current: «Luchadores» is a button (the disclosure), and
    // the current page inside its closed list has no box to rest on.
    const current = () => bar.querySelector<HTMLElement>(".hdr__nav .is-cur");
    const rest = () => place(current(), false);
    const onEnter = (event: Event) => {
      const link = (event.target as HTMLElement).closest<HTMLElement>(".hdr__nav .nav-a");
      if (link) place(link, true);
    };
    rest();
    // The font swaps in after the first paint and the links change width.
    void document.fonts?.ready.then(rest);
    bar.addEventListener("pointerover", onEnter);
    bar.addEventListener("focusin", onEnter);
    bar.addEventListener("pointerleave", rest);
    bar.addEventListener("focusout", rest);
    window.addEventListener("resize", rest);
    return () => {
      bar.removeEventListener("pointerover", onEnter);
      bar.removeEventListener("focusin", onEnter);
      bar.removeEventListener("pointerleave", rest);
      bar.removeEventListener("focusout", rest);
      window.removeEventListener("resize", rest);
    };
  }, [pathname]);

  // No card announced (or the answer has not arrived yet): plain text, no link.
  const stateLine = (inMenu: boolean) =>
    !(live || soon || hasCard) ? (
      <p className="c1__nx">
        {payload ? <span className="plate plate--line">Sin velada anunciada</span> : null}
      </p>
    ) : (
    <Link className="c1__nx" href={cardHref} onClick={closeMenu}>
      {live || soon ? (
        <>
          <span className="plate plate--tally">
            <span className="dot is-live" aria-hidden="true" />
            {etiquetaFranja(live, payload?.daysUntil ?? null)}
          </span>
          <span>{payload?.eventName}</span>
        </>
      ) : hasCard ? (
        <>
          <span className="plate plate--line">
            Próxima<span className="c1__venue"> velada</span>
          </span>
          <span className={inMenu ? undefined : "c1__venue"}>
            {dayAndPlace(payload!.prelimsAt!, payload?.city)}
            {inMenu ? ` · ${SPAIN_CLOCK.format(new Date(prelims))}` : null}
          </span>
          {!inMenu && now !== null ? <Countdown target={prelims} now={now} /> : null}
        </>
      ) : null}
      <span className="c1__go">
        <span className="c1__got">{live || soon ? "Ir al directo" : "Cartelera"}</span>
        {arrow}
      </span>
    </Link>
    );

  const navLink = (link: { href: string; label: string }) => {
    const active = isActive(pathname, link.href);
    const isLiveLink = link.href === "/en-vivo";
    return (
      <Link
        key={link.href}
        href={link.href}
        aria-current={active ? "page" : undefined}
        data-nav={link.href}
        className={`nav-a${active ? " is-cur" : ""}${isLiveLink && live ? " is-live" : ""}`}
      >
        {isLiveLink && live ? <span className="dot is-live" aria-hidden="true" /> : null}
        {link.label}
        {isLiveLink && live ? <span className="sr">, ahora hay velada</span> : null}
        {isLiveLink && !live && hasCard && now !== null ? (
          <span className="c1__badge" aria-hidden="true">
            {cuentaAtras(prelims, now).days}
            <small>d</small>
            {String(cuentaAtras(prelims, now).hours).padStart(2, "0")}
            <small>h</small>
          </span>
        ) : null}
      </Link>
    );
  };

  return (
    // data-site-header: what /clasificacion's jump bar measures to stick right
    // under it (ranking-jump-bar.tsx): the bar row ([data-header-row]) plus the
    // bottom border, which is what stays on screen once the strip has scrolled
    // away. The mobile menu below opens over the bar.
    <header
      ref={headerRef}
      data-site-header
      data-compact={compact ? "true" : "false"}
      // t6-9: the logo's pilot blinks like a camera's «● REC» (retransmision.css).
      data-on-air={onAir ? "true" : undefined}
      className={`c1 air${fused ? " c1--fused" : ""}`}
    >
      <div className="c1__top">
        {/* Always there on pages without the ticker, even before the answer of
            /api/live/now arrives: a strip that appeared later would push the page
            45 px down (CLS). */}
        {fused ? null : (
          <div className="c1__strip">
            <div className="wrap c1__si">
              {stateLine(false)}
              <p className="c1__clk">
                <span className="lbl">Hora en España</span>
                <span className="cd">{now !== null ? SPAIN_CLOCK.format(new Date(now)) : "--:--"}</span>
              </p>
            </div>
          </div>
        )}
        <div ref={barRef} className="wrap c1__bar" data-header-row>
          <button
            ref={hamburgerRef}
            type="button"
            aria-label={open ? "Cerrar menú" : "Abrir menú"}
            aria-expanded={open}
            aria-controls="mobile-nav"
            onClick={() => setOpen((value) => !value)}
            className="icon-btn c1__menu"
          >
            {open ? icons.close : icons.menu}
          </button>
          <nav aria-label="Navegación principal" className="hdr__nav">
            {contentLinks.map((link) =>
              link.href === "/fighters" ? (
                <FightersNavFlyout key={link.href} pathname={pathname} chevron={icons.chevron} />
              ) : (
                navLink(link)
              ),
            )}
          </nav>
          {/* The logo is «Inicio». Inline SVG (s22, 28-nov): it paints with no
              network, on /offline too. */}
          <Link href="/" aria-label="MMA Status, ir a la portada" onClick={closeMenu} className="logo">
            {logo}
          </Link>
          <nav aria-label="Navegación secundaria" className="hdr__nav hdr__nav--r">
            {toolLinks.map(navLink)}
            <ThemeToggle className="icon-btn" icon={icons.theme} />
          </nav>
          <LiveNavChip payload={payload} now={now} onNavigate={closeMenu} />
          <ThemeToggle className="icon-btn c1__tg-s" icon={icons.theme} />
          {/* The line sits in its own clipping box: after a resize it keeps its old
              place until the resize handler moves it, and for that instant it
              stuck out of the screen (scrollWidth 1165 at 1024, megatest of 1-dic). */}
          <span className="c1__inkbox" aria-hidden="true">
            <span ref={inkRef} className="c1__ink" />
          </span>
        </div>
      </div>

      <nav id="mobile-nav" hidden={!open} aria-label="Navegación principal" className="m1 air">
        <ul className="m1__l">
          <li>
            <Link
              href="/fighters"
              aria-current={isActive(pathname, "/fighters") ? "page" : undefined}
              onClick={closeMenu}
              className="m1__a"
            >
              <span>Luchadores</span>
              {arrow}
            </Link>
            <Link href="/salon-de-la-fama" onClick={closeMenu} className="m1__sub">
              Salón de la Fama
            </Link>
          </li>
          {[...contentLinks.slice(1), ...toolLinks].map((link) => (
            <li key={link.href}>
              <Link
                href={link.href}
                aria-current={isActive(pathname, link.href) ? "page" : undefined}
                onClick={closeMenu}
                className="m1__a"
              >
                <span>{link.label}</span>
                {arrow}
              </Link>
            </li>
          ))}
        </ul>
        {!onLivePage && (live || soon || hasCard) ? <div className="m1__foot">{stateLine(true)}</div> : null}
      </nav>
    </header>
  );
}
