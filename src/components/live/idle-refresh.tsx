"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

import { idleRefreshDelay } from "@/lib/idle-refresh";

// [d-20] «La sala» (/en-vivo with no event) refreshes itself, cheaply
// (inventory of 8-dic-2026, finding 4: it said «se enciende sola» but only a
// reload lit it). Every few minutes while the tab is VISIBLE, at once on
// coming back to it if that was due, and just after the instants the page
// changes by itself (`wakeAt`, lib/idle-refresh.ts). A hidden tab costs
// nothing. It draws nothing and has no live region (the page's p.sr is the one).
// When the refresh brings the previa, this island unmounts with LiveIdle and
// LiveHead's AutoRefresh takes over; the live night is not touched.
// router.refresh() is fine here: there is no player in this state to lose.
export function IdleRefresh({ wakeAt }: { wakeAt: number | null }) {
  const router = useRouter();
  const [last, setLast] = useState(() => Date.now());
  const due = useRef(false);

  useEffect(() => {
    const refresh = () => {
      due.current = false;
      router.refresh();
      setLast(Date.now());
    };
    const id = setTimeout(() => {
      if (document.visibilityState === "visible") refresh();
      else due.current = true;
    }, idleRefreshDelay(Date.now(), last, wakeAt));
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      if (due.current || idleRefreshDelay(Date.now(), last, wakeAt) === 0) refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearTimeout(id);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [last, wakeAt, router]);

  return null;
}
