import type { ReactNode } from "react";

import { MirrorTable } from "@/components/broadcast/mirror-table";
import { Rotulo } from "@/components/broadcast/rotulo";
import { RoundTabs } from "@/components/fight/round-tabs";
import { displayLastName } from "@/lib/fight-headline";
import {
  buildRoundByRound,
  estadoDesglose,
  etiquetaFinal,
  initialRoundIndex,
  roundColumns,
  roundMirrorRows,
} from "@/lib/round-by-round";
import type { FightRoundStats } from "@/lib/types";

// BE4 + FASE 9 — "Asalto a asalto": el desglose oficial de cada asalto
// (fight_stats_rounds, ufcstats) de AMBAS esquinas.
//
// h-8, opción B (dueño, 3-dic-2026; final/maqueta-h8): cada asalto en filas
// espejo (.mir, la misma pieza que «Estadísticas del combate»), en el ordenador
// lado a lado y en el móvil uno cada vez, con botones. Sin bloque «Total»: los
// totales son las Estadísticas, que van justo debajo. Hasta el 3-dic era una
// tabla en tarjeta con letra mono que en el móvil había que arrastrar.
//
// ⚠️ NO CONFUNDIR CON "LA PELÍCULA DEL COMBATE" (fight-timeline.tsx), que va
// justo encima: aquí el dato es OFICIAL y posterior al combate (ufcstats); allí
// se capta EN DIRECTO (ESPN). Por eso el rótulo dice la fuente.

type RoundByRoundProps = {
  rounds: FightRoundStats[];
  redId: number | null;
  blueId: number | null;
  redName: string;
  blueName: string;
  // Para marcar el asalto en el que se acabó, y para saber si el combate ya se
  // disputó: en uno futuro la ausencia de datos es lo normal y no se avisa.
  method?: string | null;
  endRound?: number | null;
  endTime?: string | null;
  // De qué época es el combate. Sin esto, el estado vacío miente durante las
  // horas que van del resultado provisional de ESPN al desglose de ufcstats:
  // ver `estadoDesglose`.
  eventDate?: string | null;
};

function Banda({ children }: { children: ReactNode }) {
  return (
    <section className="band band--2" id="asaltos" aria-labelledby="as-t">
      <div className="wrap">
        <Rotulo
          id="as-t"
          title="Asalto a asalto"
          meta={
            <>
              <b>Acta oficial</b> · UFCStats
            </>
          }
        />
        {children}
      </div>
    </section>
  );
}

export function RoundByRound({
  rounds,
  redId,
  blueId,
  redName,
  blueName,
  method = null,
  endRound = null,
  endTime = null,
  eventDate = null,
}: RoundByRoundProps) {
  const datos = buildRoundByRound(rounds, redId, blueId);
  const estado = estadoDesglose(datos != null, method, eventDate);

  // DOS FORMAS DEL MISMO NOMBRE: en las cabeceras de las filas, el apellido
  // (como el bloque de agarre de encima); en el nombre accesible, el nombre
  // completo — «Silva» lo publican 22 luchadores distintos de esta base.
  const redApellido = displayLastName(redName);
  const blueApellido = displayLastName(blueName);

  if (estado === "nada") {
    return null;
  }

  if (!datos) {
    // Solo llega aquí un combate de antes de 1999, cuando de verdad no se
    // registraban los asaltos: son 19 peleas de los torneos de 1995-1998.
    return (
      <Banda>
        <p className="mir__note">
          De este combate no se conserva el desglose por asaltos. En las veladas más
          antiguas no se registraba.
        </p>
      </Banda>
    );
  }

  const numeros = datos.rounds.map((r) => r.round);
  const tabs = datos.rounds.map(({ round }) => ({
    label: `Asalto ${round}`,
    sub: etiquetaFinal(method, endRound, endTime, round),
  }));

  return (
    <Banda>
      <div role="region" aria-label={`Desglose por asaltos, ${redName} contra ${blueName}`}>
        <RoundTabs
          tabs={tabs}
          initial={initialRoundIndex(numeros, endRound)}
          columns={roundColumns(numeros.length)}
          idPrefix="asalto"
        >
          {datos.rounds.map(({ round, red, blue }, i) => (
            <div className="rnd" key={round}>
              <div className="rnd__h">
                <h3>Asalto {round}</h3>
                {tabs[i].sub ? <span className="plate plate--tally">{tabs[i].sub}</span> : null}
              </div>
              <MirrorTable
                rows={roundMirrorRows(red, blue, datos.hasSubmissionAttempts)}
                redName={redApellido}
                blueName={blueApellido}
                column="Dato"
                label={`Asalto ${round}: ${redName} a la izquierda, ${blueName} a la derecha`}
              />
            </div>
          ))}
        </RoundTabs>
      </div>
      <p className="mir__cap">
        <span>Golpes: los que entraron «de» los que lanzó. Control: tiempo con el rival sujeto.</span>
        <span>Fuente: acta oficial (UFCStats).</span>
      </p>
    </Banda>
  );
}
