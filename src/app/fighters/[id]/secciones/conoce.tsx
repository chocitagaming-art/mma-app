import { ChevronDown } from "lucide-react";

import type { FichaDetail } from "./comun";

// 8 · «Conoce a…», folded: the facts and Q&A ufc.com publishes in Spanish.
// The «A + C» mock-up leaves it as it is (folded, in grey). Styles: ficha.css.

export function ConoceSection({
  fighterName,
  facts,
  qa,
}: {
  fighterName: string;
  facts: FichaDetail["fighterFacts"];
  qa: FichaDetail["fighterQa"];
}) {
  if (facts.length === 0 && qa.length === 0) return null;
  return (
    <section className="band band--2 band--tight" id="info" aria-labelledby="ab-t">
      <div className="wrap">
        <details className="more">
          <summary className="rotulo more__s">
            {/* title and subtitle wrap together: the arrow stays level with the title */}
            <span className="more__t">
              <span className="rotulo__w">
                <h2 className="rotulo__t" id="ab-t">
                  {`Conoce a ${fighterName}`}
                </h2>
              </span>
              <span className="rotulo__m">
                <b>
                  {[
                    facts.length > 0 ? `${facts.length} ${facts.length === 1 ? "dato" : "datos"}` : null,
                    qa.length > 0 ? `${qa.length} ${qa.length === 1 ? "pregunta" : "preguntas"}` : null,
                  ]
                    .filter(Boolean)
                    .join(" y ")}
                </b>{" "}
                · publicados por la UFC, en español
              </span>
            </span>
            <ChevronDown className="ico more__i" aria-hidden />
          </summary>
          <div className="about">
            {facts.length > 0 ? (
              <div>
                <h3 className="sub">Datos del luchador</h3>
                <ul className="facts">
                  {facts.map((fact, index) => (
                    <li key={index}>{fact}</li>
                  ))}
                </ul>
              </div>
            ) : null}
            {qa.length > 0 ? (
              <div>
                <h3 className="sub">Preguntas y respuestas</h3>
                <div className="faq">
                  {qa.map((item, index) => (
                    <details key={index}>
                      <summary>
                        {item.q}
                        <ChevronDown className="ico" aria-hidden />
                      </summary>
                      <p className="faq__a">{item.a}</p>
                    </details>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        </details>
      </div>
    </section>
  );
}
