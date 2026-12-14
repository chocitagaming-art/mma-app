"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";

import { formatDate } from "@/lib/format";
import { sedeEs } from "@/lib/sede";
import type { EventSearchResult } from "@/lib/types";

// «Ir a un evento» (FE7) in the Retransmisión design (s22, final/eventos.html,
// form.search): debounce + an abortable fetch to /api/eventos/search + an ARIA
// listbox walked with the keyboard; choosing an event goes straight to its card.
//
// i10 (29-nov), the iPhone: tapping a suggestion went nowhere. Safari does not
// focus a <button> on click, so the input's blur arrived with relatedTarget =
// null, the old onBlur read that as «focus left the box», closed the list and
// React unmounted the option BEFORE its click fired. Now:
//   · a pointer press inside the list is preventDefault-ed (the input keeps its
//     focus, there is no blur at all), and
//   · blur only closes when focus really went somewhere else (relatedTarget set
//     and outside: a Tab); a click outside closes through the mousedown below.
//   · the options are real links (<a href>): even a navigation the script
//     misses still lands on the event.

export function EventSearchCombobox() {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<EventSearchResult[]>([]);
  // The active option for the keyboard (-1 = none).
  const [activeIndex, setActiveIndex] = useState(-1);
  const abortRef = useRef<AbortController | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const trimmedQuery = query.trim();

  const baseId = useId();
  const inputId = `${baseId}-input`;
  const listboxId = `${baseId}-listbox`;
  const optionId = (index: number) => `${baseId}-opt-${index}`;

  useEffect(() => {
    const handleDown = (event: MouseEvent | TouchEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    window.addEventListener("mousedown", handleDown);
    window.addEventListener("touchstart", handleDown, { passive: true });
    return () => {
      window.removeEventListener("mousedown", handleDown);
      window.removeEventListener("touchstart", handleDown);
    };
  }, []);

  // «/» anywhere on the page jumps to the box (the mock-up's kbd).
  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target && (/^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) || target.isContentEditable)) return;
      event.preventDefault();
      inputRef.current?.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    // An empty box has nothing to look for; onChange clears the state.
    if (trimmedQuery.length < 1) return;

    const timeoutId = window.setTimeout(async () => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      setLoading(true);

      try {
        const response = await fetch(`/api/eventos/search?q=${encodeURIComponent(trimmedQuery)}`, {
          signal: controller.signal,
        });
        if (!response.ok) throw new Error("La búsqueda falló");
        const data = (await response.json()) as EventSearchResult[];
        setResults(data);
        setOpen(true);
        setActiveIndex(-1);
      } catch (error) {
        if (!(error instanceof DOMException && error.name === "AbortError")) {
          setResults([]);
          setOpen(true);
          setActiveIndex(-1);
        }
      } finally {
        setLoading(false);
      }
    }, 300);

    return () => {
      abortRef.current?.abort();
      window.clearTimeout(timeoutId);
    };
  }, [trimmedQuery]);

  const visibleResults = trimmedQuery.length < 1 ? [] : results;
  const showEmpty = trimmedQuery.length >= 1 && !loading && visibleResults.length === 0;
  const listboxVisible = open && (visibleResults.length > 0 || loading || showEmpty);

  useEffect(() => {
    if (activeIndex < 0) return;
    document.getElementById(optionId(activeIndex))?.scrollIntoView({ block: "nearest" });
    // optionId depends only on baseId (stable).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeIndex]);

  const go = (event: EventSearchResult) => {
    setOpen(false);
    setActiveIndex(-1);
    router.push(`/eventos/${event.id}`);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    // Escape first: it closes the list also when it is empty or loading.
    if (event.key === "Escape") {
      if (listboxVisible) {
        event.preventDefault();
        setOpen(false);
        setActiveIndex(-1);
      }
      return;
    }

    if (!listboxVisible || visibleResults.length === 0) {
      if (event.key === "ArrowDown" && visibleResults.length > 0) {
        event.preventDefault();
        setOpen(true);
        setActiveIndex(0);
      }
      return;
    }

    switch (event.key) {
      case "ArrowDown":
        event.preventDefault();
        setActiveIndex((index) => (index >= visibleResults.length - 1 ? 0 : index + 1));
        break;
      case "ArrowUp":
        event.preventDefault();
        setActiveIndex((index) => (index <= 0 ? visibleResults.length - 1 : index - 1));
        break;
      case "Home":
        event.preventDefault();
        setActiveIndex(0);
        break;
      case "End":
        event.preventDefault();
        setActiveIndex(visibleResults.length - 1);
        break;
      case "Enter":
        if (activeIndex >= 0 && activeIndex < visibleResults.length) {
          event.preventDefault();
          go(visibleResults[activeIndex]);
        }
        break;
      default:
        break;
    }
  };

  return (
    <div
      ref={rootRef}
      className="search"
      role="search"
      aria-label="Ir a un evento"
      onBlur={(event) => {
        // Only a real move of the focus (Tab) closes it here. Safari gives
        // relatedTarget = null on a tap: that is NOT «focus left» (i10).
        const next = event.relatedTarget as Node | null;
        if (next && !event.currentTarget.contains(next)) setOpen(false);
      }}
    >
      <label className="sr" htmlFor={inputId}>
        Ir a un evento
      </label>
      <div className="search__box">
        <svg className="ico" aria-hidden="true" viewBox="0 0 24 24">
          <circle cx="11" cy="11" r="6.5" />
          <path d="m20 20-4.2-4.2" />
        </svg>
        <input
          ref={inputRef}
          id={inputId}
          type="search"
          autoComplete="off"
          spellCheck={false}
          enterKeyHint="go"
          value={query}
          onChange={(event) => {
            const nextValue = event.target.value;
            setQuery(nextValue);
            setActiveIndex(-1);
            if (!nextValue.trim()) {
              setResults([]);
              setOpen(false);
              setLoading(false);
            }
          }}
          onFocus={() => {
            if (visibleResults.length) setOpen(true);
          }}
          onKeyDown={handleKeyDown}
          role="combobox"
          aria-expanded={listboxVisible}
          aria-controls={listboxId}
          aria-activedescendant={listboxVisible && activeIndex >= 0 ? optionId(activeIndex) : undefined}
          aria-autocomplete="list"
          aria-label="Buscar evento por nombre"
          placeholder="Ir a un evento: nombre, número o sede…"
        />
        <kbd aria-hidden="true">/</kbd>
      </div>
      <ul
        className="sugg"
        id={listboxId}
        role="listbox"
        aria-label="Resultados de búsqueda de eventos"
        hidden={!listboxVisible}
        // The input keeps its focus while a suggestion is pressed (i10).
        onMouseDown={(event) => event.preventDefault()}
      >
        {loading && visibleResults.length === 0 ? (
          <li className="sugg__empty" role="option" aria-selected={false} aria-disabled="true">
            Buscando eventos…
          </li>
        ) : null}
        {visibleResults.map((event, index) => (
          <li key={event.id} role="none">
            <a
              id={optionId(index)}
              role="option"
              aria-selected={index === activeIndex}
              href={`/eventos/${event.id}`}
              tabIndex={-1}
              onMouseMove={() => setActiveIndex(index)}
              onClick={(click) => {
                if (click.metaKey || click.ctrlKey || click.shiftKey || click.button !== 0) return;
                click.preventDefault();
                go(event);
              }}
            >
              <b>{event.name}</b>
              <span>
                {event.when ?? formatDate(event.eventDate)}
                {event.location ? ` · ${sedeEs(event.location)}` : ""}
              </span>
            </a>
          </li>
        ))}
        {showEmpty ? (
          <li className="sugg__empty" role="option" aria-selected={false} aria-disabled="true">
            Ningún evento con «{trimmedQuery}». Prueba con el apellido de un luchador o el número (335).
          </li>
        ) : null}
      </ul>
    </div>
  );
}
