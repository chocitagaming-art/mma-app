"use client";

import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";

import { Pais } from "@/components/country-flag";
import { FighterHeadshot } from "@/components/fighter-headshot";
import { fighterDisplayName } from "@/lib/fighter-display-name";
import { shouldSearchFighter } from "@/lib/fighter-search";
import type { FighterSearchResult } from "@/lib/types";

type FighterSearchComboboxProps = {
  label: string;
  /** The corner it fills: paints its plate (red tally or blue). */
  corner: "red" | "blue";
  value: FighterSearchResult | null;
  onSelect: (fighter: FighterSearchResult | null) => void;
  excludeId?: number | null;
};

// One corner of /enfrentamiento's picker (final/enfrentamiento.html §1, `.pick__c`):
// the plate, the search box (§9 of the system) and its suggestions (`.sugg`).
export function FighterSearchCombobox({
  label,
  corner,
  value,
  onSelect,
  excludeId,
}: FighterSearchComboboxProps) {
  const [query, setQuery] = useState(value?.name ?? "");
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [fetchedResults, setFetchedResults] = useState<FighterSearchResult[]>([]);
  // Índice de la opción activa para navegación por teclado (-1 = ninguna).
  const [activeIndex, setActiveIndex] = useState(-1);
  const abortRef = useRef<AbortController | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const selectedName = value?.name ?? "";
  const trimmedQuery = query.trim();
  // s22: the name already chosen (from ?red=&blue= or a pick) is not a search.
  // Until 29-nov it was, and 300 ms after loading both lists opened on their own.
  const searching = shouldSearchFighter(query, selectedName);
  const results = searching
    ? fetchedResults.filter((fighter) => fighter.id !== excludeId)
    : [];

  // ids estables para wiring ARIA (label <-> combobox <-> listbox <-> options).
  const baseId = useId();
  const inputId = `${baseId}-input`;
  const listboxId = `${baseId}-listbox`;
  const optionId = (index: number) => `${baseId}-opt-${index}`;

  useEffect(() => {
    const handleClick = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };

    window.addEventListener("mousedown", handleClick);
    return () => window.removeEventListener("mousedown", handleClick);
  }, []);

  useEffect(() => {
    // Nothing to look for: an empty box (its state is cleared by onChange) or
    // the chosen fighter's own name.
    if (!searching) {
      return;
    }

    const timeoutId = window.setTimeout(async () => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      setLoading(true);

      try {
        const response = await fetch(
          `/api/fighters/search?q=${encodeURIComponent(trimmedQuery)}`,
          { signal: controller.signal },
        );

        if (!response.ok) {
          throw new Error("La búsqueda falló");
        }

        const data = (await response.json()) as FighterSearchResult[];
        setFetchedResults(data);
        setOpen(true);
        // Resultados nuevos: ninguna opción queda activa (evita punteros a
        // opciones que ya no existen).
        setActiveIndex(-1);
      } catch (error) {
        if (!(error instanceof DOMException && error.name === "AbortError")) {
          setFetchedResults([]);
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
  }, [searching, trimmedQuery]);

  const showEmpty = useMemo(
    () => searching && !loading && results.length === 0,
    [loading, searching, results.length],
  );

  const listboxVisible =
    searching && open && (results.length > 0 || loading || showEmpty);

  // Mantener visible la opción activa dentro del scroll del listbox.
  useEffect(() => {
    if (activeIndex < 0) return;
    const node = document.getElementById(optionId(activeIndex));
    node?.scrollIntoView({ block: "nearest" });
    // optionId depende solo de baseId (estable).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeIndex]);

  const selectFighter = (fighter: FighterSearchResult) => {
    onSelect(fighter);
    setQuery(fighter.name);
    setOpen(false);
    setActiveIndex(-1);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    // Si el listbox no muestra opciones navegables, solo ArrowDown lo abre.
    if (!listboxVisible || results.length === 0) {
      if (event.key === "ArrowDown" && results.length > 0) {
        event.preventDefault();
        setOpen(true);
        setActiveIndex(0);
      }
      return;
    }

    switch (event.key) {
      case "ArrowDown":
        event.preventDefault();
        setActiveIndex((index) => (index >= results.length - 1 ? 0 : index + 1));
        break;
      case "ArrowUp":
        event.preventDefault();
        setActiveIndex((index) => (index <= 0 ? results.length - 1 : index - 1));
        break;
      case "Home":
        event.preventDefault();
        setActiveIndex(0);
        break;
      case "End":
        event.preventDefault();
        setActiveIndex(results.length - 1);
        break;
      case "Enter":
        if (activeIndex >= 0 && activeIndex < results.length) {
          event.preventDefault();
          selectFighter(results[activeIndex]);
        }
        break;
      case "Escape":
        event.preventDefault();
        setOpen(false);
        setActiveIndex(-1);
        break;
      default:
        break;
    }
  };

  const cornerWord = corner === "red" ? "roja" : "azul";

  return (
    <div ref={rootRef} className="pick__c" data-corner={corner}>
      <label
        htmlFor={inputId}
        className={corner === "red" ? "plate plate--tally" : "plate plate--blue"}
      >
        {label}
      </label>
      <div className="search">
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
            value={selectedName || query}
            onChange={(event) => {
              const nextValue = event.target.value;
              setQuery(nextValue);
              if (value && nextValue !== value.name) {
                onSelect(null);
              }
              // Campo vacío: se limpia el estado del listbox aquí, en el handler,
              // en lugar de reaccionar con un efecto.
              if (!nextValue.trim()) {
                setFetchedResults([]);
                setOpen(false);
                setLoading(false);
                setActiveIndex(-1);
              }
            }}
            onFocus={() => {
              if (results.length) {
                setOpen(true);
              }
            }}
            onKeyDown={handleKeyDown}
            role="combobox"
            aria-expanded={listboxVisible}
            aria-controls={listboxId}
            aria-activedescendant={
              listboxVisible && activeIndex >= 0 ? optionId(activeIndex) : undefined
            }
            aria-autocomplete="list"
            aria-haspopup="listbox"
            placeholder="Buscar luchador…"
          />
          {value || query ? (
            <button
              type="button"
              className="pick__x"
              aria-label={`Quitar a la esquina ${cornerWord}`}
              onClick={() => {
                onSelect(null);
                setQuery("");
                setFetchedResults([]);
                setOpen(false);
                setLoading(false);
                setActiveIndex(-1);
                inputRef.current?.focus();
              }}
            >
              <svg className="ico" aria-hidden="true" viewBox="0 0 24 24">
                <path d="M6 6l12 12M18 6 6 18" />
              </svg>
            </button>
          ) : null}
        </div>
        <ul
          className="sugg"
          id={listboxId}
          role="listbox"
          aria-label={`Resultados de búsqueda para ${label}`}
          hidden={!listboxVisible}
        >
          {loading ? <li className="sugg__empty" role="option" aria-selected={false} aria-disabled="true">Buscando luchadores…</li> : null}
          {results.map((fighter, index) => (
            <li key={fighter.id} role="none">
              <button
                id={optionId(index)}
                role="option"
                aria-selected={index === activeIndex}
                type="button"
                tabIndex={-1}
                onMouseMove={() => setActiveIndex(index)}
                onClick={() => selectFighter(fighter)}
              >
                <span className="sg__who">
                  <FighterHeadshot
                    name={fighter.name}
                    headshotUrl={fighter.headshotUrl}
                    size="sm"
                    className="size-9 shrink-0"
                  />
                  {/* u-i6e: the two Bruno Silva, each with his weight class. The box
                      keeps the plain name once chosen (s22 compares with it). */}
                  <b>{fighterDisplayName(fighter.name, fighter.homonymWeightClass)}</b>
                </span>
                {/* banderas (6-dic): flag + country in Spanish */}
                <Pais nationality={fighter.nationality} size="s" fallback="Nacionalidad no disponible" />
              </button>
            </li>
          ))}
          {showEmpty ? <li className="sugg__empty" role="option" aria-selected={false} aria-disabled="true">No se encontraron luchadores</li> : null}
        </ul>
      </div>
    </div>
  );
}
