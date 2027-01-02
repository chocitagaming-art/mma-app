import type { CSSProperties, ReactNode } from "react";

import { Rotulo } from "@/components/broadcast/rotulo";
import { Cartel } from "@/components/cartel";
import type { RecapStory } from "@/lib/event-recap";

// «La velada, contada» (crece-3, mock-up B, the owner's pick of 2-ene-2027):
// one box per story, with the bust of whose story it is. What to say comes from
// lib/event-recap.ts; here only how it looks.

/** «29-28» never breaks at its hyphen. */
function keepScores(text: string): ReactNode {
  return text.split(/(\d{2}-\d{2})/u).map((part, i) => (i % 2 === 1 ? <span key={i} className="rcp__nb">{part}</span> : part));
}

export function EventRecap({ stories, series, bonuses }: { stories: RecapStory[]; series: string | null; bonuses: boolean }) {
  return (
    <section className="band rcp" aria-labelledby="rcp-t" data-resumen={stories.length}>
      <div className="wrap">
        <Rotulo
          id="rcp-t"
          title="La velada, contada"
          meta={
            <>
              {series ? (
                <>
                  <b>{series}</b>
                  {" · "}
                </>
              ) : null}
              en {stories.length} historias
            </>
          }
        />
        <ul className="rcp__grid" style={{ "--rcp-n": stories.length } as CSSProperties}>
          {stories.map((story) => (
            <li className="rcp__box afiche-caja" key={story.key} data-historia={story.key}>
              <h3>
                {story.title.pre}
                <b>{story.title.mark}</b>
                {story.title.post}
              </h3>
              <p>
                {story.text.pre}
                <b>{story.text.who}</b>
                {keepScores(story.text.post)}
              </p>
              <Cartel {...story.who} />
            </li>
          ))}
        </ul>
        <p className="rcp__src">Texto escrito con los datos oficiales de la velada.{bonuses ? <> <span className="rcp__nb">Bonos: Wikipedia.</span></> : null}</p>
      </div>
    </section>
  );
}
