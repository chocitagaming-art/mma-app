import type { ReactNode } from "react";

// TV heading, two levels (retransmision.css §6). The major one (red wipe) is only
// for «Próxima velada» and «Resultados».
export function Rotulo({
  title,
  meta,
  major = false,
  as: Tag = "h2",
  id,
}: {
  title: ReactNode;
  meta?: ReactNode;
  major?: boolean;
  as?: "h1" | "h2" | "h3" | "p";
  id?: string;
}) {
  return (
    <header className={major ? "rotulo rotulo--major" : "rotulo"}>
      <span className="rotulo__w">
        <Tag className="rotulo__t" id={id}>
          {title}
        </Tag>
      </span>
      {meta ? <p className="rotulo__m">{meta}</p> : null}
    </header>
  );
}
