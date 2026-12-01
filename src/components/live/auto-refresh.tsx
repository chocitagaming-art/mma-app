"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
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
  // así que hasta montar se pinta el estado estático "en directo".
  const mounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );
  const [lastRefresh, setLastRefresh] = useState(() => Date.now());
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
      setLastRefresh(Date.now());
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
  const seconds = mounted
    ? Math.max(0, Math.floor((now - lastRefresh) / 1_000))
    : null;
  const retryIn = Math.max(0, Math.ceil((nextAt - now) / 1_000));

  return (
    <p className="flex items-center gap-2 font-mono text-xs text-muted-foreground">
      <span
        className={cn(
          "inline-block size-1.5 rounded-full",
          failing
            ? "bg-muted-foreground"
            : "live-dot bg-primary shadow-[0_0_8px_1px_var(--primary)]",
        )}
      />
      {failing
        ? null
        : seconds != null
          ? `Actualizado hace ${seconds} s · se actualiza solo`
          : "Actualización automática activada"}
      {/* Always in the DOM, so the screen reader hears it when it fills. The
          countdown changes every second: it is aria-hidden, or it would be
          read out every second. */}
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
