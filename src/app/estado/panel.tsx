import type { ReactNode } from "react";

import "@/app/estado/despacho.css";
import { AutoRefresco } from "@/app/estado/auto-refresco";
import { EnlacePanel } from "@/app/estado/enlace-panel";
import { FranjaAlarmas } from "@/app/estado/franja-alarmas";
import type { Alarmas } from "@/lib/estado/alarmas";
import type { Estado } from "@/lib/estado/consulta";
import { agruparPorDia } from "@/lib/estado/registro";
import type { Bloque, Comprobacion, Nivel } from "@/lib/estado/veredicto";
import { cn } from "@/lib/utils";

// [n-7] /estado CON EL DISEÑO NUEVO: opción 2 de despacho-estado.html,
// «Primero lo que falla». El dueño llega aquí para saber si tiene que hacer
// algo, así que debajo del veredicto va «Lo que hay que mirar»: SOLO las
// comprobaciones que no pasan, con su bloque y qué hacer. La fila roja y qué
// toca quedan en la primera pantalla del móvil sin desplazarse. Los cinco
// bloques siguen enteros debajo, plegados (`<details>`, sin JavaScript) con su
// piloto y «4 de 5 bien»; los que tienen algo mal salen abiertos.
//
// Paleta A (despacho.md): sin verde. Bien = blanco, ámbar = «mira», rojo = «actúa».

// El veredicto de arriba se lee ANTES que nada. Es la única pregunta que trae
// aquí al dueño: ¿tengo que hacer algo ahora mismo?
const VEREDICTO: Record<Nivel, { texto: string; sub: ReactNode; clase: string }> = {
  ok: { texto: "Todo en orden", sub: <><b>No hay nada que hacer.</b></>, clase: "" },
  aviso: {
    texto: "Conviene mirar",
    sub: <>Nada roto, pero <b>hay cosas a medias.</b></>,
    clase: "dp-ver--ojo",
  },
  mal: {
    texto: "Hay algo roto",
    sub: <>Mira las filas en rojo: <b>dicen qué hacer.</b></>,
    clase: "dp-ver--mal",
  },
};

const CLASE: Record<Nivel, string> = { ok: "", aviso: "aviso", mal: "mal" };

/**
 * Cada comprobación lleva su banda de esquina, ahora un paralelogramo: el color
 * es estructura (te lleva el ojo por la columna hasta el problema), y el valor
 * en cifras anchas y tabulares para que «14/14» y «9/14» no bailen.
 */
function Fila({ c, de }: { c: Comprobacion; de?: string }) {
  return (
    <li className={cn("dp-chk", CLASE[c.nivel])}>
      {de ? <span className="dp-chk__de">{de}</span> : null}
      <span className="dp-chk__t">{c.titulo}</span>
      <span className="dp-chk__v">{c.valor}</span>
      {c.detalle ? <span className="dp-chk__d">{c.detalle}</span> : null}
    </li>
  );
}

/** La línea plegada de un bloque: su piloto y «4 de 5 bien». */
function resumen(b: Bloque): { led: string; clase: string; texto: string } {
  const n = b.comprobaciones.length;
  const malos = b.comprobaciones.filter((c) => c.nivel === "mal").length;
  const avisos = b.comprobaciones.filter((c) => c.nivel === "aviso").length;
  const bien = n - malos - avisos;
  if (malos > 0) {
    const extra = avisos > 0 ? ` · ${avisos} ámbar` : "";
    return { led: "dp-led--mal", clase: "mal", texto: `${malos} ${malos === 1 ? "roja" : "rojas"}${extra} · ${bien} de ${n} bien` };
  }
  if (avisos > 0) return { led: "dp-led--ojo", clase: "ojo", texto: `${avisos} ámbar · ${bien} de ${n} bien` };
  return { led: "", clase: "", texto: `${n} de ${n} bien` };
}

function cuentaDelVeredicto(problemas: Comprobacion[]): string | null {
  if (problemas.length === 0) return null;
  const rojas = problemas.filter((c) => c.nivel === "mal").length;
  const ambar = problemas.length - rojas;
  const partes = [
    `${problemas.length} ${problemas.length === 1 ? "comprobación" : "comprobaciones"} sin pasar`,
    rojas > 0 ? `${rojas} ${rojas === 1 ? "roja" : "rojas"}` : null,
    ambar > 0 ? `${ambar} ámbar` : null,
  ];
  return partes.filter(Boolean).join(" · ");
}

/** «Consultado domingo 6-dic · 20:56 · 19:56Z», en hora de España. */
function consultado(iso: string): string {
  const d = new Date(iso);
  const z = { timeZone: "Europe/Madrid" } as const;
  const semana = d.toLocaleDateString("es-ES", { ...z, weekday: "long" });
  const dia = d.toLocaleDateString("es-ES", { ...z, day: "numeric" });
  const mes = d.toLocaleDateString("es-ES", { ...z, month: "short" }).replace(".", "");
  const hhmm = d.toLocaleTimeString("es-ES", { ...z, hour: "2-digit", minute: "2-digit" });
  return `Consultado ${semana} ${dia}-${mes} · ${hhmm} · ${iso.slice(11, 16)}Z`;
}

export function PanelEstado({ estado, clave, alarmas }: { estado: Estado; clave: string; alarmas?: Alarmas }) {
  const v = VEREDICTO[estado.nivel];
  const problemas = estado.bloques.flatMap((b) =>
    b.comprobaciones.filter((c) => c.nivel !== "ok").map((c) => ({ c, de: b.titulo })),
  );
  const cuenta = cuentaDelVeredicto(problemas.map((p) => p.c));
  const dias = agruparPorDia(estado.registro);

  return (
    <div className="air dp">
      <div className="dp-in">
        <div className="dp-chapa">
          <div className="dp-chapa__t">
            <span className="lbl">MMA Status · Administración</span>
            <h1 className="cond" style={{ margin: 0 }}>Estado del sistema</h1>
          </div>
          <div className="dp-chapa__r">
            {estado.veladaEnMarcha ? (
              <span className="plate plate--tally"><span className="dot dot--live" aria-hidden />En ventana</span>
            ) : (
              <span className="plate plate--line">Fuera de ventana</span>
            )}
            <AutoRefresco enVelada={estado.veladaEnMarcha} />
          </div>
        </div>

        {/* [sola-5] The GitHub alarms: their own strip, OUTSIDE the verdict (the guardian reads the verdict). */}
        {alarmas ? <FranjaAlarmas alarmas={alarmas} /> : null}

        <div className="dp-dos">
          <div className="dp-col-a">
            {/* EL VEREDICTO. Es la única pregunta que trae aquí a nadie: a un
                metro de distancia solo debería leerse esto. */}
            <section className={cn("dp-ver", v.clase)} aria-live="polite" data-nivel={estado.nivel}>
              <p className="dp-ver__w">
                {estado.nivel === "mal" ? <span className="dot" aria-hidden /> : null}
                {estado.nivel === "ok" ? (
                  <svg className="dp-chk-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12.5l5 5L20 6.5" /></svg>
                ) : null}
                {v.texto}
              </p>
              <p className="dp-ver__s">{v.sub}</p>
              {cuenta ? <p className="dp-cuenta">{cuenta}</p> : null}
            </section>

            {problemas.length > 0 ? (
              <section className="dp-mirar" aria-label="Lo que hay que mirar">
                <span className="lbl">Lo que hay que mirar</span>
                <ul className="dp-banda">
                  {problemas.map(({ c, de }) => <Fila key={`${de}-${c.titulo}`} c={c} de={de} />)}
                </ul>
              </section>
            ) : null}
          </div>

          <div className="dp-col-b dp-col-b--estado">
            <div className="dp-bqs">
              {estado.bloques.map((b) => {
                const r = resumen(b);
                return (
                  <details key={b.titulo} className="dp-bq" open={r.clase !== "" || undefined}>
                    <summary>
                      <span className={cn("dp-led", r.led)} aria-hidden />
                      <span>
                        <b>{b.titulo}</b>
                        {b.subtitulo ? <small>{b.subtitulo}</small> : null}
                      </span>
                      <span className={cn("c", r.clase)}>{r.texto}</span>
                    </summary>
                    <ul className="dp-banda">
                      {b.comprobaciones.map((c) => <Fila key={c.titulo} c={c} />)}
                    </ul>
                  </details>
                );
              })}
            </div>

            {/* EL REGISTRO. Durante una velada se mueve solo: el bucle escribe
                cada 20 s y el panel se refresca cada 15. Cada línea es una fila
                que alguien escribió de verdad en la base. [n-7] En hora de
                España y por días: antes era UTC sin fecha. */}
            {dias.length > 0 ? (
              <section className="dp-reg">
                <div className="dp-reg__h">
                  <h2>Lo último que ha pasado</h2>
                  <span className="lbl">
                    {estado.veladaEnMarcha ? (
                      <span className="dp-envivo"><span className="dot dot--live" aria-hidden />en directo · </span>
                    ) : null}
                    hora de España
                  </span>
                </div>
                {dias.map((d) => (
                  <div key={d.dia}>
                    <p className="dp-reg__dia">{d.dia}</p>
                    <ol>
                      {d.filas.map((a, i) => (
                        <li key={`${a.hora}-${i}`}>
                          <time>{a.hora}</time>
                          <span className="q">{a.quien}</span>
                          <span className="w">{a.que}</span>
                        </li>
                      ))}
                    </ol>
                  </div>
                ))}
              </section>
            ) : null}

            <EnlacePanel a="directo" clave={clave} />

            <p className="dp-medido">{consultado(estado.generadoUtc)}</p>
          </div>
        </div>
      </div>
    </div>
  );
}
