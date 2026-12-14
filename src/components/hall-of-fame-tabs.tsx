"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
} from "react";

import { ArrowIcon } from "@/components/broadcast/arrow-icon";
import { JaulaBand } from "@/components/broadcast/jaula-band";
import { Plate } from "@/components/broadcast/plate";
import { Rotulo } from "@/components/broadcast/rotulo";
import { Titular } from "@/components/broadcast/titular";
import { CountryFlag } from "@/components/country-flag";
import { HallOfFameInducteeModal } from "@/components/hall-of-fame-inductee-modal";
import { HofFightPicture } from "@/components/hof-fight-picture";
import { HofPhoto, useHofPhoto } from "@/components/hof-photo";
import {
  WING_LABEL,
  buildCutoutIndex,
  cornerLabels,
  fightClip,
  fightResultLine,
  joinNames,
  latestClass,
  parseWing,
  personPhotoUrl,
  photoMode,
  splitName,
  wallOf,
  type PeopleWing,
} from "@/lib/hall-of-fame-display";
import type { HallOfFameData, HofInductee, HofWing } from "@/lib/queries/hall-of-fame";

// Salón de la Fama in the Retransmisión design (s22, final/salon-de-la-fama.html):
//   1. The homage (cage band): the page h1 and its headline (written by the
//      server page, passed as `header`) and the newest class, once.
//   2. The wall: the three wings of people in tabs (?wing=, read by the server
//      page, kept in the URL with history.replaceState and followed when a
//      navigation changes it), each a grid of
//      faces in the same square frame, black and white, newest class first.
//      The newest class is NOT repeated: its year is one «… están arriba» line.
//   3. The Fight Wing: its OWN cage band under the wall (#combate), posters
//      over the cage, each with its image and a link to ITS fight (salon-peleas). «Ala de Combate ↓» next to the tabs leads to it, and the
//      old ?wing=fight link still works: it brings the band into view.
//   4. The sheet (modal) for those with no profile: contributors and fights.
// The look lives in app/salon-de-la-fama/salon.css; data-hof-card,
// data-hof-fight and data-hof-latest-class are what e2e/salon*.spec.ts read.

const WINGS: { key: PeopleWing; label: string; blurb: string }[] = [
  { key: "modern", label: WING_LABEL.modern, blurb: "Debut desde el 17 nov 2000" },
  { key: "pioneer", label: WING_LABEL.pioneer, blurb: "Debut antes del 17 nov 2000" },
  { key: "contributor", label: WING_LABEL.contributor, blurb: "Aportaciones fuera del octágono" },
];

function DownIcon() {
  return (
    <svg className="ico" aria-hidden="true" viewBox="0 0 24 24">
      <path d="M12 5v14M5.5 12.5 12 19l6.5-6.5" />
    </svg>
  );
}

type Cutouts = ReadonlyMap<string, boolean>;

function UpIcon() {
  return (
    <svg className="ico" aria-hidden="true" viewBox="0 0 24 24">
      <path d="M12 19V5M5.5 11.5 12 5l6.5 6.5" />
    </svg>
  );
}

function cardData(inductee: HofInductee) {
  return {
    "data-hof-year": inductee.inducteeYear ?? undefined,
    "data-hof-wing": inductee.wing,
  };
}

// ── The newest class (homage) ──────────────────────────────────────────────

function ClassMember({ inductee, cutouts, onSelect }: { inductee: HofInductee; cutouts: Cutouts; onSelect: () => void }) {
  const url = personPhotoUrl(inductee);
  const photo = useHofPhoto(url, photoMode(url, cutouts));
  const [given, surname] = splitName(inductee.displayName);
  const opens = !inductee.fighterId && (inductee.photoUrl || inductee.bio);
  const inner = (
    <>
      <HofPhoto name={inductee.displayName} photo={photo} focus={inductee.photoFocus} variant="feature" priority />
      <span className="ins__w">
        {inductee.nationality ? <CountryFlag nationality={inductee.nationality} className="flag" /> : null}
        {WING_LABEL[inductee.wing]}
      </span>
      <span className="ins__n" data-hof-name>
        {given ? <span>{given}</span> : null}
        <span>{surname}</span>
      </span>
      {inductee.subtitle ? <span className="ins__d">{inductee.subtitle}</span> : null}
      {inductee.fighterId || opens ? (
        <span className="ins__go">
          {inductee.fighterId ? "Ver su ficha" : "Leer su historia"} <ArrowIcon />
        </span>
      ) : null}
    </>
  );
  const common = { "data-photo": photo.mode, "data-hof-card": inductee.displayName, ...cardData(inductee) };
  if (inductee.fighterId) {
    return (
      <Link href={`/fighters/${inductee.fighterId}`} className="ins" {...common}>
        {inner}
      </Link>
    );
  }
  if (opens) {
    return (
      <button type="button" className="ins" aria-haspopup="dialog" onClick={onSelect} {...common}>
        {inner}
      </button>
    );
  }
  return (
    <div className="ins" {...common}>
      {inner}
    </div>
  );
}

function FightStrip({ inductee, onSelect }: { inductee: HofInductee; onSelect: () => void }) {
  const labels = cornerLabels(inductee);
  const [givenA, surnameA] = splitName(labels.a ?? "—");
  const [givenB, surnameB] = splitName(labels.b ?? "—");
  return (
    <button
      type="button"
      className="strip"
      aria-haspopup="dialog"
      onClick={onSelect}
      aria-label={`${labels.a ?? "—"} contra ${labels.b ?? "—"}${inductee.subtitle ? `, ${inductee.subtitle}` : ""}. Ala de Combate, clase de ${inductee.inducteeYear}`}
      data-hof-fight={inductee.displayName}
      {...cardData(inductee)}
    >
      <span className="strip__a" data-corner="a">
        {givenA ? <small>{givenA}</small> : null}
        {surnameA}
      </span>
      <span className="strip__vs" aria-hidden="true">
        vs
      </span>
      <span className="strip__b" data-corner="b">
        {givenB ? <small>{givenB}</small> : null}
        {surnameB}
      </span>
      <span className="strip__m">
        <span className="ins__w">{WING_LABEL.fight}</span>
        {inductee.subtitle ? <span className="ins__d">{inductee.subtitle}</span> : null}
        <span className="ins__go">
          Leer y ver la pelea <ArrowIcon />
        </span>
      </span>
    </button>
  );
}

function LatestClassBlock({
  year,
  items,
  cutouts,
  onSelect,
}: {
  year: number;
  items: HofInductee[];
  cutouts: Cutouts;
  onSelect: (inductee: HofInductee) => void;
}) {
  const people = items.filter((i) => i.wing !== "fight");
  const fights = items.filter((i) => i.wing === "fight");
  return (
    <div className="clase lh__ctl" id="clase" data-hof-latest-class={year}>
      <h2 className="clase__h">Clase de {year}</h2>
      {people.length ? (
        <ul className="clase__l">
          {people.map((inductee, i) => (
            <li key={`${inductee.wing}-${inductee.displayName}`} style={{ "--i": i } as CSSProperties}>
              <ClassMember inductee={inductee} cutouts={cutouts} onSelect={() => onSelect(inductee)} />
            </li>
          ))}
        </ul>
      ) : null}
      {fights.map((inductee) => (
        <div
          key={inductee.displayName}
          className="clase__f"
          style={{ "--i": people.length } as CSSProperties}
        >
          <FightStrip inductee={inductee} onSelect={() => onSelect(inductee)} />
        </div>
      ))}
    </div>
  );
}

// ── The wall ───────────────────────────────────────────────────────────────

function WallTile({ inductee, cutouts, onSelect }: { inductee: HofInductee; cutouts: Cutouts; onSelect: () => void }) {
  const url = personPhotoUrl(inductee);
  const photo = useHofPhoto(url, photoMode(url, cutouts));
  const contributor = inductee.wing === "contributor";
  const inner = (
    <>
      <HofPhoto name={inductee.displayName} photo={photo} focus={inductee.photoFocus} variant="card" />
      <span className="pt__n">
        {inductee.nationality ? <CountryFlag nationality={inductee.nationality} className="flag" /> : null}
        <b data-hof-name>{inductee.displayName}</b>
      </span>
      <small className="pt__c">
        {contributor && inductee.subtitle ? `${inductee.subtitle} · ` : ""}
        {inductee.inducteeYear ? (
          <>
            Clase de <b>{inductee.inducteeYear}</b>
          </>
        ) : (
          "Salón de la Fama"
        )}
      </small>
    </>
  );
  const common = { "data-photo": photo.mode, "data-hof-card": inductee.displayName, ...cardData(inductee) };
  // Modern/Pioneer: to the fighter's profile.
  if (inductee.fighterId) {
    return (
      <Link href={`/fighters/${inductee.fighterId}`} className="pt" {...common}>
        {inner}
      </Link>
    );
  }
  // No profile (contributors): the sheet, only if there is something to show.
  if (inductee.photoUrl || inductee.bio) {
    return (
      <button type="button" className="pt" aria-haspopup="dialog" onClick={onSelect} {...common}>
        {inner}
      </button>
    );
  }
  return (
    <div className="pt" {...common}>
      {inner}
    </div>
  );
}

// A Fight Wing poster (salon-peleas, final/v2/salon-de-la-fama.html, 28-nov):
// the class on a gold plate, the fight's image (HofFightPicture), the two names
// over the cage. With its fight stored (hall_of_fame.fight_id, migración 034)
// the poster goes to THAT fight: «Ir a la pelea» is a link whose ::after
// stretches over the whole poster, and the video (or «Buscar en YouTube», 9.7)
// is a separate button above it that opens the sheet. Siblings, never nested:
// no link inside a link, no button inside a link. Without a fight_id the whole
// poster is the button to the sheet, as before.
function Poster({ inductee, onSelect }: { inductee: HofInductee; onSelect: () => void }) {
  const labels = cornerLabels(inductee);
  const corner = (side: "a" | "b", label: string | null) => {
    const [given, surname] = splitName(label ?? "—");
    return (
      <span className="cartel__n" data-corner={side}>
        {given ? <small>{given}</small> : null}
        {surname}
      </span>
    );
  };
  const who = `${labels.a ?? "—"} contra ${labels.b ?? "—"}${inductee.subtitle ? `, ${inductee.subtitle}` : ""}`;
  const year = inductee.inducteeYear;
  const body = (
    <>
      <span className="cartel__fr" aria-hidden="true" />
      <span className="cartel__top">
        <Plate variant="gold">{year ? `Clase de ${year}` : "Salón de la Fama"}</Plate>
        {/* luch-8: the year of the fight, beside the year it entered the Hall */}
        {inductee.fightYear ? <span className="cartel__yr">{inductee.fightYear}</span> : null}
      </span>
      <HofFightPicture inductee={inductee} />
      <span className="cartel__ns">
        {corner("a", labels.a)}
        <span className="cartel__vs" aria-hidden="true">
          vs
        </span>
        {corner("b", labels.b)}
      </span>
    </>
  );

  if (inductee.fightId == null) {
    return (
      <button
        type="button"
        className="cartel air"
        aria-haspopup="dialog"
        onClick={onSelect}
        aria-label={`${who}. Clase de ${year}`}
        data-hof-fight={inductee.displayName}
        {...cardData(inductee)}
      >
        {body}
        <span className="cartel__ev">
          {inductee.subtitle ? <b>{inductee.subtitle}</b> : null}
          Leer y ver la pelea
        </span>
      </button>
    );
  }

  const result = fightResultLine(inductee);
  const video = fightClip(inductee) ? "Ver el vídeo" : "Buscar el vídeo";
  return (
    <div className="cartel cartel--link air" data-hof-fight={inductee.displayName} {...cardData(inductee)}>
      {body}
      <span className="cartel__ev">
        {inductee.subtitle ? <b>{inductee.subtitle}</b> : null}
        {result}
        <Link
          href={`/fights/${inductee.fightId}`}
          className="cartel__go"
          aria-label={`Ir a la pelea: ${who}. Clase de ${year}`}
        >
          Ir a la pelea <ArrowIcon />
        </Link>
        <button
          type="button"
          className="cartel__vid"
          aria-haspopup="dialog"
          aria-label={`${video}: ${who}`}
          onClick={onSelect}
        >
          <PlayIcon />
          {video}
        </button>
      </span>
    </div>
  );
}

function PlayIcon() {
  return (
    <svg className="ico" aria-hidden="true" viewBox="0 0 24 24">
      <path d="M8 5.5v13l10.5-6.5z" />
    </svg>
  );
}

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

/** The headline over each wing, written from its data. */
function wingHeadline(wing: PeopleWing, items: HofInductee[], latestYear: number | null): { headline: ReactNode; lede: string } {
  const blurb = WINGS.find((w) => w.key === wing)?.blurb ?? "";
  const n = items.length;
  if (n === 0) return { headline: "Aún no hay nadie en esta ala", lede: `${blurb}.` };
  const years = items.map((i) => i.inducteeYear).filter((y): y is number => y != null);
  const first = years.length ? Math.min(...years) : null;
  if (wing === "modern") {
    const opener = items.filter((i) => i.inducteeYear === first).sort((a, b) => a.sortOrder - b.sortOrder)[0];
    return {
      headline: (
        <>
          {opener && first ? `De ${opener.displayName} en ${first}` : "Desde el principio"}
          {latestYear ? ` a la clase de ${latestYear}` : ""}: <b>{n}</b> {plural(n, "nombre", "nombres")}
        </>
      ),
      lede: `${blurb}.`,
    };
  }
  if (wing === "pioneer") {
    const openers = items.filter((i) => i.inducteeYear === first).sort((a, b) => a.sortOrder - b.sortOrder);
    return {
      headline: (
        <>
          {joinNames(openers.map((i) => i.displayName))} {plural(openers.length, "abrió", "abrieron")} el Salón en{" "}
          <b>{first}</b>
        </>
      ),
      lede: `${blurb}. ${n} ${plural(n, "nombre", "nombres")}.`,
    };
  }
  return {
    headline: (
      <>
        <b>{n}</b> {plural(n, "hizo", "hicieron")} la UFC sin pelear en ella
      </>
    ),
    lede: `${blurb}. Toca un nombre para leer su historia.`,
  };
}

const FOOT: Record<PeopleWing, string> = {
  modern: "Cada nombre abre su ficha de luchador.",
  pioneer: "Cada nombre abre su ficha de luchador.",
  contributor: "No tienen ficha de luchador: su historia se abre aquí mismo.",
};

/** «entre Zhang Weili y Joanna Jędrzejczyk (UFC 248)»: from the corners, not
 *  the stored name, which may carry a «II» or a «I» of a trilogy. */
function fightBetween(fight: HofInductee): string {
  const { a, b } = cornerLabels(fight);
  return `entre ${a ?? "—"} y ${b ?? "—"}${fight.subtitle ? ` (${fight.subtitle})` : ""}`;
}

/** The Fight Wing band: its rótulo line, headline and lede, from the data. */
function fightBandText(fights: HofInductee[], above: HofInductee[], latestYear: number | null) {
  const n = fights.length;
  const years = fights.map((i) => i.inducteeYear).filter((y): y is number => y != null);
  const first = years.length ? Math.min(...years) : null;
  const last = years.length ? Math.max(...years) : null;
  const meta = (
    <>
      <b>
        {n} {plural(n, "pelea", "peleas")}
      </b>
      {first ? ` · desde ${first}` : ""}
    </>
  );
  const headline = (
    <>
      <b>{n}</b> {plural(n, "pelea", "peleas")} en el Salón
      {first && last && first !== last ? `, de la clase de ${first} a la de ${last}` : ""}
    </>
  );
  const others = n - above.length;
  const lede =
    above.length && latestYear
      ? `${plural(above.length, "La pelea", "Las peleas")} ${joinNames(above.map(fightBetween))} ${plural(above.length, "entra", "entran")} en la clase de ${latestYear}: ${plural(above.length, "su cartel está", "sus carteles están")} arriba.${others > 0 ? ` ${plural(others, "Esta es la otra", `Estas son las otras ${others}`)}.` : ""}`
      : "Peleas históricas, de la clase más nueva a la más antigua.";
  return { meta, headline, lede };
}

/** The wing the address bar asks for, read on the client. */
function wingInUrl() {
  return parseWing(new URLSearchParams(window.location.search).get("wing"));
}

export function HallOfFameTabs({
  data,
  header,
  initialWing,
}: {
  data: HallOfFameData;
  header: ReactNode;
  /** The tab of ?wing=, read by the server page (parseWing). */
  initialWing: PeopleWing;
}) {
  const baseId = useId();
  const tabRefs = useRef<Partial<Record<PeopleWing, HTMLButtonElement | null>>>({});
  // The open sheet (Contributor/Fight). null = closed.
  const [selected, setSelected] = useState<HofInductee | null>(null);
  // d-10: the active wing comes painted from the server (initialWing, from
  // ?wing=) and a tab switches it HERE, at once, writing ?wing= with
  // history.replaceState (Next syncs its router with it): no new request to
  // the server, no new history entry, same as router.replace did.
  const [active, setActive] = useState<PeopleWing>(initialWing);
  // A4: Next keys the page segment WITHOUT its search params
  // (createRouterCacheKey(segment, true) in layout-router.js), so a soft
  // navigation that only changes ?wing= (the footer's «Salón de la Fama» from
  // ?wing=pioneer) keeps this component mounted with its old state. Follow
  // the router's URL: when its wing changes, the tab follows (React's «adjust
  // state when a value changes», no effect). It only reads the URL, it never
  // paints the first tab: that is initialWing, so the server needs no
  // <Suspense>. history.replaceState from a tab updates it too (Next patches
  // it), so a tab choice is never undone.
  const urlWing = parseWing(useSearchParams()?.get("wing")).active;
  const [syncedWing, setSyncedWing] = useState<PeopleWing>(initialWing);
  if (urlWing !== syncedWing) {
    setSyncedWing(urlWing);
    setActive(urlWing);
  }
  // 🪤 The browser's back button (after opening a fighter's profile) brings
  // this page back from Next's router cache WITH THE PROPS OF ITS FIRST PAINT:
  // ?wing=pioneer chosen by a tab would come back as the server's Modern Wing.
  // The sync above already covers it: the router's URL (useSearchParams) wins
  // over initialWing in the very first render, so the wrong tab never paints.
  // NEVER read window.location into the tab (there was a mount layout effect
  // here): run while the address bar still said ?wing=pioneer, it chose the
  // Pionera after the sync had agreed with the router on «modern», and nothing
  // moved it back (megatest D1, 1-dic: salon.spec «desde la Pionera (por
  // enlace)»; salon-page.test.ts guards it).
  // ?wing=fight is no tab any more: the wall shows the Modern Wing and the
  // Fight Wing band is brought into view.
  useEffect(() => {
    if (wingInUrl().toFightBand) document.getElementById("combate")?.scrollIntoView({ block: "start" });
  }, []);

  const cutouts = useMemo(() => buildCutoutIndex(data), [data]);
  const latest = useMemo(() => latestClass(data), [data]);
  const latestYear = latest?.year ?? null;

  function selectWing(wing: PeopleWing) {
    setActive(wing);
    const next = new URLSearchParams(window.location.search);
    if (wing === "modern") next.delete("wing");
    else next.set("wing", wing);
    const qs = next.toString();
    window.history.replaceState(null, "", `${window.location.pathname}${qs ? `?${qs}` : ""}`);
  }

  // Arrow keys move along the tabs and select (WAI-ARIA tabs, automatic).
  function onTabKey(e: KeyboardEvent<HTMLButtonElement>, index: number) {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    const to = e.key === "Home" ? 0 : e.key === "End" ? WINGS.length - 1 : (index + step + WINGS.length) % WINGS.length;
    if (!step && e.key !== "Home" && e.key !== "End") return;
    e.preventDefault();
    const wing = WINGS[to].key;
    tabRefs.current[wing]?.focus();
    selectWing(wing);
  }

  const { above, rest } = useMemo(() => wallOf(data[active], latestYear), [data, active, latestYear]);
  const { headline, lede } = wingHeadline(active, data[active], latestYear);
  const fightWall = useMemo(() => wallOf(data.fight, latestYear), [data, latestYear]);
  const fightText = fightBandText(data.fight, fightWall.above, latestYear);
  const tabId = (wing: HofWing) => `${baseId}-tab-${wing}`;
  const panelId = `${baseId}-panel`;
  const wallTitleId = `${baseId}-alas`;
  const fightTitleId = `${baseId}-combate`;
  const upNames = above.map((i) => splitName(i.displayName)[1]);

  // Stable: the sheet re-binds Escape, the scroll and the focus when it changes.
  const closeModal = useCallback(() => setSelected(null), []);

  return (
    <>
      <JaulaBand className="lh hof" labelledBy="h1">
        {header}
        {latest ? (
          <LatestClassBlock year={latest.year} items={latest.items} cutouts={cutouts} onSelect={setSelected} />
        ) : null}
      </JaulaBand>

      <section className="band hof-wall" aria-labelledby={wallTitleId}>
        <div className="wrap">
          <Rotulo title="Las alas" id={wallTitleId} meta="Por año de entrada, de la más nueva a la más antigua" />
          <div className="alas">
            <div role="tablist" aria-label="Alas del Salón de la Fama" className="alas__tl">
              {WINGS.map((wing, index) => {
                const isActive = wing.key === active;
                return (
                  <button
                    key={wing.key}
                    ref={(el) => {
                      tabRefs.current[wing.key] = el;
                    }}
                    id={tabId(wing.key)}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    aria-controls={panelId}
                    tabIndex={isActive ? 0 : -1}
                    onClick={() => selectWing(wing.key)}
                    onKeyDown={(e) => onTabKey(e, index)}
                  >
                    {/* The space keeps the count a word of its own in the
                        accessible name: «Ala Pionera 22», not «Ala Pionera22». */}
                    {wing.label} <span>{data[wing.key].length}</span>
                  </button>
                );
              })}
            </div>
            {data.fight.length ? (
              <a className="alas__a" href="#combate">
                {WING_LABEL.fight} <span>{data.fight.length}</span>
                <DownIcon />
              </a>
            ) : null}
          </div>

          <div id={panelId} role="tabpanel" aria-labelledby={tabId(active)} className="hof-panel">
            <Titular secondary lede={lede}>
              {headline}
            </Titular>

            {above.length && latestYear ? (
              <p className="hof-up">
                <a className="nm" href="#clase">
                  <b>
                    <em>{joinNames(upNames)}</em>: {above.length === 1 ? "está" : "están"} arriba, en la clase de{" "}
                    {latestYear}
                  </b>
                  <UpIcon />
                </a>
              </p>
            ) : null}

            <ol className="muro">
              {rest.map((inductee) => (
                <li key={`${inductee.wing}-${inductee.displayName}`}>
                  <WallTile inductee={inductee} cutouts={cutouts} onSelect={() => setSelected(inductee)} />
                </li>
              ))}
            </ol>
            <p className="muro__foot">{FOOT[active]}</p>
          </div>
        </div>
      </section>

      {data.fight.length ? (
        <JaulaBand className="hof-comb" id="combate" labelledBy={fightTitleId}>
          <Rotulo title={WING_LABEL.fight} id={fightTitleId} meta={fightText.meta} />
          <Titular secondary lede={fightText.lede}>
            {fightText.headline}
          </Titular>
          <ul className="carteles">
            {fightWall.rest.map((inductee) => (
              <li key={inductee.displayName}>
                <Poster inductee={inductee} onSelect={() => setSelected(inductee)} />
              </li>
            ))}
          </ul>
          <p className="comb__foot">
            <span>Toca un cartel para ir a la pelea; «Ver el vídeo» la abre aquí, con las fichas de las dos esquinas.</span>
            {latestYear ? (
              <a className="btn btn--line" href="#clase">
                Ver la clase de {latestYear}
                <UpIcon />
              </a>
            ) : null}
          </p>
        </JaulaBand>
      ) : null}

      {selected ? (
        // key: another fight is ANOTHER sheet. Without it React reused the same
        // one (and its ClickToPlay, with the same turn id): the new fight
        // inherited the old player and started by itself, with sound (QA, 18-oct).
        <HallOfFameInducteeModal
          key={`${selected.wing}-${selected.displayName}`}
          inductee={selected}
          cutouts={cutouts}
          onClose={closeModal}
        />
      ) : null}
    </>
  );
}
