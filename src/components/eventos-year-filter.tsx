"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";

type EventosYearFilterProps = {
  years: number[];
  current: number | null;
};

// FE7: the year filter of «Pasados» on /eventos, in the Retransmisión design
// (s22, final/eventos.html, .year select): a NATIVE <select> (48 px, the
// phone's own wheel), not the base-ui popup. Changing the year rewrites the
// search params with router.push and drops ?page (back to the first page).
export function EventosYearFilter({ years, current }: EventosYearFilterProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  function updateYear(value: string) {
    const next = new URLSearchParams(searchParams.toString());
    next.set("view", "pasados");
    if (!value) {
      next.delete("anio");
    } else {
      next.set("anio", value);
    }
    next.delete("page");
    router.push(`${pathname ?? "/eventos"}?${next.toString()}`);
  }

  return (
    <div className="year">
      <label htmlFor="filter-anio">Año</label>
      <select
        id="filter-anio"
        value={current != null ? String(current) : ""}
        onChange={(event) => updateYear(event.target.value)}
      >
        <option value="">Todos los años</option>
        {years.map((year) => (
          <option key={year} value={String(year)}>
            {year}
          </option>
        ))}
      </select>
    </div>
  );
}
