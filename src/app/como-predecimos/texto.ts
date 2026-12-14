// [p-5] The text of /como-predecimos, apart from the page so it can be changed
// without touching any markup: each section is a title, its «foco» band (the
// figure and the two lines beside it), its paragraphs and, if it has one, a
// list. **Double asterisks** are the bold words (rico.tsx). The words inside
// the drawings live with them, in dibujos.tsx. Published on 14-dic-2026 with
// the owner's option B (docs/ARCHIVO/planes/como-predecimos-2026-12-14/).
//
// EVERY claim here was checked on 7-dic-2026, and again on 14-dic-2026, against
// (mma-ingesta):
//   - src/prediction/features/feature_engineering.py: the 20 variables, each
//     a red-minus-blue difference; no odds among them.
//   - src/prediction/train.py (XGBClassifier) and calibrate.py.
//   - src/prediction/model_metrics.md: trained 27-jun-2026; 3,386 fights to
//     learn (1995 to dec-2020), 847 to calibrate, 1,059 to test (jul-2023 to
//     jun-2026); accuracy 0.6289, Brier 0.2266 («symmetrized + calibrated»,
//     what production serves). Its calibration curve is NOT told here on
//     purpose: by corner it reads two ways (0.731 → 0.863, but 0.266 → 0.373),
//     and that does not fit in one plain sentence.
//   - src/prediction/api.py: MIN_CONFIDENT_FIGHTS = 3 → lowConfidence.
//   - docs/DECISIONS.md 8-oct-2026: the pre-UFC history (fight_history_espn,
//     the Contender Series) measured as «fase 4»: NO ADOPTAR (better than arm A
//     with debutants, but below the 27-jun bundle with debutants and novices,
//     and worse than A with veterans);
//     production keeps the 27-jun bundle, whose 20 columns read no
//     fight_history_espn (needs_preufc_history is False). The table does hold
//     the Contender Series since 29-sep (promotion='Contender Series').
//   - MODEL_CARD.md: bookmakers' favourites win 65-68 % — a GENERAL figure,
//     not measured on the 1,059 test fights (there are no historical odds in
//     the base), so it cannot rank the model against them.
//   - Brier = mean of (p - outcome)^2, as src/lib/forecasts.ts computes it.
//   - scripts/congelar_pronosticos.py and db/migrations/035: frozen before the
//     night, immutable (ON CONFLICT DO NOTHING), never over a night with a
//     result; «medir»: a la par counts in n and never as a hit, draw / no
//     contest out, Brier over n.
// The confidence tiers come from src/lib/forecasts.ts (a test compares them).
// If any of that changes, THIS TEXT IS PART OF THE CHANGE.
//
// No betting and no betting advice (the owner's rule): a test checks it. The
// hits card by card are not written here: they change every night and the event
// page draws them from fight_forecasts («Historial de aciertos»).

/** The band that opens a section: one figure (or one word) and two lines. */
export type Foco = { cifra: string; titulo: string; sub: string };

export type Seccion = { titulo: string; foco: Foco; parrafos: string[]; lista?: string[] };

/** The target of every «Para los curiosos» link. It sits INSIDE the <details>. */
export const CURIOSOS_ID = "para-los-curiosos";

export const TEXTO: {
  titulo: string;
  entradilla: string;
  secciones: Seccion[];
  /** Section 3 has no drawing nor paragraphs: only this link to the fold. */
  aprendeMas: string;
  /** Section 7: the Brier in one line, its explanation in the fold. */
  brierMas: { texto: string; enlace: string };
  curiosos: { titulo: string; sub: string; modelo: string[]; brier: string };
  hechoCon: string;
} = {
  titulo: "Cómo predecimos",
  entradilla:
    "Qué hace el modelo de MMA Status, con qué datos, qué no sabe y cómo comprobamos si acierta. **Sin tecnicismos.**",
  secciones: [
    {
      titulo: "Qué da el modelo",
      foco: {
        cifra: "60 %",
        titulo: "Un número por luchador: la probabilidad de que gane",
        sub: "60 % = de cada 100 combates parecidos, el favorito ganaría unos 60",
      },
      parrafos: [
        "Para cada combate, un número: **la probabilidad de que gane cada luchador**. Si dice 60 %, quiere decir que de cada 100 combates parecidos el favorito ganaría unos 60 y perdería unos 40.",
        "**No es una certeza.** En las MMA un favorito claro pierde con normalidad, y un 60 % también significa que 4 de cada 10 veces gana el otro.",
      ],
    },
    {
      titulo: "Con qué datos",
      foco: {
        cifra: "20",
        titulo: "Comparaciones entre los dos luchadores, en 4 grupos",
        sub: "Lo de uno menos lo del otro · solo estadísticas de la UFC, de nuestra propia base",
      },
      parrafos: [],
    },
    {
      titulo: "Cómo aprende",
      foco: {
        cifra: "62,9 %",
        titulo: "De acierto al ganador en combates que no había visto",
        sub: "Aprendió con miles de combates de la UFC",
      },
      parrafos: [],
    },
    {
      titulo: "Lo que no tiene en cuenta",
      foco: {
        cifra: "Nunca",
        titulo: "entran las cuotas de las casas en el modelo",
        sub: "Ni las peleas de antes de la UFC, ni nada que no esté en las estadísticas",
      },
      parrafos: ["Hay cosas que el modelo no ve, y conviene saberlo antes de fiarse de su número:"],
      lista: [
        "**Las cuotas de las casas:** nunca entran en el modelo. Por eso tiene sentido ponerlas al lado: son dos opiniones independientes, y lo interesante es dónde no coinciden.",
        "**Las peleas de antes de la UFC** (las regionales y el Contender Series). Las tenemos en la base, pero el modelo no las lee. En octubre de 2026 se probó a dárselas y, medido, no mejoraba al modelo actual, ni siquiera con los debutantes, que era lo que se buscaba; así que no se adoptó.",
        "**Lesiones, cortes de peso, cambios de rival de última hora** y, en general, nada que no esté en las estadísticas.",
      ],
    },
    {
      titulo: "Pocos datos",
      foco: {
        cifra: "< 3",
        titulo: "Combates previos en la UFC: su cifra sale como «pocos datos»",
        sub: "Sale, pero es solo una referencia · les pasa sobre todo a los debutantes",
      },
      parrafos: [
        "Si uno de los dos luchadores tiene **menos de 3 combates previos en la UFC**, el modelo marca su cifra como «pocos datos»: sale, pero es solo una referencia.",
        "Les pasa sobre todo a los debutantes, por lo que se cuenta arriba: su historial de antes de la UFC no entra.",
        "En la web, cada pronóstico lleva una confianza: **alta** a partir del 65 %, **media** del 56 al 64 % y **pareja** con el 55 % o menos. Un combate con pocos datos nunca pasa de confianza media.",
      ],
    },
    {
      titulo: "Se guarda antes de la velada",
      foco: {
        cifra: "Antes",
        titulo: "Lo que se mide es lo que se dijo antes",
        sub: "Y no lo que se habría dicho a toro pasado",
      },
      parrafos: [
        "Antes de cada velada guardamos, combate a combate, **la cifra del modelo y la de las casas**.",
        "El guardado normal no pisa lo que ya hay; si un combate cambia de rival antes de la velada, se sustituye a propósito el pronóstico de ese combate, y nunca se guarda nada de una velada que ya tenga algún resultado.",
        "Así, lo que se mide después es lo que se dijo antes, y no lo que se habría dicho a toro pasado.",
      ],
    },
    {
      titulo: "Cómo medimos",
      foco: {
        cifra: "Después",
        titulo: "Lo guardado, contra el resultado oficial",
        sub: "Combate a combate · ganó el favorito: acierto",
      },
      parrafos: ["Después de la velada cruzamos lo guardado con el resultado oficial de cada combate:"],
      lista: [
        "**Acierto:** ganó el favorito. Un 50 % exacto («a la par») cuenta en el total, pero nunca como acierto.",
        "Un **empate** o un combate **sin resultado** no entra en la cuenta.",
      ],
    },
    {
      titulo: "Lo que sabemos de su nivel",
      foco: {
        cifra: "≠",
        titulo: "Dos cifras de combates distintos: no se pueden comparar",
        sub: "No tenemos ninguna prueba de que el modelo acierte más que las casas, y preferimos decirlo",
      },
      parrafos: [
        "Se suele citar que **los favoritos de las casas ganan entre el 65 y el 68 %** de los combates de la UFC. El 62,9 % del modelo sale de otros combates, así que las dos cifras no se pueden comparar: no tenemos ninguna prueba de que el modelo acierte más que las casas, y preferimos decirlo.",
        "Para compararlos de verdad hay que hacerlo **sobre los mismos combates**, y por eso guardamos las dos cifras antes de cada velada. Ese historial, con el modelo y las casas lado a lado, está debajo de los pronósticos de cada velada guardada.",
      ],
    },
  ],
  aprendeMas: "Con qué combates y cómo se probó, en «Para los curiosos»",
  brierMas: {
    texto:
      "También medimos **lo afinados que son los porcentajes**, con una nota llamada Brier: cuanto más baja, mejor.",
    enlace: "Qué es, en «Para los curiosos»",
  },
  curiosos: {
    titulo: "Para los curiosos: los detalles técnicos",
    sub: "El tipo de modelo, con qué combates aprendió y se probó, y qué es el Brier",
    modelo: [
      "Es un modelo de **árboles de decisión (XGBoost)** que aprendió con **3.386 combates** de la UFC, de 1995 a 2020. Después se ajustó con **otros 847** para que sus porcentajes se parezcan a lo que de verdad pasa: que cuando dice 60 %, el favorito gane más o menos 6 de cada 10.",
      "Se probó con **1.059 combates posteriores**, de julio de 2023 a junio de 2026, que no había visto al aprender: acertó al ganador en el **62,9 %** y su Brier fue de **0,2266**.",
    ],
    brier:
      "La media del error al cuadrado entre el porcentaje que se dio y lo que pasó (1 si ganó ese luchador, 0 si perdió). **Cuanto más bajo, mejor**; quien dijera 50 % en todos los combates sacaría 0,25.",
  },
  hechoCon: "Este texto está escrito con ayuda de IA y comprobado con el código del modelo y sus pruebas.",
};
