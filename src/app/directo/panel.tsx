import type { CSSProperties, ReactNode } from "react";

import "@/app/estado/despacho.css";
import { AutoRefresco } from "@/app/estado/auto-refresco";
import { EnlacePanel } from "@/app/estado/enlace-panel";
import {
  cartelSellado, duracion, FALTA, UMBRALES,
  type CombateNoche, type Directo, type NivelDirecto, type Pulso, type ZonaPulso,
} from "@/lib/directo/consulta";
import { cn } from "@/lib/utils";

// [n-7] EL CONTROL ROOM CON EL DISEÑO NUEVO: «Marcador + Pulso».
//
// El dueño eligió la opción 2 de despacho-directo.html (Marcador) con lo bueno
// de la 3 (Pulso). La combinación, columna a columna:
//
//   izquierda (lo que se lee desde el sofá)   derecha (los puestos)
//   ─────────────────────────────────────     ─────────────────────
//   el veredicto en una placa gigante         01 En antena
//   el parte: qué hacer                       02 La grabación
//   el marcador: ritmo · última · muestras    03 Resultados
//   EL PULSO de la última hora (ventana       la puerta a /estado
//     abierta): una barra por minuto, con     lo que este panel no ve
//     los huecos rotulados                    la hora de la medida
//   LA NOCHE: un cuadro por combate; con la
//     velada cerrada, encima de cada cuadro
//     la película de ese combate
//
// Del Pulso entra lo que el Marcador no dice: SI el contador parado es un
// hueco normal («entre combates», «esperando la decisión») o uno de verdad
// («sin muestras»), y cuánta película tiene cada combate al acabar. Se deja
// fuera su rejilla de ocho celdas: repetía las cifras del marcador y los
// puestos de la derecha.
//
// Paleta A (despacho.md): sin verde. Lo que va bien es la placa blanca, el
// ámbar es «mira» y el rojo «actúa». En el móvil va todo en una columna.

type Tono = "bien" | "ojo" | "mal" | "off";

const VEREDICTO: Record<NivelDirecto, { texto: string; sub: ReactNode; clase: string }> = {
  "sin-velada": {
    texto: "Sin velada",
    sub: <>No hay ningún evento cerca. <b>Nada que vigilar.</b></>,
    clase: "dp-ver--neutro",
  },
  esperando: {
    texto: "En espera",
    sub: <>La velada no ha empezado. <b>Aún no hay nada que grabar.</b></>,
    clase: "dp-ver--neutro",
  },
  grabando: {
    texto: "Grabando",
    sub: <>Está entrando dato con un asalto rodando. <b>No hay nada que hacer.</b></>,
    clase: "",
  },
  // 🪤 Los dos de abajo nacen de un fallo que cazó el dueño mirando su propia
  // web: el panel decía GRABANDO —«Está entrando dato»— trece horas después de
  // acabar la velada. La palabra grande tiene que ser cierta LEÍDA SOLA.
  pausa: {
    texto: "En pausa",
    sub: <>Nadie está peleando ahora. <b>El contador parado es lo normal aquí.</b></>,
    clase: "",
  },
  grabada: {
    texto: "Grabada",
    sub: <>La velada terminó y quedó grabada. Ya no entra dato, y no tiene que entrar. <b>Salió bien.</b></>,
    clase: "",
  },
  // La frase con la hora se compone en `subDelVeredicto` (necesita el dato).
  decision: {
    texto: "Esperando la decisión",
    sub: <>El último asalto acabó y ESPN aún no ha dado el resultado. <b>Es normal: no hay nada que hacer.</b></>,
    clase: "",
  },
  atencion: {
    texto: "Conviene mirar",
    sub: <>Entra dato, pero <b>no al ritmo que debería.</b></>,
    clase: "dp-ver--ojo",
  },
  perdiendose: {
    texto: "Se está perdiendo",
    sub: <>La velada corre y <b>no se está grabando.</b></>,
    clase: "dp-ver--mal",
  },
};

/** [b-ko-rojo] Lo que se espera de ESPN ahora: «la decisión» o «el resultado». */
function falta(d: Directo): string {
  return FALTA[d.decision?.espera ?? "decision"];
}

/** La palabra grande: tras un KO no hay jueces, así que no es «la decisión». */
function textoDelVeredicto(d: Directo): string {
  return d.nivel === "decision" ? `Esperando ${falta(d)}` : VEREDICTO[d.nivel].texto;
}

function subDelVeredicto(d: Directo): ReactNode {
  if (d.nivel === "decision" && d.decision?.espera === "resultado" && d.decision.finDelCombate && d.decision.desdeUtc) {
    return (
      <>
        ESPN dio el combate por acabado en el R{d.decision.asalto} a las {hora(d.decision.desdeUtc)} y aún no el
        resultado. <b>Es normal tras un KO o una sumisión.</b>
      </>
    );
  }
  // [b-ko-rojo rev] Un «End R» intermedio largo puede ser un KO o un descanso
  // que se alarga (7 de cada 10 pasan del minuto): la placa dice solo el hecho
  // y la explicación va una vez, en el parte de debajo.
  if (d.nivel === "decision" && d.decision?.espera === "resultado" && d.decision.desdeUtc) {
    return (
      <>
        El R{d.decision.asalto} acabó a las {hora(d.decision.desdeUtc)} y ESPN aún no ha dado ni el
        R{d.decision.asalto + 1} ni el resultado. <b>No es un fallo.</b>
      </>
    );
  }
  if (d.nivel === "decision" && d.decision?.desdeUtc) {
    return (
      <>
        El último asalto acabó a las {hora(d.decision.desdeUtc)} y ESPN aún no ha dado el resultado.{" "}
        <b>Es normal: no hay nada que hacer.</b>
      </>
    );
  }
  if (d.nivel === "atencion" && d.decision) {
    return (
      <>
        ESPN lleva más de {Math.floor(UMBRALES.ESPERA_DECISION_MAX_S / 60)} min sin dar {falta(d)}.{" "}
        <b>Conviene mirar ESPN.</b>
      </>
    );
  }
  return VEREDICTO[d.nivel].sub;
}

function cuenta(segundos: number | null): string {
  if (segundos == null) return "—";
  const s = Math.abs(segundos);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const cuerpo = h > 0 ? `${h} h ${m} min` : `${m} min`;
  return segundos >= 0 ? `faltan ${cuerpo}` : `empezó hace ${cuerpo}`;
}

/** «hace 10 s», «hace 4 min 46 s», «hace 18 h»: truncado, como `decidir()`. */
function desde(segundos: number | null): string {
  if (segundos == null) return "nunca";
  if (segundos < 90) return `hace ${segundos} s`;
  if (segundos < 5400) return `hace ${duracion(segundos)}`;
  return `hace ${Math.floor(segundos / 3600)} h`;
}

/**
 * La hora COMO LA PIENSA quien mira esto, que es la de Madrid y no UTC.
 * 🪤 La primera versión pintaba UTC a secas («21:00Z») y el dueño preguntó por
 * qué decía 21:00 si las preliminares son a las 23:00. Con la velada de otro
 * día (el domingo mirando la del sábado), lleva delante el día: «sáb 16:00».
 */
function hora(iso: string | null, ahoraIso?: string): string {
  if (!iso) return "—";
  const opciones = { timeZone: "Europe/Madrid" } as const;
  const hhmm = new Date(iso).toLocaleTimeString("es-ES", { ...opciones, hour: "2-digit", minute: "2-digit" });
  if (!ahoraIso) return hhmm;
  const dia = (x: string) => new Date(x).toLocaleDateString("es-ES", opciones);
  if (dia(iso) === dia(ahoraIso)) return hhmm;
  const semana = new Date(iso).toLocaleDateString("es-ES", { ...opciones, weekday: "short" }).replace(".", "");
  return `${semana} ${hhmm}`;
}

/**
 * El mismo instante en UTC, para la nota de al lado: GitHub Actions, los logs
 * de los runs y los crons hablan UTC, y cuando algo va mal hay que cruzarlas.
 */
function utc(iso: string | null): string {
  if (!iso) return "";
  return `${new Date(iso).toISOString().slice(11, 16)}Z`;
}

const LED: Record<Tono, string> = { bien: "", ojo: "dp-led--ojo", mal: "dp-led--mal", off: "dp-led--off" };
const VALOR: Record<Tono, string> = { bien: "", ojo: "ojo", mal: "mal", off: "off" };

function Fila({
  etiqueta, valor, nota, tono = "off", tonoValor, texto = false, notaDebajo = false,
}: {
  etiqueta: string; valor: string; nota?: string; tono?: Tono;
  /** El color de la cifra, si no es el del piloto (las filas de datos van en blanco). */
  tonoValor?: Tono; texto?: boolean;
  /** En el ordenador, la nota debajo del valor y no a su derecha (notas largas). */
  notaDebajo?: boolean;
}) {
  return (
    <li className={cn("dp-row", notaDebajo && "dp-row--txt")}>
      {/* El piloto de cada fila: de un vistazo se ve cuál está en rojo sin leer
          una sola palabra. */}
      <span className={cn("dp-led", LED[tono])} aria-hidden />
      <span className="dp-row__e">{etiqueta}</span>
      <span className={cn("dp-row__v", VALOR[tonoValor ?? (tono === "off" ? "bien" : tono)], texto && "txt")}>
        {valor}
      </span>
      {nota ? <span className="dp-row__n">{nota}</span> : null}
    </li>
  );
}

/**
 * Cada bloque es un PUESTO de la sala, con su chapa numerada. La numeración es
 * el orden en que se miran cuando algo va mal: qué hay en antena, si se está
 * grabando, y al final el resultado.
 */
function Puesto({ n, titulo, sub, children }: { n: string; titulo: string; sub: string; children: ReactNode }) {
  return (
    <section className="dp-puesto">
      <div className="dp-puesto__h">
        <span className="dp-puesto__n">{n}</span>
        <h2 className="dp-puesto__t">{titulo}</h2>
        <span className="dp-puesto__s">{sub}</span>
      </div>
      <ul className="dp-rows">{children}</ul>
    </section>
  );
}

function Cifra({ etiqueta, valor, unidad, pie, tono }: {
  etiqueta: string; valor: string; unidad?: string; pie: string; tono: Tono;
}) {
  return (
    <div className={cn("dp-fig", tono !== "bien" && tono)}>
      <span className="lbl">{etiqueta}</span>
      <span className="num">
        {valor}
        {unidad ? <small>{unidad}</small> : null}
      </span>
      <span className="dp-fig__u">{pie}</span>
    </div>
  );
}

/** La última escritura en la cifra grande: «10» s, «4» min, «18» h. Truncada. */
function ultimaEnCifra(segundos: number | null): [string, string] {
  if (segundos == null) return ["—", ""];
  if (segundos < 90) return [String(segundos), "s"];
  if (segundos < 5400) return [String(Math.floor(segundos / 60)), "min"];
  return [String(Math.floor(segundos / 3600)), "h"];
}

const CUADRO: Record<CombateNoche["estado"], string> = {
  fin: "dp-nd--fin", live: "dp-nd--live", wait: "dp-nd--wait", pend: "",
};

function textoDeLaNoche(noche: CombateNoche[], queFalta: string): string {
  const fin = noche.filter((c) => c.estado === "fin").length;
  const base = `${fin} de ${noche.length} terminados`;
  const espera = noche.find((c) => c.estado === "wait");
  if (espera) return `${base} · el ${espera.numero} esperando ${queFalta}`;
  const vivo = noche.find((c) => c.estado === "live");
  if (vivo) return `${base} · en curso el ${vivo.numero}`;
  return base;
}

/**
 * LA NOCHE: los combates en cuadros, en el orden en que se pelean. Dice en qué
 * combate va sin leer nombres. Con la velada cerrada lleva encima la película
 * de cada uno (lo que la opción «Pulso» enseñaba al terminar): un combate con
 * poca película salta a la vista, y el número de abajo ya dice cuál es.
 */
function LaNoche({ noche, conPelicula, queFalta }: { noche: CombateNoche[]; conPelicula: boolean; queFalta: string }) {
  const n = { "--n": String(noche.length) } as CSSProperties;
  const max = Math.max(1, ...noche.map((c) => c.muestras));
  const total = noche.reduce((s, c) => s + c.muestras, 0);
  return (
    <section className="dp-noche" aria-label="La noche, combate a combate">
      <div className="dp-noche__h">
        <b>La noche</b>
        <span>{textoDeLaNoche(noche, queFalta)}</span>
      </div>
      {conPelicula ? (
        <>
          <span className="lbl">La película · muestras por combate · {total} en total</span>
          <div className="dp-fbars" style={n}>
            {noche.map((c) => (
              <div
                key={c.fightId}
                className={c.muestras < 20 ? "poca" : undefined}
                style={{ "--h": `${Math.round((c.muestras / max) * 100)}%` } as CSSProperties}
                title={`${c.numero}. ${c.rojo ?? "?"} vs ${c.azul ?? "?"}: ${c.muestras} muestras`}
              >
                <span>{c.muestras}</span>
              </div>
            ))}
          </div>
        </>
      ) : null}
      <ol className="dp-track" style={n}>
        {noche.map((c) => (
          <li
            key={c.fightId}
            className={cn("dp-nd", CUADRO[c.estado])}
            title={`${c.numero}. ${c.rojo ?? "?"} vs ${c.azul ?? "?"}`}
          >
            <span>{c.numero}</span>
          </li>
        ))}
      </ol>
      <div className="dp-noche__k">
        <span><i className="k-fin" />terminado</span>
        <span><i className="k-live" />asalto rodando</span>
        <span><i className="k-wait" />esperando {queFalta}</span>
        <span><i className="k-pend" />por pelear</span>
      </div>
    </section>
  );
}

const ZONA = {
  entre: { clase: "", texto: "entre combates", clave: "" },
  decision: { clase: "dp-zona--ojo", texto: "esperando la decisión", clave: "ojo" },
  resultado: { clase: "dp-zona--ojo", texto: "esperando el resultado", clave: "ojo" },
  "sin-muestras": { clase: "dp-zona--mal", texto: "sin muestras", clave: "mal" },
} as const;

// [n-7 rev] Lo que mide cada rótulo en la pantalla (Saira 600 a .75rem en
// mayúsculas, medido en el navegador con su margen) y el pulso más estrecho
// del ordenador: a partir de 900 px de despacho el pulso va en la columna
// izquierda y mide ~392 px. Un rótulo va DENTRO de su hueco solo si cabe ahí;
// si no, se montaba sobre el del hueco de al lado («E ESPERANDO EL RESULTADO
// COMBATES», escena A a 1440) y se salía del recuadro.
const PULSO_MIN_PX = 390;
const ROTULO_PX: Record<ZonaPulso["tipo"], number> = {
  entre: 126,
  decision: 176,
  resultado: 189,
  "sin-muestras": 108,
};

/** ¿Cabe el rótulo dentro del hueco, aun en el pulso más estrecho del ordenador? */
export function rotuloCabe(z: ZonaPulso): boolean {
  return ((z.hasta - z.desde) / 60) * PULSO_MIN_PX >= ROTULO_PX[z.tipo];
}

/**
 * EL PULSO de la última hora: una barra por minuto. Los huecos llevan rótulo,
 * así que un contador parado se entiende sin leer el parte. En el móvil el
 * rótulo no cabe dentro de un hueco de 7 min (42 px) y va siempre en una
 * leyenda; en el ordenador, dentro del hueco si cabe (`rotuloCabe`) y, si no,
 * en la leyenda, que entonces también se ve.
 */
function ElPulso({ p, grabando }: { p: Pulso; grabando: boolean }) {
  const max = Math.max(4, ...p.barras);
  const pct = (m: number) => `${((m / 60) * 100).toFixed(2)}%`;
  const tipos = [...new Set(p.zonas.map((z) => z.tipo))];
  // Un tipo sale en la leyenda del ordenador si algún hueco suyo no lleva rótulo.
  const soloMovil = new Set(tipos.filter((t) => p.zonas.every((z) => z.tipo !== t || rotuloCabe(z))));
  return (
    <section className="dp-pulso" aria-label="El pulso de la última hora">
      <div className="dp-pulso__h">
        <b>El pulso · última hora</b>
        <span>muestras por minuto</span>
      </div>
      <div className="dp-bars">
        {p.zonas.map((z) => (
          <div
            key={`z${z.desde}`}
            className={cn("dp-zona", ZONA[z.tipo].clase)}
            style={{ left: pct(z.desde), width: pct(z.hasta - z.desde) }}
          >
            {rotuloCabe(z) ? <span>{ZONA[z.tipo].texto}</span> : null}
          </div>
        ))}
        {p.marcas.map((m) => (
          <span key={m.etiqueta} className="dp-seg" style={{ left: pct(m.min) }}>{m.etiqueta}</span>
        ))}
        {p.barras.map((n, i) =>
          n === 0 ? (
            <i key={i} className="z" />
          ) : (
            <i
              key={i}
              className={grabando && i >= 58 ? "now" : undefined}
              style={{ "--h": `${Math.round((n / max) * 100)}%` } as CSSProperties}
            />
          ),
        )}
      </div>
      <div className="dp-eje">
        <span>{utc(p.desdeUtc)}</span>
        <span>hace 30 min</span>
        <span>ahora · {utc(p.hastaUtc)}</span>
      </div>
      {tipos.length > 0 ? (
        <div className={cn("dp-pulso__k", soloMovil.size === tipos.length && "dp-pulso__k--movil")}>
          {tipos.map((t) => (
            <span key={t} className={cn(ZONA[t].clave, soloMovil.has(t) && "dp-k-movil") || undefined}>
              <i />
              {t === "entre" ? `hueco: ${ZONA[t].texto}` : ZONA[t].texto}
            </span>
          ))}
        </div>
      ) : null}
    </section>
  );
}

function AhoraMismo({ d }: { d: Directo }) {
  // [n-7] Con la velada cerrada no hay nada en curso. Antes enseñaba la última
  // fila viva que se tocó: el domingo, «Machado Garry vs Amosov · Final».
  if (d.terminada) {
    return <Fila etiqueta="Ahora mismo" valor="Nada en curso" nota="la velada terminó" texto />;
  }
  const c = d.enCurso;
  if (!c?.rojo) return <Fila etiqueta="Ahora mismo" valor="Nada en curso" texto />;

  const total = d.noche.length;
  const numero = c.numero != null && total > 0 ? `combate ${c.numero} de ${total} · ` : "";
  const rodando = c.estado === "in" && (c.asalto ?? 0) >= 1 && /^R\d/.test(c.detalle ?? "");
  const como = d.decision
    ? `fin del R${d.decision.asalto} · esperando ${falta(d)}`
    : rodando
      ? `R${c.asalto} · ${c.reloj ?? "--:--"}`
      : `${c.detalle ?? "—"} · as. ${c.asalto ?? "?"} · ${c.reloj ?? "--:--"}`;
  const tono: Tono = d.nivel === "grabando" ? "bien" : d.decision ? "ojo" : "off";
  return (
    <Fila
      etiqueta="Ahora mismo"
      valor={`${c.rojo} vs ${c.azul ?? "—"}`}
      nota={`${numero}${como}`}
      tono={tono}
      tonoValor="bien"
      texto
      notaDebajo
    />
  );
}

export function PanelDirecto({ d, clave }: { d: Directo; clave: string }) {
  const v = VEREDICTO[d.nivel];
  const g = d.grabacion;
  // 🪤 LOS TONOS SE APAGAN SI NADIE PELEA, y no es cosmético: entre combates
  // (y [n-7] esperando la decisión) el escritor no graba, así que estas cifras
  // se ponían en rojo once veces por velada mientras el veredicto decía que
  // todo iba bien. Los umbrales salen de `UMBRALES`: había dos copias del
  // mismo número y sólo se corregía una.
  const peleandoAhora = d.asaltoRodando && !d.decision;

  const tonoRitmo: Tono = !g ? "off"
    : g.ritmo5min > 0 && !d.decision ? "bien"
    : d.ventanaAbierta && peleandoAhora ? "mal" : "off";
  const tonoUltima: Tono = !g || !d.ventanaAbierta || !peleandoAhora ? "off"
    : g.silencioSegundos != null && g.silencioSegundos > UMBRALES.SILENCIO_MALO_S ? "mal"
    : g.silencioSegundos != null && g.silencioSegundos > UMBRALES.SILENCIO_RARO_S ? "ojo"
    : "bien";
  const tonoMuestras: Tono = !g ? "off"
    : g.muestras >= UMBRALES.MUESTRAS_EXITO ? "bien"
    : d.terminada ? (g.muestras >= UMBRALES.MUESTRAS_PERDIDA ? "ojo" : "mal")
    : g.muestras === 0 && d.ventanaAbierta && peleandoAhora ? "mal" : "off";
  const [ultimaValor, ultimaUnidad] = ultimaEnCifra(g?.silencioSegundos ?? null);
  const conPelicula = !d.ventanaAbierta && d.noche.some((c) => c.muestras > 0);

  const icono =
    d.nivel === "grabando" ? <span className="dot dot--live" aria-hidden />
    : d.nivel === "perdiendose" ? <span className="dot" aria-hidden />
    : d.nivel === "grabada" ? (
      <svg className="dp-chk-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12.5l5 5L20 6.5" /></svg>
    ) : null;

  return (
    <div className="air dp">
      <div className="dp-in">
        {/* LA CHAPA DE LA PUERTA. Esto no es una página del sitio: es un cuarto
            de máquinas al que se entra con llave. */}
        <div className="dp-chapa">
          <div className="dp-chapa__t">
            <span className="lbl">MMA Status · Realización</span>
            <h1 className="cond" style={{ margin: 0 }}>Control del directo</h1>
          </div>
          <div className="dp-chapa__r">
            {/* EL TALLY: la ventana del directo está abierta. Es lo ÚNICO de esta
                página que depende del reloj, y por eso no dice "todo bien": sólo
                dice "toca estar mirando". */}
            {d.ventanaAbierta ? (
              <span className="plate plate--tally"><span className="dot dot--live" aria-hidden />En ventana</span>
            ) : (
              <span className="plate plate--line">Fuera de ventana</span>
            )}
            <AutoRefresco enVelada={d.ventanaAbierta} />
          </div>
        </div>

        <div className="dp-dos">
          <div className="dp-col-a">
            {/* EL VEREDICTO. Se mira desde el sofá con el móvil: a un metro sólo
                debería leerse si hay que levantarse o no. */}
            <section className={cn("dp-ver", v.clase)} aria-live="polite" data-nivel={d.nivel}>
              <p className="dp-ver__w">{icono}{textoDelVeredicto(d)}</p>
              <p className="dp-ver__s">{subDelVeredicto(d)}</p>
            </section>

            {/* EL PARTE, justo debajo: es lo que dice qué hacer. */}
            {d.parte.length > 0 ? (
              <ul className="dp-parte">
                {d.parte.map((linea) => <li key={linea}>{linea}</li>)}
              </ul>
            ) : null}

            {g ? (
              <div className="dp-marc">
                {/* EL RITMO es la cifra que importa, no el total: un total que no
                    crece es un total muerto, y 200 muestras paradas parecen muchas. */}
                <Cifra etiqueta="Ritmo" valor={String(g.ritmo5min)} pie="muestras en 5 min" tono={tonoRitmo} />
                <Cifra
                  etiqueta="Última" valor={ultimaValor} unidad={ultimaUnidad}
                  pie="desde la última escritura" tono={tonoUltima}
                />
                <Cifra
                  etiqueta="Muestras" valor={String(g.muestras)}
                  pie={`${UMBRALES.MUESTRAS_EXITO}+ es una velada buena`} tono={tonoMuestras}
                />
              </div>
            ) : null}

            {d.pulso ? <ElPulso p={d.pulso} grabando={d.nivel === "grabando"} /> : null}
            {d.noche.length > 0 ? <LaNoche noche={d.noche} conPelicula={conPelicula} queFalta={falta(d)} /> : null}
          </div>

          <div className="dp-col-b">
            {d.evento ? (
              <Puesto n="01" titulo="En antena" sub="qué se está emitiendo">
                <Fila etiqueta="Evento" valor={d.evento.nombre} nota={`id ${d.evento.id}`} texto />
                <Fila
                  etiqueta="Primer combate"
                  valor={hora(d.evento.primerCombateUtc, d.generadoUtc)}
                  nota={`${utc(d.evento.primerCombateUtc)} · ${cuenta(d.evento.faltanSegundos)}`}
                />
                {/* [n-7] «Cartelera principal» y no «Estelar»: `start_time` es la
                    hora de la cartelera principal (19:00 en la 1105), no la del
                    combate estelar (Adesanya–Kopylov empezó a las 22:13). */}
                <Fila
                  etiqueta="Cartelera principal"
                  valor={hora(d.evento.estelarUtc, d.generadoUtc)}
                  nota={notaPrincipal(d.evento.estelarUtc, d.generadoUtc)}
                />
                <AhoraMismo d={d} />
              </Puesto>
            ) : null}

            {g ? (
              <Puesto n="02" titulo="La grabación" sub="lo único que prueba que se está grabando">
                <Fila
                  etiqueta="Ritmo" valor={`${g.ritmo5min} en 5 min`} tono={tonoRitmo} tonoValor={tonoRitmo}
                  nota={d.ventanaAbierta && !peleandoAhora ? "nadie peleando ahora" : undefined}
                />
                <Fila
                  etiqueta="Última escritura" valor={desde(g.silencioSegundos)} tono={tonoUltima}
                  tonoValor={tonoUltima}
                  nota={d.decision ? `esperando ${falta(d)}: el contador se para` : undefined}
                />
                <Fila
                  etiqueta="Muestras" valor={String(g.muestras)} tono={tonoMuestras}
                  tonoValor={tonoMuestras === "off" ? "bien" : tonoMuestras}
                  nota={`${UMBRALES.MUESTRAS_EXITO}+ es éxito`}
                />
                <Fila etiqueta="Peleas con película" valor={String(g.peleasConPelicula)} />
                <Fila etiqueta="Filas vivas" valor={String(g.filasVivas)} nota="lo que pinta /en-vivo" />
              </Puesto>
            ) : null}

            {d.resultados ? (
              <Puesto n="03" titulo="Resultados" sub="lo que ya está sellado">
                {/* 🪤 El tono sale de `cartelSellado` y no de un `===` a mano: un
                    empate o un no-contest tienen método y no ganador. El
                    denominador ya viene sin las canceladas (RESULTADOS_SQL).
                    [codex 7-dic] Y la cifra es la de `sellados`, contada combate
                    a combate: la misma que cierra la velada. */}
                <Fila
                  etiqueta="Combates sellados"
                  valor={`${d.resultados.sellados} / ${d.resultados.total}`}
                  nota={`${d.resultados.conMetodo} con método`}
                  tono={cartelSellado(d.resultados.total, d.resultados.sellados) ? "bien" : "off"}
                />
              </Puesto>
            ) : null}

            <EnlacePanel a="estado" clave={clave} />

            {/* Lo que este panel NO puede ver: la web sólo tiene DATABASE_URL,
                no habla con GitHub Actions. */}
            <p className="dp-pie">
              Esto mira <b>la base de datos</b>, no GitHub Actions: sabe decir si entra dato, pero no si el
              bucle sigue vivo. Para eso está el despacho de terminal (<code>Projects/despacho</code>), que ve
              los dos mundos. Y la franja roja de la portada <b>no prueba nada</b>: se enciende por reloj.
            </p>
            <p className="dp-medido">
              Medido {hora(d.generadoUtc)} · {utc(d.generadoUtc)}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

function notaPrincipal(iso: string | null, ahoraIso: string): string {
  if (!iso) return "";
  const faltan = Math.round((new Date(iso).getTime() - new Date(ahoraIso).getTime()) / 1000);
  return faltan > 0 ? `${utc(iso)} · ${cuenta(faltan)}` : utc(iso);
}
