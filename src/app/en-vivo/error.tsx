"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { ArrowIcon } from "@/components/broadcast/arrow-icon";
import { RetryIcon, StatusScreen } from "@/components/broadcast/status-screen";

// Route CSS of /en-vivo, all under .dir: the same list as page.tsx.
import "./directo-cabecera.css";
import "./directo-duelo.css";
import "./directo-pelicula.css";
import "./directo-fila.css";
import "./directo-bandas.css";
import "./directo-sin.css";
import "./directo-cae.css";
import "./directo-pagina.css";
import "./directo-revive.css";

// T3-A (adversarial review, HIGH): a passing DB hiccup during an automatic
// router.refresh() used to fall into the ROOT error boundary, which unmounts
// AutoRefresh and leaves /en-vivo dead until a manual click: unacceptable on
// the one page meant to stay open the whole night. This local boundary RETRIES
// BY ITSELF every 15 s: once the DB is back, the segment renders again and the
// live page carries on with no click.
//
// T6b (B10): the shared StatusScreen in its error state, as final/errores.html
// «envivo» draws it: the monitor counts down to the next automatic retry,
// «Reintentar ahora» in red, «Ver la cartelera» and the «Automático» note.
// No live region here (the countdown is part of a role=img monitor): a number
// read out every second would be noise.
//
// The retry: Next 16 gives `unstable_retry`, which fetches the segment again;
// `reset` only re-renders what the client already holds, so a server error
// would come straight back. Retry with the first, fall back to reset().

const RETRY_SECONDS = 15;

export type RetryTicker = {
  /** «Reintentar ahora»: the count starts again from the top, a full `seconds` to the next retry. */
  restart: () => void;
  stop: () => void;
};

/**
 * The countdown, outside React so it can run on a fake clock (error.test.ts).
 * Every second `onTick(left)`; at 0, `onRetry()` and back to `seconds`, for as
 * long as it is not stopped. restart() makes a NEW interval, so the next retry
 * is a full `seconds` away even when pressed half-way through a second (the
 * old shared counter let the button show 15 while the retry fired at 5).
 */
export function retryTicker(seconds: number, onTick: (left: number) => void, onRetry: () => void): RetryTicker {
  let n = seconds;
  let id: ReturnType<typeof setInterval> | undefined;
  const run = () => {
    n = seconds;
    id = setInterval(() => {
      n -= 1;
      if (n <= 0) {
        n = seconds;
        onRetry();
      }
      onTick(n);
    }, 1000);
  };
  run();
  return {
    restart() {
      clearInterval(id);
      run();
      onTick(n);
    },
    stop() {
      clearInterval(id);
    },
  };
}

export default function LiveError({
  error,
  reset,
  unstable_retry,
}: {
  error: Error & { digest?: string };
  reset: () => void;
  unstable_retry?: () => void;
}) {
  const retry = unstable_retry ?? reset;
  const [left, setLeft] = useState(RETRY_SECONDS);
  // The interval always calls the latest retry without restarting the countdown.
  const retryRef = useRef(retry);
  useEffect(() => {
    retryRef.current = retry;
  });

  // The ticker the interval runs, shared with «Reintentar ahora» so both keep ONE count.
  const tickerRef = useRef<RetryTicker | null>(null);

  useEffect(() => {
    console.error(error);
    // Every 15 s, for as long as the boundary stays up: if a retry fails with
    // the same error object, the next one still comes.
    const ticker = retryTicker(RETRY_SECONDS, setLeft, () => retryRef.current());
    tickerRef.current = ticker;
    return () => {
      ticker.stop();
      if (tickerRef.current === ticker) tickerRef.current = null;
    };
  }, [error]);

  const retryNow = () => {
    // The automatic retry also waits a full 15 s again: no second refresh on top of this one.
    if (tickerRef.current) tickerRef.current.restart();
    else setLeft(RETRY_SECONDS);
    retry();
  };

  return (
    <div className="dir dir--error">
      <StatusScreen
        kind="error"
        title="Reconectando con el directo"
        lead="Se cortó la conexión con los datos de la velada. No hace falta recargar: en cuanto vuelvan, el directo sigue donde estaba."
        bug="Señal perdida"
        big={
          <>
            <span className="num num-xl" data-cd="">
              {left}
            </span>
            <small>segundos para reintentar</small>
          </>
        }
        caption="Volvemos en cuanto vuelvan los datos"
        label="Reconectando con el directo: reintento automático cada 15 segundos"
      >
        <div className="est__act">
          <button className="btn btn--go" type="button" onClick={retryNow}>
            <RetryIcon />
            Reintentar ahora
          </button>
          {/* /ufc-hoy reads the card on its own: it does not depend on this page. */}
          <Link className="btn btn--line" href="/ufc-hoy#cartelera">
            Ver la cartelera
            <ArrowIcon />
          </Link>
        </div>
        <p className="auto">
          <span className="plate plate--line">
            <RetryIcon />
            Automático
          </span>
          Lo intentamos otra vez cada 15 segundos. Esta pestaña puede quedarse abierta toda la velada.
        </p>
        {/* Next only gives a digest for server errors: it is what lets us find it in the logs. */}
        {error.digest ? (
          <p className="digest">
            Si se repite, cuéntalo en <Link href="/contacto">Contacto</Link> con este código:{" "}
            <code>{error.digest}</code>
          </p>
        ) : null}
      </StatusScreen>
    </div>
  );
}
