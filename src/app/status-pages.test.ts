import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

// The 404's search box goes to what it finds (useRouter needs a mounted router).
vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  useRouter: () => ({ push() {} }),
}));

import ErrorPage from "@/app/error";
import GlobalError from "@/app/global-error";
import NotFound, { metadata as notFoundMetadata } from "@/app/not-found";
import OfflinePage, { metadata as offlineMetadata } from "@/app/offline/page";

// 404, error and /offline (funciones.md §16.1-16.3, s22 Tanda 3 «errores»):
// ONE design for the three (final/errores.html), the shared StatusScreen of
// components/broadcast. These pin what each screen must keep (its words, its
// way out) and what /offline must NOT carry: it is served by the service
// worker with no network, so no photo, no image, nothing remote.

const html = (el: Parameters<typeof renderToStaticMarkup>[0]) => renderToStaticMarkup(el);
const text = (s: string) => s.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
const h1s = (s: string) => [...s.matchAll(/<h1[^>]*>([\s\S]*?)<\/h1>/g)].map((m) => text(m[1]));
const links = (s: string) =>
  [...s.matchAll(/<a [^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/g)].map((m) => ({ href: m[1], label: text(m[2]) }));

describe("404 (not-found.tsx)", () => {
  const out = html(h(NotFound));

  it("is the shared status screen, in its 404 state, over the cage", () => {
    expect(out).toMatch(/<section class="[^"]*\best\b[^"]*" data-st="404"/);
    expect(out).toContain("jaula__fondo");
  });

  it("has ONE h1: «Esta página salió de la jaula»", () => {
    expect(h1s(out)).toEqual(["Esta página salió de la jaula"]);
  });

  it("«Volver a la portada» goes to /", () => {
    expect(links(out)).toContainEqual({ href: "/", label: "Volver a la portada" });
  });

  it("offers the shortcuts of the mock-up, all to routes that exist", () => {
    const hrefs = links(out).map((l) => l.href);
    for (const href of ["/fighters", "/eventos", "/clasificacion", "/ufc-hoy"]) expect(hrefs).toContain(href);
  });

  it("the search box searches fighters with no JS (GET /fighters?q=)", () => {
    expect(out).toMatch(/<form[^>]*role="search"[^>]*action="\/fighters"/);
    expect(out).toMatch(/<input[^>]*name="q"/);
  });

  it("server HTML does not depend on the address (/estado must stay identical to any invented URL)", () => {
    expect(out).not.toContain("/estado");
    expect(text(out)).toContain("Esta dirección no lleva a ninguna página");
  });

  it("is noindex, with its own title", () => {
    expect(notFoundMetadata.robots).toMatchObject({ index: false });
    expect(notFoundMetadata.title).toBe("Página no encontrada");
  });
});

describe("error (error.tsx)", () => {
  const reset = () => {};
  const plain = html(h(ErrorPage, { error: new Error("boom"), reset }));

  it("is the shared status screen, in its error state", () => {
    expect(plain).toMatch(/<section class="[^"]*\best\b[^"]*" data-st="error"/);
  });

  it("has ONE h1: «La transmisión se cortó»", () => {
    expect(h1s(plain)).toEqual(["La transmisión se cortó"]);
  });

  it("«Reintentar» is a button (it calls reset) and «Volver al inicio» goes to /", () => {
    expect(plain).toMatch(/<button[^>]*type="button"[^>]*>[\s\S]*?Reintentar<\/button>/);
    expect(links(plain)).toContainEqual({ href: "/", label: "Volver al inicio" });
  });

  it("shows the error code to quote in Contacto only when Next gives one", () => {
    expect(plain).not.toContain("<code>");
    const err = Object.assign(new Error("boom"), { digest: "3f9a2c1d" });
    const withDigest = html(h(ErrorPage, { error: err, reset }));
    expect(withDigest).toContain("<code>3f9a2c1d</code>");
    expect(links(withDigest)).toContainEqual({ href: "/contacto", label: "Contacto" });
  });
});

describe("/offline (offline/page.tsx)", () => {
  const out = html(h(OfflinePage));

  it("is the shared status screen, in its offline state", () => {
    expect(out).toMatch(/<section class="[^"]*\best\b[^"]*" data-st="offline"/);
  });

  it("has ONE h1: «Sin conexión»", () => {
    expect(h1s(out)).toEqual(["Sin conexión"]);
  });

  it("carries nothing that needs the network: no photo, no image, no url()", () => {
    expect(out).not.toContain("jaula__fondo");
    expect(out).not.toContain("mon__noise");
    expect(out).not.toMatch(/<img|<picture|<video|url\(/i);
  });

  it("«Reintentar» is a real link (a full document load, not a client navigation)", () => {
    expect(links(out)).toContainEqual({ href: "/", label: "Reintentar" });
  });

  it("keeps its own inline styles, so it paints even if the CSS was never cached", () => {
    expect(out).toMatch(/<style>[\s\S]*\.ph__h[\s\S]*<\/style>/);
  });

  it("stays out of Google", () => {
    expect(offlineMetadata.robots).toMatchObject({ index: false });
  });

  it("its title does not repeat the brand (the layout template adds «| MMA STATUS»)", () => {
    expect(offlineMetadata.title).toBe("Sin conexión");
  });
});

// global-error.tsx replaces the ROOT layout when the layout itself throws
// (headers(), SiteHeader, SiteFooter...). Without it Next paints its default
// screen, which is white unless the system asks for dark (d-9: never light).
describe("global-error (global-error.tsx)", () => {
  const reset = () => {};
  const out = html(h(GlobalError, { error: new Error("boom"), unstable_retry: reset }));

  it("brings its own <html> already dark, in Spanish", () => {
    expect(out).toMatch(/^<html lang="es" class="dark" style="color-scheme:dark">/);
  });

  it("paints a black body with light text, without any stylesheet", () => {
    expect(out).toMatch(/<body style="[^"]*background:#0b0b0d[^"]*color:#f5f3ef/);
  });

  it("explains it in Spanish and offers «Reintentar» (unstable_retry)", () => {
    expect(h1s(out)).toEqual(["La transmisión se cortó"]);
    expect(out).toMatch(/<button type="button"[^>]*>Reintentar<\/button>/);
  });

  it("carries nothing remote: no image, no url()", () => {
    expect(out).not.toMatch(/<img|<picture|<video|url\(/i);
  });
});
