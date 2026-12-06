"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import { unstable_isUnrecognizedActionError, useRouter } from "next/navigation";

import { refrescarDirecto } from "@/app/en-vivo/actions";
import { nextDelay, shouldFallBack } from "@/components/live/refresh-backoff";
import { cn } from "@/lib/utils";

// T3-A: /en-vivo es server-rendered (force-dynamic); este componente la
// refresca cada `intervalSeconds` para traer los resultados que live-results
// va escribiendo en la BD, CONSERVANDO el estado cliente (scroll, acordeones,
// el vídeo). Con la pestaña oculta no se refresca (ahorra invocaciones); al
// volver, si tocaba, refresca al momento.
//
// s3: the refresh is the Server Action refrescarDirecto, not the router's
// refresh. When the router's RSC GET failed, Next 16 fell back to a FULL page
// load and the YouTube iframe was destroyed. A failed action is just caught:
// the dot goes grey, a discreet notice counts down to the next try (20 → 40 →
// 80 → 120 s, refresh-backoff.ts) and the page stays as it is. Never a page
// reload. The router's refresh is used ONCE as a last resort (shouldFallBack):
// a tab from an older deployment, or failures piling up.
const emptySubscribe = () => () => {};

export function AutoRefresh({ intervalSeconds = 45 }: { intervalSeconds?: number }) {
  const router = useRouter();
  // SSR-safe (patrón event-countdown): el servidor no tiene reloj del cliente,
  // así que hasta montar la barrita está quieta y data-fresh no dice «run».
  const mounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );
  const [now, setNow] = useState(() => Date.now());
  const [nextAt, setNextAt] = useState(() => Date.now() + intervalSeconds * 1_000);
  const [failures, setFailures] = useState(0);
  const failuresRef = useRef(0);
  const fellBack = useRef(false);
  const inFlight = useRef(false);
  // The timer fired with the tab hidden: refresh as soon as it is visible.
  const due = useRef(false);

  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 1_000);
    return () => clearInterval(tick);
  }, []);

  const attempt = useCallback(async () => {
    if (inFlight.current) {
      return;
    }
    inFlight.current = true;
    let ok = false;
    let unrecognizedAction = false;
    try {
      ok = (await refrescarDirecto()).ok;
    } catch (error) {
      // Network down, a 504 HTML, a non-RSC answer: all land here, never in
      // a page load. UnrecognizedActionError = this tab is from an older
      // deployment and its action no longer exists on the server.
      unrecognizedAction = unstable_isUnrecognizedActionError(error);
    } finally {
      inFlight.current = false;
    }

    if (ok) {
      failuresRef.current = 0;
      setFailures(0);
      setNextAt(Date.now() + intervalSeconds * 1_000);
      return;
    }

    failuresRef.current += 1;
    setFailures(failuresRef.current);
    if (
      shouldFallBack({
        failures: failuresRef.current,
        unrecognizedAction,
        alreadyFellBack: fellBack.current,
      })
    ) {
      fellBack.current = true;
      router.refresh();
    }
    setNextAt(Date.now() + nextDelay(failuresRef.current, intervalSeconds) * 1_000);
  }, [router, intervalSeconds]);

  useEffect(() => {
    const id = setTimeout(
      () => {
        if (document.visibilityState === "visible") {
          void attempt();
        } else {
          due.current = true;
        }
      },
      Math.max(0, nextAt - Date.now()),
    );
    return () => clearTimeout(id);
  }, [nextAt, attempt]);

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible" && due.current) {
        due.current = false;
        void attempt();
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [attempt]);

  const failing = mounted && failures > 0;
  const retryIn = Math.max(0, Math.ceil((nextAt - now) / 1_000));
  // The bar drains over the wait in course: the period, or the grown wait
  // after a failure (refresh-backoff.ts), so it empties when the next try goes.
  const period = failures > 0 ? nextDelay(failures, intervalSeconds) : intervalSeconds;
  // 90 s is the pre-event pace (page.tsx); during the night it is 20 s.
  const preEvent = intervalSeconds >= 60;

  // B8 (tanda 6b, final/v2/directo.html `.fresh`): no figures, no «updated N s
  // ago» counter; a small bar that drains over the period and restarts on every
  // pass (keyed by nextAt). Amendment 11: data-fresh says «run» only once
  // mounted, so the e2e that waits for it knows the timers are really running.
  return (
    <p
      className={cn("fresh st__fresh", mounted && "run")}
      data-fresh={mounted ? "run" : "ssr"}
      data-failing={failing ? "true" : undefined}
      style={{ "--per": `${period}s` } as CSSProperties}
    >
      <span className="fresh__bar" aria-hidden="true">
        <span className="fg" key={nextAt}></span>
      </span>
      {failing ? null : preEvent ? (
        <span>Comprueba de nuevo cada {intervalSeconds}&nbsp;s hasta que empiece</span>
      ) : (
        // The pass's words and the warning in boxes of their own: a very narrow line
        // (/en-vivo at 901 px with five rounds) drops the pass's words whole and keeps
        // «la tele puede ir por detrás», the warning against spoilers (5-dic: Fight
        // Pass went 5-6 min behind ESPN; the old «la tele va 1-2 min por delante» said the opposite).
        // No «varios minutos» here: at 901 px, five rounds and «Sellando» the line has 176 px and
        // «la tele puede ir varios min por detrás» needs 226 (measured). The band's note says it whole.
        <span>
          <span className="fr-p">
            <span className="fr-l">Próxima pasada en menos de {intervalSeconds}&nbsp;s</span>
            <span className="fr-s">Pasada cada {intervalSeconds}&nbsp;s</span> ·{" "}
          </span>
          <span className="fr-w">la tele puede ir por detrás</span>
        </span>
      )}
      {/* The ONE live region of this component (amendment 10; the page's p.sr is
          the other). Always in the DOM, so the screen reader hears it when it
          fills. The countdown changes every second: it is aria-hidden, or it
          would be read out every second. */}
      <span role="status" aria-live="polite">
        {failing ? (
          <>
            Sin conexión con los datos
            <span aria-hidden="true"> · reintento en {retryIn} s</span>
          </>
        ) : null}
      </span>
    </p>
  );
}
