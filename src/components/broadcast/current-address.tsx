"use client";

import { useSyncExternalStore } from "react";

// The address the visitor typed, shown by the 404 ONLY in the browser. The
// server HTML must not depend on it: the proxy hides /estado and /api/estado by
// rewriting them to an invented route, and routes.spec compares the 404 they get
// against a real invented URL (status, headers and BODY SIZE). A path printed on
// the server would make those bodies differ, so the server says «Esta dirección».
const subscribe = () => () => {};
const getPath = () => window.location.pathname;
const getServerPath = () => null;

function usePath(): string | null {
  return useSyncExternalStore(subscribe, getPath, getServerPath);
}

/** «La dirección <b>/x</b>» in the browser, «Esta dirección» on the server. */
export function CurrentAddress() {
  const path = usePath();
  return path ? (
    <>
      La dirección <b>{path}</b>
    </>
  ) : (
    <>Esta dirección</>
  );
}

/** The monitor caption: «mmastatus.app/x». */
export function CurrentUrl() {
  const path = usePath();
  return <>mmastatus.app{path ?? ""}</>;
}
