import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";

import { Pais } from "@/components/country-flag";
import { FighterFullBody } from "@/components/fighter/fighter-full-body";
import { VsGlove } from "@/components/vs-glove";
import type { BodyPhotoPreference } from "@/lib/fighter-photo";
import { countryNameEs } from "@/lib/flags";
import { mirrorBars, type TapeRow } from "@/lib/tale-tape";

// THE face-off (s22, tanda 4 «cara-a-cara-unico»): one component for the
// fighter page (next bout), the fight page and /enfrentamiento. It replaces
// tale-of-the-tape.tsx and the CornerBlock + matchup/tale-of-tape.tsx pair,
// which drew the same thing twice with different rows. retransmision.css §11
// (stage) and §20 (this layout). The variant only changes what goes in the
// head, the centre panel and the foot: the stage, the corners and the tape are
// the same everywhere.
//
// `data-face-off` keeps the names e2e/careo-fotos.spec.ts already measured:
// "fight" (pelea), "matchup" (enfrentamiento), "ficha" and "event" (the main
// event of an upcoming card, /eventos/[id]).

export type FaceOffVariant = "ficha" | "pelea" | "enfrentamiento" | "evento" | "portada";

export type FaceOffFighter = {
  id: number | null;
  name: string;
  nickname?: string | null;
  nationality?: string | null;
  record: string;
  /** Small line under the record («récord antes de la velada»). */
  recordNote?: string;
  /** «#9» or «C», after «Esquina roja» in the plate. */
  rank?: string | null;
  /** «N.º 3 ligero», after the record on the country's line (mock-up A of the fight page). */
  rankNote?: string | null;
  headshotUrl: string | null;
  fullBodyUrl?: string | null;
  standingBodyUrl?: string | null;
  standingBodyUrlL?: string | null;
  standingBodyUrlR?: string | null;
  /** Division for the gendered silhouette fallback. */
  division?: string | null;
};

const DATA_FACE_OFF: Record<FaceOffVariant, string> = {
  ficha: "ficha",
  pelea: "fight",
  enfrentamiento: "matchup",
  evento: "event",
  // The home hero (tanda 5): the name careo-fotos.spec.ts already measured for the old up-next-hero.tsx.
  portada: "home-hero",
};

function lastName(name: string): string {
  const parts = name.trim().split(/\s+/);
  return parts.length > 1 ? parts.slice(1).join(" ") : name;
}

function Corner({
  corner,
  fighter,
  outcome,
  preference,
  loading,
  fetchPriority,
}: {
  corner: "red" | "blue";
  fighter: FaceOffFighter;
  outcome: "win" | "lose" | null;
  preference: BodyPhotoPreference;
  loading?: "lazy" | "eager";
  fetchPriority?: "high" | "auto";
}) {
  const isRed = corner === "red";
  // Only a real record links (an upcoming bout can have a TBD rival).
  const href = fighter.id != null ? `/fighters/${fighter.id}` : null;
  const country = countryNameEs(fighter.nationality ?? null);
  const nick = fighter.nickname ? `«${fighter.nickname}»` : "";
  const photo = (
    <FighterFullBody
      name={fighter.name}
      fullBodyUrl={fighter.fullBodyUrl ?? null}
      standingBodyUrl={fighter.standingBodyUrl ?? null}
      standingBodyUrlL={fighter.standingBodyUrlL ?? null}
      standingBodyUrlR={fighter.standingBodyUrlR ?? null}
      headshotUrl={fighter.headshotUrl}
      division={fighter.division ?? null}
      // F1: each corner picks its directional photo so the two face each other.
      corner={corner}
      preference={preference}
      loading={loading}
      fetchPriority={fetchPriority}
      // Fixed height per breakpoint (§20): CLS 0 and the two heads level.
      className={[
        "cara__ph",
        // Towards the centre on the wide stage; centred in its half below 901 px.
        isRed ? "min-[901px]:justify-end" : "min-[901px]:justify-start",
        outcome === "lose" ? "cara__ph--lose" : null,
      ]
        .filter(Boolean)
        .join(" ")}
    />
  );

  return (
    <div data-face-off-corner={corner} className={isRed ? "cara__c cara__c--r" : "cara__c cara__c--b"}>
      {href ? (
        // The photo repeats the name's link: out of the tab order and hidden
        // from screen readers, so the corner is ONE stop with ONE name.
        <Link href={href} tabIndex={-1} aria-hidden="true">
          {photo}
        </Link>
      ) : (
        photo
      )}
      <div className={["l3", isRed ? "l3--r" : "l3--b", outcome === "lose" ? "l3--lose" : null].filter(Boolean).join(" ")}>
        <span className={isRed ? "plate plate--tally" : "plate plate--blue"}>
          Esquina {isRed ? "roja" : "azul"}
          {fighter.rank ? (
            <span className="l3__rk" data-testid="face-off-rank">
              {" "}
              · {fighter.rank}
            </span>
          ) : null}
        </span>
        {outcome === "win" ? (
          <span className="plate plate--win">
            <svg className="ico" aria-hidden="true" viewBox="0 0 24 24">
              <path d="M5 12.5l4.5 4.5L19 7.5" />
            </svg>
            Gana {lastName(fighter.name)}
          </span>
        ) : null}
        <p className="l3__name">
          {href ? (
            <Link href={href} data-testid="face-off-name">
              {fighter.name}
            </Link>
          ) : (
            <span data-testid="face-off-name">{fighter.name}</span>
          )}
          {/* e-apodo (the owner, 7-dic): the nickname belongs to the NAME, so it goes on the name's
              plate, under it, in small ink; not on the country's. At every width (the owner chose A for
              phones too). data-testid: e2e/careo-fotos.spec.ts writes long real nicknames here. */}
          <span className="l3__nk">
            <span data-testid="face-off-nickname">{nick}</span>
          </span>
        </p>
        <p className="l3__sub">
          {/* banderas (the owner, 6-dic, lifts r-6): the flag and the country in
              Spanish in EVERY variant and at every width, before the record
              (banderas.html §3.3). A corner still to be named has no country. */}
          {href && country ? (
            <span className="l3__pais">
              <Pais nationality={fighter.nationality} />
              <span className="l3__dot" aria-hidden="true">
                {" · "}
              </span>
            </span>
          ) : null}
          <b>{fighter.record}</b>
          {fighter.rankNote ? (
            <>
              <span className="l3__dot" aria-hidden="true">
                {" · "}
              </span>
              <span className="l3__rn">{fighter.rankNote}</span>
            </>
          ) : null}
          {fighter.recordNote ? <small>{fighter.recordNote}</small> : null}
        </p>
      </div>
    </div>
  );
}

/** A bar's width as the CSS wants it: «98.9%», «100%». */
function barWidth(share: number): string {
  return `${(share * 100).toFixed(1).replace(/\.0$/, "")}%`;
}

/**
 * d-7 «A + C» (T2, only the fighter page): under a measured row, a red filled
 * bar against a blue hatched one, each as long as its figure against the
 * larger of the two. Decoration: the figures above already say it.
 */
function TapeBars({ row }: { row: TapeRow }) {
  if (row.redN == null || row.blueN == null) return null;
  const bars = mirrorBars(row.redN, row.blueN);
  if (bars.adv == null) return null;
  return (
    <span className="cr" aria-hidden="true">
      <span className="cr__l">
        <i style={{ "--w": barWidth(bars.red) } as CSSProperties}></i>
      </span>
      <span className="cr__r">
        <i className="hb" style={{ "--w": barWidth(bars.blue) } as CSSProperties}></i>
      </span>
    </span>
  );
}

/** The one «tale of the tape»: red square = left fighter, blue square = right. */
export function TaleTape({
  rows,
  label,
  extra,
  bars = false,
}: {
  rows: TapeRow[];
  label: string;
  extra?: ReactNode;
  /** d-7 (T2): the small red / blue bars under each measure. Only the fighter page («ficha») asks for them. */
  bars?: boolean;
}) {
  // The CSS picks the columns from the width the tape has (§20, container
  // query): «wide» = every cell in one line (8, the fight's tape: two even
  // lines); «mid» = two even lines; narrower than that, a list.
  const wide = rows.length <= 7 ? rows.length : Math.ceil(rows.length / 2);
  const mid = Math.max(2, Math.ceil(rows.length / 2));
  return (
    <div className="ctape ctape--fit" role="group" aria-label={label} data-wide={wide} data-mid={mid}>
      {rows.map((row) => (
        <div className="ctape__c" key={row.key}>
          <span className="k lbl">{row.label}</span>
          <span
            className={["v l", row.adv === "red" ? "adv" : null, row.text ? "txt" : null].filter(Boolean).join(" ")}
            data-tone={row.redTone ?? undefined}
          >
            {row.red}
          </span>
          <span
            className={["v r", row.adv === "blue" ? "adv" : null, row.text ? "txt" : null].filter(Boolean).join(" ")}
            data-tone={row.blueTone ?? undefined}
          >
            {row.blue}
          </span>
          {bars ? <TapeBars row={row} /> : null}
        </div>
      ))}
      {/* [d-19] a wide row under the cells («Últimas 5»), across every column */}
      {extra}
    </div>
  );
}

export function FaceOff({
  variant,
  red,
  blue,
  winner = null,
  head,
  panel,
  tape,
  tapeExtra,
  actions,
  after,
  preference = "standing-first",
  id,
  labelledBy,
  loading,
  fetchPriority,
}: {
  variant: FaceOffVariant;
  red: FaceOffFighter;
  blue: FaceOffFighter;
  /** Finished fight with a winner: seal on the winner, the loser dimmed. */
  winner?: "red" | "blue" | null;
  head: ReactNode;
  panel: ReactNode;
  tape: TapeRow[];
  /** [d-19] A wide row at the end of the tape («Últimas 5»); nothing when it renders nothing. */
  tapeExtra?: ReactNode;
  actions?: ReactNode;
  /** Free content at the end of the foot, under the tape and the actions (the event's poster and buttons). */
  after?: ReactNode;
  preference?: BodyPhotoPreference;
  id?: string;
  labelledBy?: string;
  /** «lazy» when the face-off sits below the first screen (the fighter page). */
  loading?: "lazy" | "eager";
  /** «high» when the photos are the first screen's LCP (the home hero). */
  fetchPriority?: "high" | "auto";
}) {
  const outcome = (corner: "red" | "blue") => (winner == null ? null : winner === corner ? "win" : "lose");
  return (
    <section
      className={
        variant === "pelea" && winner != null
          ? "cara cara--res air"
          : variant === "portada"
            ? // `dark`: the shadcn tokens of the search box inside go dark too, also with the light theme.
              "cara cara--portada air dark"
            : variant === "evento"
              ? "cara cara--evento air"
              : "cara air"
      }
      data-face-off={DATA_FACE_OFF[variant]}
      id={id}
      aria-labelledby={labelledBy}
    >
      <div className="cara__fondo" aria-hidden="true"></div>
      <div className="cara__velo" aria-hidden="true"></div>
      <div className="wrap cara__head">{head}</div>
      <div className="wrap cara__grid cara__grid--io">
        <Corner
          corner="red"
          fighter={red}
          outcome={outcome("red")}
          preference={preference}
          loading={loading}
          fetchPriority={fetchPriority}
        />
        <div className="cara__mid">
          <VsGlove size={58} className="vs" />
          <div className="panel">{panel}</div>
        </div>
        <Corner
          corner="blue"
          fighter={blue}
          outcome={outcome("blue")}
          preference={preference}
          loading={loading}
          fetchPriority={fetchPriority}
        />
      </div>
      <div className="cara__base">
        <div className="wrap cara__foot">
          {/* No rows (the home hero against a corner still to be named): no tape. */}
          {tape.length > 0 ? (
            <TaleTape
              rows={tape}
              label={`Cara a cara: ${red.name} a la izquierda (cuadro rojo), ${blue.name} a la derecha (cuadro azul)`}
              extra={tapeExtra}
              bars={variant === "ficha"}
            />
          ) : null}
          {actions ? <div className="cara__acts">{actions}</div> : null}
          {after}
        </div>
      </div>
    </section>
  );
}
