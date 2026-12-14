"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useState, type FormEvent } from "react";

import { formatDate } from "@/lib/format";
import type { GlobalSearchResults } from "@/lib/types";

// The 404's search box (glob-13): fighters AND veladas, from the home's own
// search (/api/search). The list is plain links under the box. Without JS, or
// if the search fails, it is the GET form to the roster it always was.
type Found = { q: string; hits: { href: string; name: string; kind: string }[] };

async function search(q: string, signal?: AbortSignal): Promise<Found> {
  const response = await fetch(`/api/search?q=${encodeURIComponent(q)}`, { signal });
  if (!response.ok) throw new Error(`search ${response.status}`);
  const { fighters, events } = (await response.json()) as GlobalSearchResults;
  return {
    q,
    hits: [
      ...fighters.map((f) => ({ href: `/fighters/${f.id}`, name: f.name, kind: "Luchador" })),
      ...events.map((e) => ({ href: `/eventos/${e.id}`, name: e.name, kind: e.when?.split(" ·")[0] ?? (e.eventDate ? formatDate(e.eventDate) : "Velada") })),
    ],
  };
}

export function NotFoundSearch() {
  const router = useRouter();
  const listId = useId();
  const [value, setValue] = useState("");
  const [found, setFound] = useState<Found | null>(null);
  const [closed, setClosed] = useState(false);
  const q = value.trim();

  useEffect(() => {
    if (q.length < 2) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      // A failed search takes the previous list away: it answers another word.
      search(q, controller.signal).then(setFound, () => {
        if (!controller.signal.aborted) setFound(null);
      });
    }, 300);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [q]);

  // Enter: to the roster with that search, as always; a word that names no
  // fighter but does name a velada («UFC 336») goes to the velada.
  async function submit(event: FormEvent<HTMLFormElement>) {
    if (!q) return;
    event.preventDefault();
    const { hits } = found?.q === q ? found : await search(q).catch(() => ({ hits: [] as Found["hits"] }));
    const onlyVeladas = hits.length > 0 && hits[0].href.startsWith("/eventos/");
    router.push(onlyVeladas ? hits[0].href : `/fighters?q=${encodeURIComponent(q)}`);
  }

  const list = !closed && q.length >= 2 && found ? found : null;

  return (
    <form
      className="search"
      role="search"
      action="/fighters"
      method="get"
      onSubmit={submit}
      onFocus={() => setClosed(false)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setClosed(true);
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") setClosed(true);
      }}
    >
      <label className="sr" htmlFor="est-q">
        Buscar un luchador o un evento
      </label>
      <div className="search__box">
        <svg className="ico" aria-hidden="true" viewBox="0 0 24 24">
          <circle cx="11" cy="11" r="7.5" />
          <path d="m20.5 20.5-4.2-4.2" />
        </svg>
        <input
          id="est-q"
          name="q"
          type="search"
          autoComplete="off"
          placeholder="Busca un luchador o un evento…"
          aria-controls={listId}
          value={value}
          onChange={(event) => {
            setValue(event.target.value);
            setClosed(false);
          }}
        />
      </div>
      <p className="sr" role="status">
        {list ? (list.hits.length === 1 ? "1 resultado" : `${list.hits.length} resultados`) : ""}
      </p>
      <div id={listId}>
        {list ? (
          list.hits.length > 0 ? (
            <ul className="sugg" aria-label="Resultados">
              {list.hits.map((hit) => (
                <li key={hit.href}>
                  <Link href={hit.href} prefetch={false}>
                    <b>{hit.name}</b>
                    <span>{hit.kind}</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="sugg sugg__empty">Nada con ese nombre. Prueba solo con el apellido.</p>
          )
        ) : null}
      </div>
    </form>
  );
}
