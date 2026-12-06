"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";

import { Pais } from "@/components/country-flag";
import { FighterHeadshot } from "@/components/fighter-headshot";
import { fighterDisplayName } from "@/lib/fighter-display-name";
import { countryOptionValue, countryOptions } from "@/lib/flags";
import { formatStance, formatWeightClass } from "@/lib/format";
import type { FighterSearchResult } from "@/lib/types";

type FightersFilterBarProps = {
  weightClasses: string[];
  stances: string[];
  nationalities: string[];
  current: {
    q: string;
    weightClass: string;
    stance: string;
    nationality: string;
    sort: string;
  };
};

// The filter console of /fighters in the Retransmisión design (s22,
// final/luchadores.html, form.fbar): the search box with its suggestions and
// four NATIVE <select>s (56 px, the look of the search box; the one with a value
// gets a 2 px ink line). Below 901 px the selects fold behind «Filtros y orden»,
// closed on arrival even with filters on (the button says how many).
//
// It is a GET form to /fighters with the same parameter names the page reads
// (q, weightClass, nationality, stance, sort): links that come in with them keep
// working, and Enter in the search box submits it even before hydration (it
// sends the selects' values too). The selects alone need JS: there is no submit
// button, and below 901 px «Filtros y orden» needs JS to open. With JS every
// change pushes the new URL (empty values dropped, page reset).
//
// The search box is a combobox (the mock-up's pattern): typing suggests fighters
// (photo and nationality) from /api/fighters/search; ↓/↑ walk the list
// (aria-activedescendant), Enter on one goes to its profile, Enter on none
// filters the roster by the text, Escape closes the list. The option IS the
// link (role="option" on the <a>, the <li> is role="none"): an <a> nested in a
// li[role=option] is axe's «nested-interactive» (WCAG 4.1.2).

const SORT_LABELS: [value: string, label: string][] = [
  ["relevance", "Relevancia"],
  ["name", "Nombre"],
  ["wins", "Victorias"],
  ["losses", "Derrotas"],
];

function Chevron() {
  return (
    <svg className="ico" aria-hidden="true" viewBox="0 0 24 24">
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

export function FightersFilterBar({ weightClasses, stances, nationalities, current }: FightersFilterBarProps) {
  const router = useRouter();
  const pathname = usePathname() ?? "/fighters";
  const uid = useId();
  const listId = `${uid}-sugg`;
  const optionId = (i: number) => `${uid}-opt-${i}`;

  function go(next: Partial<FightersFilterBarProps["current"]>) {
    const values = { ...current, ...next };
    const params = new URLSearchParams();
    if (values.q.trim()) params.set("q", values.q.trim());
    if (values.weightClass) params.set("weightClass", values.weightClass);
    if (values.stance) params.set("stance", values.stance);
    if (values.nationality) params.set("nationality", values.nationality);
    if (values.sort && values.sort !== "relevance") params.set("sort", values.sort);
    const qs = params.toString();
    router.push(`${pathname}${qs ? `?${qs}` : ""}`);
  }

  const [query, setQuery] = useState(current.q);
  // A new URL (a chip, «Restablecer filtros», the back button) brings its own
  // text: adjust the box while rendering, React's pattern for "reset on a prop".
  const [urlQuery, setUrlQuery] = useState(current.q);
  if (urlQuery !== current.q) {
    setUrlQuery(current.q);
    setQuery(current.q);
  }
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<FighterSearchResult[]>([]);
  const [active, setActive] = useState(-1);
  const abortRef = useRef<AbortController | null>(null);
  const searchRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const trimmedQuery = query.trim();

  // A click anywhere outside the search closes its list.
  useEffect(() => {
    const handleDown = (event: PointerEvent) => {
      if (!searchRef.current?.contains(event.target as Node)) setOpen(false);
    };
    window.addEventListener("pointerdown", handleDown);
    return () => window.removeEventListener("pointerdown", handleDown);
  }, []);

  // «/» anywhere on the page (the mock-up's kbd) jumps to the search box,
  // unless the visitor is already typing in a field or holds a modifier.
  useEffect(() => {
    const handleKey = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "/" || event.ctrlKey || event.metaKey || event.altKey || event.defaultPrevented) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, select, textarea, [contenteditable]:not([contenteditable='false'])")) return;
      event.preventDefault();
      inputRef.current?.focus();
    };
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, []);

  useEffect(() => {
    // An empty box has nothing to look for: the onChange handler clears the state.
    if (!trimmedQuery) return;
    const timeoutId = window.setTimeout(async () => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      setLoading(true);
      try {
        const response = await fetch(`/api/fighters/search?q=${encodeURIComponent(trimmedQuery)}`, {
          signal: controller.signal,
        });
        if (!response.ok) throw new Error("La búsqueda falló");
        const data = (await response.json()) as FighterSearchResult[];
        setResults(data);
        setActive(-1);
        // The text the page was opened with (?q=) is already the filter: its
        // suggestions wait until the visitor types (they would cover the roster).
        if (document.activeElement === inputRef.current) setOpen(true);
      } catch (error) {
        if (!(error instanceof DOMException && error.name === "AbortError")) setResults([]);
      } finally {
        setLoading(false);
      }
    }, 300);
    return () => {
      abortRef.current?.abort();
      window.clearTimeout(timeoutId);
    };
  }, [trimmedQuery]);

  const listShown = open && trimmedQuery.length > 0 && (results.length > 0 || !loading);

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" && results.length) {
      event.preventDefault();
      setOpen(true);
      setActive((i) => (i + 1) % results.length);
    } else if (event.key === "ArrowUp" && results.length) {
      event.preventDefault();
      setOpen(true);
      setActive((i) => (i <= 0 ? results.length - 1 : i - 1));
    } else if (event.key === "Enter") {
      event.preventDefault();
      setOpen(false);
      if (listShown && active >= 0 && results[active]) {
        router.push(`/fighters/${results[active].id}`);
      } else {
        go({ q: event.currentTarget.value });
      }
    } else if (event.key === "Escape" && listShown) {
      event.preventDefault();
      setOpen(false);
      setActive(-1);
    }
  }

  const [filtersOpen, setFiltersOpen] = useState(false);
  // banderas: each country once («USA» and «United States» are one), in Spanish; an old
  // link with the other spelling still marks its country (banderas review, 6-dic)
  const nationalityOptions = countryOptions(nationalities);
  const activeFilters =
    [current.weightClass, current.nationality, current.stance].filter(Boolean).length +
    (current.sort && current.sort !== "relevance" ? 1 : 0);

  const select = (
    id: string,
    name: keyof FightersFilterBarProps["current"],
    label: string,
    options: [value: string, label: string][],
    value: string,
    empty: string | null,
  ) => (
    <div className="fld">
      <label className="lbl" htmlFor={id}>
        {label}
      </label>
      <div className="fsel">
        <select
          id={id}
          name={name}
          value={value}
          className={value && value !== "relevance" ? "on" : undefined}
          onChange={(event) => go({ [name]: event.target.value })}
        >
          {empty !== null ? <option value="">{empty}</option> : null}
          {options.map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
        <Chevron />
      </div>
    </div>
  );

  return (
    <form
      className="fbar"
      role="search"
      aria-label="Filtrar la plantilla"
      action="/fighters"
      method="get"
      onSubmit={(event) => {
        event.preventDefault();
        go({ q: query });
      }}
    >
      <div className="fld search" ref={searchRef}>
        <label className="lbl" htmlFor="fighters-q">
          Buscar<span className="sr"> por nombre del luchador</span>
        </label>
        <div className="search__box">
          <svg className="ico" aria-hidden="true" viewBox="0 0 24 24">
            <circle cx="11" cy="11" r="6.5" />
            <path d="m20 20-4.2-4.2" />
          </svg>
          <input
            ref={inputRef}
            id="fighters-q"
            type="search"
            name="q"
            autoComplete="off"
            spellCheck={false}
            placeholder="Nombre del luchador"
            role="combobox"
            aria-expanded={listShown}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={listShown && active >= 0 ? optionId(active) : undefined}
            value={query}
            onChange={(event) => {
              const nextValue = event.target.value;
              setQuery(nextValue);
              setActive(-1);
              if (!nextValue.trim()) {
                setResults([]);
                setOpen(false);
                setLoading(false);
              } else if (results.length) {
                setOpen(true);
              }
            }}
            onFocus={() => {
              if (results.length && trimmedQuery) setOpen(true);
            }}
            onKeyDown={onKeyDown}
          />
          <kbd aria-hidden="true">/</kbd>
        </div>
        <ul className="sugg" id={listId} role="listbox" aria-label="Sugerencias" hidden={!listShown}>
          {results.map((fighter, i) => (
            <li key={fighter.id} role="none">
              <a
                id={optionId(i)}
                role="option"
                aria-selected={i === active}
                href={`/fighters/${fighter.id}`}
                tabIndex={-1}
                onClick={(event) => {
                  event.preventDefault();
                  setOpen(false);
                  router.push(`/fighters/${fighter.id}`);
                }}
              >
                <span className="sg__who">
                  <FighterHeadshot
                    name={fighter.name}
                    headshotUrl={fighter.headshotUrl}
                    size="sm"
                    className="size-9 shrink-0"
                  />
                  <b>{fighterDisplayName(fighter.name, fighter.homonymWeightClass)}</b>
                </span>
                {/* banderas (6-dic): flag + country in Spanish */}
                <Pais nationality={fighter.nationality} size="s" fallback="Nacionalidad no disponible" />
              </a>
            </li>
          ))}
          {!loading && results.length === 0 ? (
            <li className="sugg__empty" role="option" aria-selected={false} aria-disabled="true">
              Ningún luchador con ese nombre
            </li>
          ) : null}
        </ul>
      </div>
      <button
        type="button"
        className="ftoggle"
        aria-expanded={filtersOpen}
        aria-controls="fighters-filters"
        onClick={() => setFiltersOpen((value) => !value)}
      >
        <svg className="ico" aria-hidden="true" viewBox="0 0 24 24">
          <path d="M4 6.5h16M7 12h10M10 17.5h4" />
        </svg>
        Filtros y orden
        <small>
          {activeFilters ? `${activeFilters} ${activeFilters === 1 ? "activo" : "activos"}` : "Peso, país, guardia"}
        </small>
        <Chevron />
      </button>
      <div className="fpanel" id="fighters-filters" data-open={filtersOpen ? "true" : "false"}>
        {select(
          "filter-weight-class",
          "weightClass",
          "Categoría de peso",
          weightClasses.map((w) => [w, formatWeightClass(w)]),
          current.weightClass,
          "Todas",
        )}
        {select(
          "filter-nationality",
          "nationality",
          "Nacionalidad",
          nationalityOptions.map(({ value, label }) => [value, label]),
          countryOptionValue(current.nationality, nationalityOptions),
          "Todas",
        )}
        {select(
          "filter-stance",
          "stance",
          "Guardia",
          stances.map((s) => [s, formatStance(s)]),
          current.stance,
          "Todas",
        )}
        {select("filter-sort", "sort", "Ordenar por", SORT_LABELS, current.sort || "relevance", null)}
      </div>
    </form>
  );
}
