import type { ReactNode } from "react";

import type { Alarmas, FilaAlarma, Frase } from "@/lib/estado/alarmas";
import { cn } from "@/lib/utils";

// [sola-5] The strip «Alarmas de GitHub», option B of
// ARCHIVO/planes/sola-5-alarmas-2026-12-19/maqueta-estado-b.html: full width,
// between the plate and the verdict. Red with a live dot when something is
// sounding, one quiet line when not, hollow when GitHub did not answer. It is
// drawn OUTSIDE the verdict on purpose (see lib/estado/alarmas.ts).

const Flecha = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M5 12h14M13 6l6 6-6 6" />
  </svg>
);

function Ir({ url, texto = "Ver en GitHub" }: { url: string; texto?: string }) {
  return (
    <a className="dp-ir" href={url} target="_blank" rel="noopener noreferrer">
      {texto}
      <Flecha />
    </a>
  );
}

function Fila({ f, ir }: { f: FilaAlarma; ir?: string }) {
  return (
    <li className={cn("dp-chk", f.nivel)}>
      <span className="dp-chk__t">{f.titulo}</span>
      <span className="dp-chk__v">{f.valor}</span>
      {f.detalle ? <span className="dp-chk__d">{f.detalle}</span> : null}
      <Ir url={f.url} texto={ir} />
    </li>
  );
}

const Linea = ({ f, clase }: { f: Frase; clase?: string }) => (
  <span>
    {f.antes}
    <b className={clase}>{f.fuerte}</b>
    {f.despues}
  </span>
);

export function FranjaAlarmas({ alarmas }: { alarmas: Alarmas }) {
  const cabecera = (placa: ReactNode) => (
    <div className="dp-al__h">
      <h2>Alarmas de GitHub</h2>
      {placa}
    </div>
  );

  if (alarmas.estado === "sin") {
    return (
      <section className="dp-al dp-al--sin" aria-label="Alarmas de GitHub">
        {cabecera(
          <span className="plate plate--line">No se pudo comprobar</span>,
        )}
        <ul className="dp-banda">
          <Fila
            f={{
              titulo: "GitHub no ha contestado",
              valor: "",
              detalle:
                "Esto NO quiere decir que no haya alarmas. El resto del panel sí está al día.",
              nivel: "off",
              url: alarmas.url,
            }}
            ir="Mirarlas en GitHub"
          />
        </ul>
      </section>
    );
  }

  const { abiertas, canario, historia, simulacro } = alarmas;
  const pie = (
    <div className="dp-al__pie">
      <Linea f={historia} />
      <Linea f={simulacro} clase={simulacro.ambar ? "ojo" : undefined} />
    </div>
  );

  if (abiertas.length === 0) {
    return (
      <section className="dp-al dp-al--calma" aria-label="Alarmas de GitHub">
        {cabecera(<span className="plate plate--line">Ninguna sonando</span>)}
        {canario ? (
          <ul className="dp-banda">
            <Fila f={canario} />
          </ul>
        ) : null}
        {pie}
      </section>
    );
  }

  const roja = abiertas.some((f) => f.nivel === "mal");
  return (
    <section
      className={cn("dp-al", !roja && "dp-al--ojo")}
      aria-label="Alarmas de GitHub"
    >
      {cabecera(
        <span className={cn("plate", roja ? "plate--tally" : "plate--ojo")}>
          {roja ? <span className="dot dot--live" aria-hidden /> : null}
          {abiertas.length} sonando
        </span>,
      )}
      <ul className="dp-banda">
        {abiertas.map((f) => (
          <Fila key={f.url} f={f} />
        ))}
        {canario ? <Fila f={canario} /> : null}
      </ul>
      {pie}
    </section>
  );
}
