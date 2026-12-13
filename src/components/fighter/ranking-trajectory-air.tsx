"use client";

import {
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
} from "react";

import { HeadlineSegs } from "@/components/broadcast/titular";
import { FocoCifra } from "@/components/fighter/foco-cifra";
import type { HeadSeg } from "@/lib/headline-segs";
import type { ChartGeometry, ChartLayout, RankTab } from "@/lib/ranking-chart";

// «Trayectoria de ranking» of the fighter page in the Retransmisión design
// (d-13b, final/ficha.html §6; CSS in app/ficha-ranking.css). Everything it
// shows (headline, chart, milestones) comes laid out from the server
// (lib/ranking-chart.ts): this component only switches the tab, shows the
// tooltip (pointer, touch or keyboard) and plays the entrance ONCE, when the
// chart first enters the screen. At rest the chart is fully drawn (the server
// HTML, no JavaScript, printing, reduced motion): the entrance is a bonus.
//
// d-7 «A + C»: the headline opens a «banda foco» (FocoCifra) with the tab's
// figure (tab.focus: «#3» red, «C» gold), inside the aria-live zone so a tab
// change announces the new words. With a figure the words go in plain ink
// (the mock-up) and the big figure is aria-hidden: the sentence already says
// the number, so a screen reader hears it once. Without one («Fue campeón
// hasta…») the words keep their own gold.

/** The headline as one plain sentence (the figure already stands big beside it). */
function plainText(segs: HeadSeg[]): string {
  return segs.map((x) => (typeof x === "string" ? x : x.b)).join("");
}

/** «(15 may 2021)» and «n.º 1» never break across two lines. */
function keepTogether(text: string): string {
  return text.replace(/\([^)]*\)|n\.º \d+/gi, (m) => m.replace(/ /g, "\u00a0"));
}

type Tip = { i: number; layout: ChartLayout; keyboard: boolean };

function ChartSvg({ geo, layout, tip }: { geo: ChartGeometry; layout: ChartLayout; tip: Tip | null }) {
  const { plot, end } = geo;
  const hv = tip && tip.layout === layout ? geo.points[tip.i] : null;
  return (
    <svg
      viewBox={`0 0 ${geo.w} ${geo.h}`}
      className={`chart__svg chart__svg--${layout}`}
      aria-hidden="true"
      focusable="false"
    >
      <g className="grid">
        {geo.yTicks.map((t) => (
          <g key={`y${t.label}`}>
            <line x1={plot.left} x2={plot.right} y1={t.y} y2={t.y} />
            <text className="ax" x={plot.left - 10} y={t.y + 4} textAnchor="end">
              {t.label}
            </text>
          </g>
        ))}
        {geo.xTicks.map((t) => (
          <g key={`x${t.x}`}>
            <line className="yr" x1={t.x} x2={t.x} y1={plot.top} y2={plot.bottom} />
            <text className="ax" x={t.x + 4} y={plot.bottom + 20}>
              {t.label}
            </text>
          </g>
        ))}
      </g>
      {geo.champY != null ? (
        <rect className="band-c" x={plot.left} width={plot.right - plot.left} y={geo.champY - 10} height={20} />
      ) : null}
      <g className="lns" style={{ transformOrigin: `${plot.left}px 0` }}>
        {geo.gaps ? <path className="ln ln--gap" d={geo.gaps} /> : null}
        <path className="ln" d={geo.line} />
        {geo.champ ? <path className="ln ln--champ" d={geo.champ} /> : null}
      </g>
      {/* all the guides under all the markers: two milestones of the same date are stacked */}
      {geo.marks.map((m, i) => (
        <line
          key={m.n}
          className="guide"
          style={{ "--d": `${450 + i * 60}ms` } as CSSProperties}
          x1={m.x}
          x2={m.x}
          y1={m.y}
          y2={m.cy > m.y ? m.cy - 11 : m.cy + 11}
        />
      ))}
      {geo.marks.map((m, i) => (
        <g key={m.n} className={m.belt ? "mk mk--belt" : "mk"} style={{ "--d": `${450 + i * 60}ms` } as CSSProperties}>
          <rect x={m.cx - 11} y={m.cy - 11} width={22} height={22} />
          <text x={m.cx} y={m.cy}>
            {m.n}
          </text>
        </g>
      ))}
      <g className={end.current ? "now" : "now now--out"}>
        {end.current ? (
          <rect
            className="p"
            x={end.x - 5}
            y={end.y - 5}
            width={10}
            height={10}
            transform={`rotate(45 ${end.x} ${end.y})`}
          />
        ) : null}
        <rect
          className="c"
          x={end.x - 5}
          y={end.y - 5}
          width={10}
          height={10}
          transform={`rotate(45 ${end.x} ${end.y})`}
        />
        <text x={end.tx} y={end.ty}>
          {end.label}
        </text>
      </g>
      {hv ? <line className="guide hv" x1={hv.x} x2={hv.x} y1={plot.top} y2={plot.bottom} /> : null}
    </svg>
  );
}

/** The layout the browser is showing (CSS swaps them at 600 px). */
function shownLayout(box: HTMLElement): ChartLayout {
  const narrow = box.querySelector<SVGSVGElement>(".chart__svg--narrow");
  return narrow && narrow.getClientRects().length > 0 ? "narrow" : "wide";
}

function nearest(geo: ChartGeometry, x: number): number {
  let best = 0;
  for (let i = 1; i < geo.points.length; i++) {
    if (Math.abs(geo.points[i].x - x) < Math.abs(geo.points[best].x - x)) best = i;
  }
  return best;
}

export function RankingTrajectoryAir({ tabs }: { tabs: RankTab[] }) {
  const uid = useId();
  const [sel, setSel] = useState(0);
  const [tip, setTip] = useState<Tip | null>(null);
  const [seen, setSeen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  // The entrance: once, when the section first touches the screen, never
  // with reduced motion. Until then (and without JS) the chart is complete.
  useEffect(() => {
    const el = root.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setSeen(true);
          io.disconnect();
        }
      },
      { threshold: 0.25 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  if (tabs.length === 0) return null;
  const tab = tabs[Math.min(sel, tabs.length - 1)];
  const multi = tabs.length > 1;
  const geoOf = (layout: ChartLayout) => (layout === "wide" ? tab.wide : tab.narrow);

  const choose = (i: number) => {
    setSel(i);
    setTip(null);
  };
  const onTabKey = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    const n = tabs.length;
    const to =
      e.key === "ArrowRight" ? (i + 1) % n : e.key === "ArrowLeft" ? (i - 1 + n) % n : e.key === "Home" ? 0 : e.key === "End" ? n - 1 : -1;
    if (to < 0) return;
    e.preventDefault();
    choose(to);
    tabRefs.current[to]?.focus();
  };

  const onPointer = (e: PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget;
    const layout = shownLayout(box);
    const svg = box.querySelector<SVGSVGElement>(`.chart__svg--${layout}`);
    if (!svg) return;
    const r = svg.getBoundingClientRect();
    if (r.width === 0) return;
    const geo = geoOf(layout);
    setTip({ i: nearest(geo, ((e.clientX - r.left) / r.width) * geo.w), layout, keyboard: false });
  };
  const onChartKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const layout = tip?.layout ?? shownLayout(e.currentTarget);
    const last = geoOf(layout).points.length - 1;
    const at = tip?.i ?? last;
    const to =
      e.key === "ArrowRight"
        ? Math.min(last, at + 1)
        : e.key === "ArrowLeft"
          ? Math.max(0, at - 1)
          : e.key === "Home"
            ? 0
            : e.key === "End"
              ? last
              : null;
    if (e.key === "Escape") {
      setTip(null);
      return;
    }
    if (to == null) return;
    e.preventDefault();
    setTip({ i: to, layout, keyboard: true });
  };

  const tipGeo = tip ? geoOf(tip.layout) : null;
  const tipPoint = tip && tipGeo ? tipGeo.points[tip.i] : null;
  const tipSide = tipPoint && tipGeo ? (tipPoint.x / tipGeo.w < 0.2 ? " tip--l" : tipPoint.x / tipGeo.w > 0.8 ? " tip--r" : "") : "";

  return (
    <div ref={root} className={seen ? "rk in" : "rk"}>
      <div className="rk__foco" aria-live="polite">
        <FocoCifra
          figure={tab.focus ? <span aria-hidden="true">{tab.focus.figure}</span> : undefined}
          tone={tab.focus?.tone ?? (tab.headline.segs.some((x) => typeof x !== "string" && x.tone === "belt") ? "belt" : "plain")}
          title={
            <>
              {tab.focus ? plainText(tab.headline.segs) : <HeadlineSegs segs={tab.headline.segs} />}
              {tab.headline.lede ? <small>{tab.headline.lede}</small> : null}
            </>
          }
        />
      </div>
      {multi ? (
        <div className="chart-tabs" role="tablist" aria-label="Clasificación">
          {tabs.map((t, i) => (
            <button
              key={t.key}
              ref={(el) => {
                tabRefs.current[i] = el;
              }}
              type="button"
              role="tab"
              id={`${uid}-tab-${i}`}
              aria-selected={i === sel}
              aria-controls={`${uid}-panel-${i}`}
              tabIndex={i === sel ? 0 : -1}
              onClick={() => choose(i)}
              onKeyDown={(e) => onTabKey(e, i)}
            >
              {t.label}
            </button>
          ))}
        </div>
      ) : null}
      {tabs.map((t, i) => (
        <div
          key={t.key}
          className="rk__panel"
          role={multi ? "tabpanel" : undefined}
          id={multi ? `${uid}-panel-${i}` : undefined}
          aria-labelledby={multi ? `${uid}-tab-${i}` : undefined}
          hidden={i !== sel}
          data-division={t.key}
        >
          <div
            className="chart"
            role="img"
            tabIndex={i === sel ? 0 : -1}
            aria-label={t.summary}
            aria-describedby={`${uid}-hint`}
            onPointerMove={i === sel ? onPointer : undefined}
            onPointerDown={i === sel ? onPointer : undefined}
            // a finger lifts as soon as it taps: the tooltip it opened stays
            onPointerLeave={(e) => {
              if (e.pointerType !== "touch") setTip(null);
            }}
            onFocus={(e) => {
              if (e.target === e.currentTarget && !tip) {
                const layout = shownLayout(e.currentTarget);
                setTip({ i: geoOf(layout).points.length - 1, layout, keyboard: true });
              }
            }}
            onBlur={() => setTip(null)}
            onKeyDown={onChartKey}
          >
            <ChartSvg geo={t.wide} layout="wide" tip={i === sel ? tip : null} />
            <ChartSvg geo={t.narrow} layout="narrow" tip={i === sel ? tip : null} />
            {i === sel && tipPoint && tipGeo ? (
              <div
                className={`tip on${tipSide}`}
                aria-hidden="true"
                style={{ left: `${(tipPoint.x / tipGeo.w) * 100}%`, top: `${(tipPoint.y / tipGeo.h) * 100}%` }}
              >
                {tipPoint.tip}
              </div>
            ) : null}
          </div>
          <ul className="rk__key">
              {t.legend.champion ? (
                <li>
                  <i className="k-champ" aria-hidden="true"></i>
                  {t.legend.champion}
                </li>
              ) : null}
              {t.legend.gap ? (
                <li>
                  <i className="k-gap" aria-hidden="true"></i>Fuera del ranking
                </li>
              ) : null}
              <li>
                <i className={t.legend.current ? "k-now" : "k-now k-now--out"} aria-hidden="true"></i>
                {t.legend.current ? "Hoy" : "Última clasificación"}
              </li>
            </ul>
          {t.milestones.length ? (
            <ol className="hitos" aria-label={`Momentos clave · ${t.label}`}>
              {t.milestones.map((m, n) => (
                <li key={`${m.date}-${m.title}`}>
                  <span className={m.belt ? "n n--belt" : "n"} aria-hidden="true">
                    {n + 1}
                  </span>
                  <div>
                    <b>{m.title}</b>
                    <span>
                      {m.label.replace(" ", "\u00a0")} · {keepTogether(m.detail)}
                    </span>
                  </div>
                </li>
              ))}
            </ol>
          ) : null}
        </div>
      ))}
      <p className="sr-only" id={`${uid}-hint`}>
        Con las flechas se recorre cada clasificación.
      </p>
      <p className="sr-only" aria-live="polite">
        {tip?.keyboard && tipPoint ? tipPoint.tip : ""}
      </p>
    </div>
  );
}
