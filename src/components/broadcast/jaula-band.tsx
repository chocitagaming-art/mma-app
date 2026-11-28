import type { ReactNode } from "react";

// Dark band over the owner's real cage photos (retransmision.css §12). Rendered
// lit («encendida»): the spotlight reveal is decoration and content never waits for it.
export function JaulaBand({
  children,
  frente = false,
  className,
  labelledBy,
  id,
}: {
  children: ReactNode;
  frente?: boolean;
  className?: string;
  labelledBy?: string;
  id?: string;
}) {
  const cls = ["band jaula air encendida", frente ? "jaula--frente" : null, className].filter(Boolean).join(" ");
  return (
    <section className={cls} id={id} aria-labelledby={labelledBy}>
      <div className="jaula__fondo" aria-hidden="true">
        <div className="jaula__luz"></div>
        <div className="jaula__cono"></div>
      </div>
      <div className="wrap">{children}</div>
    </section>
  );
}
