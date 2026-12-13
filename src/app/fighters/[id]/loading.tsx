import "./ficha.css";
// the header's own sheet (d-7 T1): the skeleton's streak band lives there
import "./ficha-ac-cabecera.css";

// Loading UI for /fighters/[id] (s22, tanda 4; final/carga.html?vista=ficha):
// the presentation over the cage drawn with the system's shapes, the same grid
// and the same photo box (.fh__frame) as the page, so nothing jumps when it
// swaps in. No h1 (it does not know the fighter yet: the page's one h1 is his
// name) and no lists (loading.test.ts): the specs wait for the real ones.
// `.ficha--carga` fills the screen (review of 29-nov, CLS 0,137 at 1024/1440):
// with only the hero, the footer showed inside the first screen and the real
// content pushed it down when it streamed in.

export default function FighterDetailLoading() {
  return (
    <div className="ficha ficha--carga" aria-busy="true">
      <p className="sr" role="status">
        Cargando la ficha del luchador…
      </p>
      <section className="band jaula air encendida fh" aria-hidden="true">
        <div className="jaula__fondo">
          <div className="jaula__luz"></div>
          <div className="jaula__cono"></div>
        </div>
        <div className="wrap fh__in">
          <div className="fh__id">
            <span className="sk sk--t sk--back" />
            <div className="tags">
              <span className="sk sk--plate" />
              <span className="sk sk--plate" />
              <span className="sk sk--plate" />
            </div>
            <span className="sk sk--name" />
            <span className="sk sk--name sk--short" />
          </div>
          <div className="rec">
            <span className="sk sk--rec" />
          </div>
          <div className="fh__acts">
            <div>
              <span className="sk sk--btn" />
              <span className="sk sk--sq" />
            </div>
          </div>
          <div className="fh__photo">
            <div className="fh__frame sk" />
          </div>
          <div className="fh__side">
            {/* d-7 «A + C» (T1): the streak's «banda foco», drawn with the
                system's shapes (ficha-ac-cabecera.css) */}
            <div className="sk-foco">
              <span className="sk sk--xl" />
              <span className="sk sk--words" />
            </div>
            <div className="sk-row">
              {Array.from({ length: 5 }).map((_, index) => (
                <span key={index} className="sk sk--res" />
              ))}
            </div>
            <span className="sk sk--t" />
          </div>
        </div>
      </section>
    </div>
  );
}
