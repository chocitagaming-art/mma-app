import type { ReactNode } from "react";
import Link from "next/link";

import { ArrowIcon } from "@/components/broadcast/arrow-icon";
import { TIER_ALTA_MIN, TIER_MEDIA_MIN } from "@/lib/forecasts";

import { rico } from "./rico";

// [p-5] The drawings of /como-predecimos (option B of
// docs/ARCHIVO/planes/como-predecimos-2026-12-14/maqueta-cp-b.html). One code
// in all of them: red filled = the model, blue hatched = the bookmakers,
// outline = the rest. Server components, no motion. Figures: texto.ts says
// where each one comes from; the confidence rule is read from lib/forecasts.ts.
// Styles: como-predecimos.css.

const NBSP = " ";

export type Tono = "modelo" | "casas" | "resto" | "media" | "aprende";

export function Leyenda({ tono, children }: { tono: Tono; children: ReactNode }) {
  return (
    <span className="cp-ley">
      <span className={`cp-sw cp-sw--${tono}`} aria-hidden="true" />
      <span>{children}</span>
    </span>
  );
}

function Lamina({ titulo, pie, children }: { titulo?: string; pie?: string; children: ReactNode }) {
  return (
    <figure className="cp-fig">
      <div className="cp-card">
        {titulo ? <h3 className="cp-card__t">{rico(titulo)}</h3> : null}
        {children}
      </div>
      {pie ? <figcaption className="cp-cap">{pie}</figcaption> : null}
    </figure>
  );
}

/** 1 · 60 %: ten fights alike, six and four. */
export function DiezCombates() {
  return (
    <Lamina titulo="60 % se lee así: diez combates parecidos" pie="Cada octágono es un combate parecido.">
      <div className="cp-diez" role="img" aria-label="Diez combates: el favorito gana seis y pierde cuatro">
        {Array.from({ length: 10 }, (_, i) => (
          <span key={i} className={i < 6 ? "cp-oct cp-oct--si" : "cp-oct"}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <polygon points="8,2 16,2 22,8 22,16 16,22 8,22 2,16 2,8" />
            </svg>
          </span>
        ))}
        <span className="cp-diez__n cp-diez__n--si">
          <b>6</b>
          <span>gana el favorito</span>
        </span>
        <span className="cp-diez__n">
          <b>4</b>
          <span>gana el otro</span>
        </span>
      </div>
    </Lamina>
  );
}

// feature_engineering.py, the 20 columns in its own words: 3 + 5 + 5 + 7.
const GRUPOS: { nombre: string; datos: string[] }[] = [
  { nombre: "El físico", datos: ["Altura", "Alcance", "Edad"] },
  {
    nombre: "El golpeo",
    datos: [
      "Golpes significativos que conecta",
      "Golpes que recibe",
      "Precisión",
      "Defensa",
      "Veces que tumba al rival",
    ],
  },
  {
    nombre: "La lucha",
    datos: ["Derribos que consigue", "Derribos que recibe", "Precisión", "Defensa", "Tiempo que controla al rival"],
  },
  {
    nombre: "La trayectoria",
    datos: [
      "Peleas previas",
      "Asaltos previos",
      "Victorias en las últimas 5",
      "% de victorias por KO",
      "Días desde su última pelea",
      "Puesto en la clasificación",
      "Lo buenos que eran sus rivales",
    ],
  },
];

/** 2 · The twenty comparisons, one chip each, in their four groups. */
export function Comparaciones() {
  return (
    <Lamina pie="Golpes y derribos, por pelea. Ninguna de las comparaciones es una cuota de las casas.">
      <p className="cp-k">A−B = lo de uno menos lo del otro · por eso da igual en qué esquina esté cada uno</p>
      <div className="cp-grupos">
        {GRUPOS.map((g) => (
          <div key={g.nombre}>
            <h3 className="cp-grupos__t">{g.nombre}</h3>
            <ul>
              {g.datos.map((d) => (
                <li key={d} className="cp-dif">
                  <i aria-hidden="true">A−B</i>
                  {d}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </Lamina>
  );
}

function NoEntra({ que, porque, casas = false }: { que: string; porque: string; casas?: boolean }) {
  return (
    <li>
      <span className={casas ? "cp-caja cp-caja--casas cp-hb" : "cp-caja cp-caja--fuera"}>
        {casas ? <span className="cp-hb__w">{que}</span> : que}
      </span>
      <span className="cp-corte" aria-hidden="true" />
      <span className="cp-motivo">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M5 5l14 14M19 5L5 19" />
        </svg>
        {porque}
      </span>
    </li>
  );
}

/** 4 · What goes in and what stays out. */
export function QueEntra() {
  return (
    <Lamina titulo="Qué entra y qué no" pie="Azul rayado = las casas: la otra opinión, nunca un dato del modelo.">
      <ul className="cp-entra">
        <li>
          <span className="cp-caja">Estadísticas UFC de nuestra base</span>
          <span className="cp-flecha" aria-hidden="true" />
          <span className="cp-modelo">
            <span className="sr">entran en el </span>Modelo
          </span>
        </li>
        <NoEntra casas que="Cuotas de las casas" porque="Nunca entran" />
        <NoEntra que="Peleas antes de la UFC" porque="Están en la base; no las lee" />
        <NoEntra que="Lesiones, peso, cambios de rival" porque="No está en las estadísticas" />
      </ul>
    </Lamina>
  );
}

// The scale goes from 50 to 100 %, so one point is 2 % of its width. A tier
// changes at the half point (the page shows whole percentages): 55,5 and 64,5.
const enEscala = (pct: number) => `${(pct - 50) * 2}%`;
const CORTE_MEDIA = enEscala(TIER_MEDIA_MIN - 0.5);
const CORTE_ALTA = enEscala(TIER_ALTA_MIN - 0.5);

/** 5 · The confidence rule (lib/forecasts.ts, confidenceTier). */
export function ReglaConfianza() {
  return (
    <Lamina
      titulo="La regla de la confianza"
      pie="Un combate con pocos datos nunca pasa de confianza media, aunque su porcentaje sea alto."
    >
      <p className="cp-k">{rico("Porcentaje del favorito, de 50 a 100 %")}</p>
      <div
        className="cp-regla"
        role="img"
        aria-label={`Pareja hasta el ${TIER_MEDIA_MIN - 1} por ciento, media del ${TIER_MEDIA_MIN} al ${TIER_ALTA_MIN - 1}, alta desde el ${TIER_ALTA_MIN}. Con pocos datos, nunca pasa de media.`}
      >
        <span className="cp-regla__tope" style={{ left: CORTE_ALTA }}>
          <span>← Tope con pocos datos</span>
        </span>
        <span className="cp-regla__b">
          <i className="cp-regla__p" style={{ width: CORTE_MEDIA }} />
          <i className="cp-regla__m" style={{ left: CORTE_MEDIA, right: `calc(100% - ${CORTE_ALTA})` }} />
          <i className="cp-regla__a" style={{ left: CORTE_ALTA }}>
            Alta
          </i>
        </span>
        <span className="cp-ejes">
          <span style={{ left: 0 }}>50</span>
          {[TIER_MEDIA_MIN - 1, TIER_ALTA_MIN, 75, 85].map((n) => (
            <span key={n} className="cp-ejes__m" style={{ left: enEscala(n) }}>
              {n}
            </span>
          ))}
          <span style={{ right: 0 }}>100{NBSP}%</span>
        </span>
      </div>
      <p className="cp-leys">
        <Leyenda tono="resto">
          <b>Pareja</b> {TIER_MEDIA_MIN - 1}
          {NBSP}% o menos
        </Leyenda>
        <Leyenda tono="media">
          <b>Media</b> del {TIER_MEDIA_MIN} al {TIER_ALTA_MIN - 1}
          {NBSP}%
        </Leyenda>
        <Leyenda tono="modelo">
          <b>Alta</b> a partir del {TIER_ALTA_MIN}
          {NBSP}%
        </Leyenda>
      </p>
    </Lamina>
  );
}

/** 6 · The seal and the three moments: saved, fought, measured. */
export function Sello() {
  return (
    <Lamina>
      <div className="cp-sello">
        <svg viewBox="0 0 200 200" role="img" aria-label="Sello: guardado antes de la velada">
          <defs>
            <path id="cp-sello-arco" d="M100 100 m-74 0 a74 74 0 1 1 148 0 a74 74 0 1 1 -148 0" />
          </defs>
          <circle cx="100" cy="100" r="94" className="cp-sello__l" strokeWidth="3" />
          <circle cx="100" cy="100" r="60" className="cp-sello__l" strokeWidth="1.5" />
          <text>
            {/* The text fills exactly the circle (2π · 74), whatever the font's width. */}
            <textPath href="#cp-sello-arco" textLength="458" lengthAdjust="spacing">
              GUARDADO · ANTES DE LA VELADA · MMA STATUS ·
            </textPath>
          </text>
          <rect x="78" y="95" width="44" height="34" className="cp-sello__f" />
          <path d="M86 95v-10a14 14 0 0 1 28 0v10" className="cp-sello__a" />
          <circle cx="100" cy="109" r="4" className="cp-sello__h" />
          <rect x="98" y="110" width="4" height="9" className="cp-sello__h" />
        </svg>
        <ol className="cp-pasos">
          <li className="is-antes">
            <h3>Antes de la velada</h3>
            <p>Se guarda, combate a combate:</p>
            <p className="cp-pasos__c">
              <Leyenda tono="modelo">Cifra del modelo</Leyenda>
              <Leyenda tono="casas">Cifra de las casas</Leyenda>
            </p>
          </li>
          <li>
            <h3>La velada</h3>
          </li>
          <li>
            <h3>Después se mide</h3>
            <p>Contra lo guardado (sección 7)</p>
          </li>
        </ol>
      </div>
    </Lamina>
  );
}

/** 7 · What counts and what does not. */
export function QueCuenta() {
  return (
    <Lamina titulo="Qué cuenta y qué no">
      <div className="cp-cuenta">
        <div className="cp-cuenta__d">
          <h4 className="cp-k">Dentro del total</h4>
          <ul>
            <li>
              <i className="cp-marca cp-marca--si" aria-hidden="true">
                ✓
              </i>
              Ganó el favorito: acierto
            </li>
            <li>
              <i className="cp-marca cp-marca--no" aria-hidden="true">
                ✕
              </i>
              Perdió: fallo
            </li>
            <li>
              <i className="cp-marca cp-marca--par" aria-hidden="true">
                50
              </i>
              A la par: cuenta, nunca como acierto
            </li>
          </ul>
        </div>
        <div className="cp-cuenta__f">
          <h4 className="cp-k">Fuera</h4>
          <ul>
            <li>
              <i className="cp-marca cp-marca--fuera" aria-hidden="true">
                =
              </i>
              Empate o sin resultado
            </li>
          </ul>
        </div>
      </div>
    </Lamina>
  );
}

/** 8 · The two figures, from different fights, and where to see both on the same ones. */
export function DosOpiniones() {
  return (
    <Lamina titulo="Dos opiniones independientes">
      <div className="cp-dos">
        <div className="cp-dos__m">
          <h4>El modelo</h4>
          <p className="cp-dos__n">{rico("62,9 %")}</p>
          <p>Acierto en sus 1.059 combates de prueba (jul 2023 – jun 2026)</p>
        </div>
        <p className="cp-dos__ne">
          <b aria-hidden="true">≠</b>
          <span>
            otros <br />
            combates
          </span>
        </p>
        <div className="cp-dos__c">
          <span className="cp-hb" aria-hidden="true" />
          <h4>Las casas</h4>
          <p className="cp-dos__n">{rico("65-68 %")}</p>
          <p>Lo que se suele citar para sus favoritos en la UFC: una cifra general</p>
        </div>
      </div>
      <Link className="cp-ver" href="/eventos" prefetch={false}>
        <span>
          <span className="cp-k">Los dos, sobre los mismos combates</span>
          <span className="cp-ver__t">Debajo de los pronósticos de cada velada guardada</span>
        </span>
        <span className="cp-ver__a">
          Ver eventos
          <ArrowIcon />
        </span>
      </Link>
    </Lamina>
  );
}

// model_metrics.md: the three sets, each block as wide as its fights.
const MONTONES = [
  { n: 3386, t: "3.386", tono: "aprende", que: "Aprende" },
  { n: 847, t: "847", tono: "resto", que: "Se ajusta" },
  { n: 1059, t: "1.059", tono: "modelo", que: "Se prueba" },
] as const;

/** «Para los curiosos»: the fights it learned, was adjusted and was tested with. */
export function TresMontones() {
  return (
    <>
      <div
        className="cp-montones"
        role="img"
        aria-label="3.386 combates para aprender, 847 para ajustar y 1.059 para probar"
      >
        {MONTONES.map((m) => (
          <span key={m.que} className={`cp-montones__${m.tono}`} style={{ flexGrow: m.n }}>
            {m.t}
          </span>
        ))}
      </div>
      <p className="cp-leys cp-leys--s">
        {MONTONES.map((m) => (
          <Leyenda key={m.que} tono={m.tono}>
            {m.que}
          </Leyenda>
        ))}
      </p>
    </>
  );
}

const BRIER = 0.2266;
const BRIER_AZAR = 0.25;

/** «Para los curiosos»: where the model's Brier falls between 0 and 0,25. */
export function EscalaBrier() {
  const at = `${((BRIER / BRIER_AZAR) * 100).toFixed(2)}%`;
  return (
    <div
      className="cp-brier"
      role="img"
      aria-label="Escala del Brier de 0, perfecto, a 0,25, decir siempre 50 por ciento. El modelo está en 0,2266."
    >
      <span className="cp-brier__t">Modelo 0,2266</span>
      <span className="cp-brier__b">
        <i style={{ left: at }} />
      </span>
      <span className="cp-ejes">
        <span style={{ left: 0 }}>0</span>
        <span className="cp-ejes__m" style={{ left: "40%" }}>
          0,10
        </span>
        <span className="cp-ejes__m" style={{ left: "80%" }}>
          0,20
        </span>
        <span style={{ right: 0 }}>0,25</span>
      </span>
      <span className="cp-brier__l">
        <b>0 = perfecto</b>
        <b>0,25 = decir siempre 50{NBSP}%</b>
      </span>
    </div>
  );
}
