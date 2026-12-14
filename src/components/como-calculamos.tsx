import Link from "next/link";

// [p-5] «¿Cómo lo calculamos?»: the link that goes with every forecast of the
// MODEL (the event's forecasts, the fight's face-off and its «Quién gana» /
// «¿Lo vimos venir?» band, /enfrentamiento and the live room), to
// /como-predecimos. Never next to the bookmakers' figures alone: those are not
// ours. One per block, not one per row. Style: `.como`, retransmision.css
// (44 px tall). No prefetch: it sits on pages that refresh themselves.
//
// `nuestro`: under OUR forecast (model, odds and analysis) it says «Cómo
// funciona el modelo», because the page explains the model only, and says the
// odds never enter it.
export function ComoCalculamos({ nuestro = false }: { nuestro?: boolean }) {
  return (
    <Link className="como" href="/como-predecimos" prefetch={false}>
      {nuestro ? "Cómo funciona el modelo" : "¿Cómo lo calculamos?"}
    </Link>
  );
}
