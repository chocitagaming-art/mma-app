import type { Metadata } from "next";

import { ReloadLink } from "@/components/broadcast/reload-link";
import { RetryIcon, StatusScreen } from "@/components/broadcast/status-screen";

export const metadata: Metadata = {
  title: "Sin conexión",
  robots: { index: false, follow: false },
};

// The service worker serves this screen when a navigation fails for lack of
// network, so it must paint with ZERO requests: no photo, no image, no remote
// font (StatusScreen leaves the cage out in this state). The design comes from
// retransmision.css when the worker has it cached; if it never got cached
// (first visit, coverage lost before the cache filled), the inline fallback
// below keeps it legible and solid. The fallback lives in @layer base, BELOW
// the system's @layer components, so it can never override the design when
// the CSS is there: it only fills in when it is not. No url() in it, ever.
//
// The root layout already wraps the content in a <main>: the screen is a
// <section>, never a nested <main>.
const FALLBACK = `@layer base{
.est{display:flex;align-items:center;min-height:70vh;padding:3rem 0;background:#000;color:#f5f3ef}
.est .wrap{max-width:72rem;margin:0 auto;padding:0 1.25rem}
.est .ph__h{margin:0;font-size:2.5rem;font-weight:800;line-height:1;text-transform:uppercase}
.est .ph__p{max-width:34rem;margin:1rem 0 0;line-height:1.6;color:#c9c6c0}
.est__act{display:flex;flex-wrap:wrap;gap:1rem;margin-top:1.5rem}
.est .btn{display:inline-flex;align-items:center;gap:.5em;min-height:48px;padding:.75em 1.5em;color:#fff;background:#d8202a;text-decoration:none;font-weight:700;text-transform:uppercase;letter-spacing:.06em}
.est .ico{width:1.1em;height:1.1em;fill:none;stroke:currentColor;stroke-width:2}
.est__big .ico{width:64px;height:64px}
}`;

export default function OfflinePage() {
  return (
    <>
      <style>{FALLBACK}</style>
      <StatusScreen
        kind="offline"
        title="Sin conexión"
        lead="No hemos podido cargar esta página porque no hay conexión a internet. Los datos de MMA STATUS se actualizan en directo, así que preferimos no enseñarte resultados antiguos."
        bug="Sin red"
        big={
          <>
            <svg className="ico" aria-hidden="true" viewBox="0 0 24 24">
              <path d="M2 2 22 22" />
              <path d="M5 12.5a10 10 0 0 1 4-2.4M2 8.8a15 15 0 0 1 4.2-2.6" />
              <path d="M19 12.5a10 10 0 0 0-6.3-2.9M21.8 8.8a15 15 0 0 0-9.5-3.7" />
              <path d="M8.5 16a5 5 0 0 1 7 0" />
              <circle cx="12" cy="19.5" r="1" fill="currentColor" stroke="none" />
            </svg>
            <small>Sin cobertura</small>
          </>
        }
        caption="Reintenta cuando vuelva la cobertura"
        label="Sin conexión a internet"
      >
        <div className="est__act">
          <ReloadLink className="btn btn--go">
            Reintentar
            <RetryIcon />
          </ReloadLink>
        </div>
      </StatusScreen>
    </>
  );
}
