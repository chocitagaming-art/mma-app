import Link from "next/link";
import { Fragment } from "react";

import { ArrowIcon } from "@/components/broadcast/arrow-icon";
import { JaulaBand } from "@/components/broadcast/jaula-band";
import { Rotulo } from "@/components/broadcast/rotulo";
import type { FightKey, KeyPart } from "@/lib/fight-key";

import "./fight-key.css";

// «La clave» (hueco 2 of the fight page, mock-up A «Retransmisión», 8-dic-2026):
// a TV lower third, giant. The headline written from the data (lib/fight-key.ts)
// and up to three figures on slanted plates of the corner they belong to. No
// hooks: it renders on the server and inside the /enfrentamiento client alike.

function Emphasis({ part }: { part: KeyPart }) {
  if (!part.em) return <>{part.text}</>;
  // Red is the plain <b> (--acc); blue and the neutral ink carry a class.
  if (part.corner === "red") return <b>{part.text}</b>;
  return <b className={part.corner === "blue" ? "t-blue" : "t-ink"}>{part.text}</b>;
}

export function FightKeyBand({ fightKey }: { fightKey: FightKey | null }) {
  if (!fightKey) return null;
  const { headline, lede, figures, rematch, meta } = fightKey;
  return (
    <JaulaBand className="clave" id="clave" labelledBy="clave-t">
      <Rotulo id="clave-t" title="La clave" meta={meta} />
      <p className="clave__h">
        {headline.parts.map((p, i) => (
          <Emphasis key={i} part={p} />
        ))}
        {headline.sub ? <span className="sep">{headline.sub}</span> : null}
      </p>
      {lede ? (
        <p className="clave__lede">
          {lede.map((p, i) => (p.strong ? <b key={i}>{p.text}</b> : <Fragment key={i}>{p.text}</Fragment>))}
        </p>
      ) : null}
      <div className="kfigs">
        {figures.map((f) => (
          <div key={`${f.key}-${f.corner}`} className={`kf kf--${f.corner === "red" ? "r" : "b"}`}>
            <span className="kf__p">
              <span className="num">
                {f.value}
                {f.small ? <small>{f.small}</small> : null}
                {f.tail ?? null}
              </span>
            </span>
            <span className="kf__who">{f.who}</span>
            <span className="kf__lbl">{f.label}</span>
          </div>
        ))}
      </div>
      {rematch ? (
        <div className="clave__vs">
          <p className="clave__visto">{rematch.text}</p>
          <Link className="btn btn--go clave__go" href={`/fights/${rematch.fightId}`}>
            Ver esa pelea
            <ArrowIcon />
          </Link>
        </div>
      ) : null}
    </JaulaBand>
  );
}
