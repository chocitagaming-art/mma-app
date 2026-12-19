// [sola-5] The GitHub alarms of /estado: the strip «Alarmas de GitHub» above the
// verdict (option B, chosen by the owner on 19-dic-2026). PURE: it gets the
// Issues already read (github.ts) and the time, and says what to draw.
//
// What an alarm is. The automatisms open an Issue with one of these labels when
// they fail, GitHub mails the owner ONLY when it opens (later failures are
// comments) and the same workflow closes it when it is green again. So most of
// them «sound and go quiet by themselves» and nothing remembered them.
//
// 🪤 The strip NEVER touches the verdict: the guardian (estado-guardian) reads
// it, so an open alarm there would make the guardian fail, open its own Issue
// (another open alarm) and stay red forever. Option A died of that.
//
// mma-docs (the backup) is private and /estado reads without a key (owner,
// 19-dic: one password less): its alarm is seen at session start, not here.

/** mma-docs only from the session hook (docs/hooks/alarmas-al-empezar), which reads with the owner's `gh`. */
export type Repo = "mma-ingesta" | "mma-app" | "mma-docs";

/** One Issue as github.ts leaves it (pull requests already out). */
export type IssueGh = {
  repo: Repo;
  number: number;
  title: string;
  state: "open" | "closed";
  labels: string[];
  createdAt: string;
  updatedAt: string;
  closedAt: string | null;
  comments: number;
  url: string;
};

/** The labels the automatisms put on their alarms, and how loud each one is. */
export const ETIQUETAS: Record<string, "mal" | "aviso"> = {
  "cron-failure": "mal", // notify-on-failure.yml (mma-ingesta)
  monitor: "mal", // monitor.yml (mma-ingesta)
  despertador: "mal", // monitor.yml, the Cloudflare waker (mma-ingesta)
  "data-quality": "mal", // qa-data-coverage.yml (mma-ingesta)
  "produccion-rota": "mal", // smoke-prod.yml (mma-app)
  "despliegue-sin-verificar": "aviso", // smoke-prod.yml (mma-app): amber
  "backup-failure": "mal", // the database backup (mma-docs, private: session hook only)
};

/** Closing the canary's Issue with this label is the proof that the mail arrived. */
export const ETIQUETA_CONFIRMADO = "correo-recibido";

const HORA = 3_600_000;
const DIA = 24 * HORA;
/** After this long without a confirmed drill, the strip asks for one. */
export const DIAS_SIMULACRO = 30;

export type FilaAlarma = {
  titulo: string;
  valor: string;
  detalle: string;
  nivel: "mal" | "aviso" | "off";
  url: string;
};

export type Alarmas =
  /** GitHub did not answer: never «none». */
  | { estado: "sin"; url: string }
  | {
      estado: "leidas";
      /** Sounding now: open alarms, the canary aside. */
      abiertas: FilaAlarma[];
      /** The drill's Issue while it is open (grey, amber after 24 h). Not an alarm. */
      canario: FilaAlarma | null;
      /** «En 7 días sonaron **8 y se callaron solas**: …» */
      historia: Frase;
      /** «**Simulacro del correo: toca hacerlo** (…)», amber when it is due. */
      simulacro: Frase & { ambar: boolean };
    };

/** A sentence with its bold part in the middle, as the mockup writes it. */
export type Frase = { antes: string; fuerte: string; despues: string };

export const ISSUES_URL =
  "https://github.com/chocitagaming-art/mma-ingesta/issues";

/** «🧪 ENSAYO del despertador» and «[ENSAYO] …» are rehearsals: they do not count. */
const esEnsayo = (i: IssueGh) =>
  i.title.includes("🧪") || /\[ENSAYO\]/i.test(i.title);
/**
 * The drill: «🔴 Cron fallando — Alert self-test (canario)» (alert-selftest.yml). WITH an alarm
 * label: the repo is public and anyone may open an Issue with that title, but only a maintainer
 * (or the workflow) can put a label on it (Codex, 19-dic).
 */
const esCanario = (i: IssueGh) => /alert self-test/i.test(i.title) && nivelDe(i) !== null;
const nivelDe = (i: IssueGh): "mal" | "aviso" | null => {
  // own keys only: a label called «constructor» is not an alarm (Codex, 19-dic)
  const niveles = i.labels.filter((l) => Object.hasOwn(ETIQUETAS, l)).map((l) => ETIQUETAS[l]);
  if (niveles.length === 0) return null;
  return niveles.includes("mal") ? "mal" : "aviso";
};

/** «🔴 Cron fallando — Keep-alive prediction service» → «Keep-alive prediction service». */
export function origen(title: string): string {
  return title
    .replace(/^[^\p{L}\p{N}¿¡]+/u, "")
    .replace(/^Cron fallando\s*[—–-]\s*/i, "")
    .trim();
}

/** Whether `fecha` fell in the last `ms` before `t`. A date in the future does not (Codex, 19-dic). */
const enVentana = (fecha: string, t: number, ms: number) => {
  const d = t - new Date(fecha).getTime();
  return d >= 0 && d <= ms;
};

/** «hace 10 min», «hace 3 h», «hace 2 días». */
export function hace(desde: string, ahora: Date): string {
  const ms = Math.max(0, ahora.getTime() - new Date(desde).getTime());
  if (ms < HORA) return `hace ${Math.max(1, Math.floor(ms / 60_000))} min`;
  if (ms < 48 * HORA) return `hace ${Math.floor(ms / HORA)} h`;
  return `hace ${Math.floor(ms / DIA)} días`;
}

function filaAbierta(
  i: IssueGh,
  nivel: "mal" | "aviso",
  ahora: Date,
): FilaAlarma {
  // Each later failure is a comment of the workflow. 🪤 A comment by hand counts
  // too (the API does not say who wrote them without one more call per Issue).
  const veces = 1 + i.comments;
  const titulo =
    veces > 1 ? `${origen(i.title)} · falló ${veces} veces` : origen(i.title);
  const extra =
    veces > 1
      ? ` Última actividad, ${hace(i.updatedAt, ahora)}. Solo el primer aviso te mandó correo: los demás entraron como comentarios.`
      : "";
  return {
    titulo,
    valor: hace(i.createdAt, ahora),
    detalle: `Issue #${i.number} · ${i.repo}.${extra}`,
    nivel,
    url: i.url,
  };
}

export function resumirAlarmas(issues: IssueGh[] | null, ahora: Date): Alarmas {
  if (issues === null) return { estado: "sin", url: ISSUES_URL };
  const t = ahora.getTime();
  const reales = issues.filter((i) => !esEnsayo(i));

  const abiertas = reales
    .filter((i) => i.state === "open" && !esCanario(i))
    .flatMap((i) => {
      const nivel = nivelDe(i);
      return nivel ? [filaAbierta(i, nivel, ahora)] : [];
    })
    .sort((a, b) => (a.nivel === b.nivel ? 0 : a.nivel === "mal" ? -1 : 1));

  // Went quiet by itself: an alarm closed in the last 7 days, whenever it opened.
  const calladas = reales.filter(
    (i) =>
      i.state === "closed" &&
      !esCanario(i) &&
      nivelDe(i) &&
      i.closedAt &&
      enVentana(i.closedAt, t, 7 * DIA),
  );
  const porOrigen = new Map<string, number>();
  for (const i of calladas)
    porOrigen.set(origen(i.title), (porOrigen.get(origen(i.title)) ?? 0) + 1);
  const lista = [...porOrigen]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "es"))
    .map(([o, n]) => `${n} ${o}`);
  const historia: Frase =
    calladas.length === 0
      ? {
          antes: "En 7 días ",
          fuerte: "ninguna ha sonado y se ha callado sola",
          despues: ".",
        }
      : {
          antes: `En 7 días ${calladas.length === 1 ? "sonó" : "sonaron"} `,
          fuerte:
            calladas.length === 1
              ? "1 y se calló sola"
              : `${calladas.length} y se callaron solas`,
          despues: `: ${lista.join(", ")}.`,
        };

  // The drill. Open: grey for 24 h («mira tu correo»), then amber. Confirmed only
  // when closed WITH the label: closing it is not proof (it closes from the web).
  // Only the NEWEST canary can be «en marcha»: an old one left open does not hide
  // a later drill that was confirmed (Codex, 19-dic).
  const canarios = reales.filter(esCanario);
  const ultimo = [...canarios].sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  const abierto = ultimo?.state === "open" ? ultimo : undefined;
  const viejo = abierto ? t - new Date(abierto.createdAt).getTime() >= DIA : false;
  let canario: FilaAlarma | null = null;
  if (abierto) {
    canario = {
      titulo: viejo
        ? "Simulacro sin confirmar: ¿te llegó el correo?"
        : "Simulacro en marcha: mira tu correo",
      valor: hace(abierto.createdAt, ahora),
      detalle: `Issue #${abierto.number} · ${abierto.repo}. Cuando te llegue, dime «me ha llegado» (o ponle tú la etiqueta ${ETIQUETA_CONFIRMADO}) y se cierra. No es una alarma.`,
      nivel: viejo ? "aviso" : "off",
      url: abierto.url,
    };
  }
  const confirmado = canarios
    .filter(
      (i) =>
        i.state === "closed" &&
        i.closedAt &&
        i.labels.includes(ETIQUETA_CONFIRMADO),
    )
    .sort((a, b) => (b.closedAt ?? "").localeCompare(a.closedAt ?? ""))[0];
  let simulacro: Frase & { ambar: boolean };
  if (abierto)
    simulacro = viejo
      ? {
          antes: "",
          fuerte: "Simulacro del correo: sin confirmar",
          despues: ` (lanzado ${hace(abierto.createdAt, ahora)}).`,
          ambar: true,
        }
      : {
          antes: "",
          fuerte: "Simulacro del correo: en marcha",
          despues: `, ${hace(abierto.createdAt, ahora)}.`,
          ambar: false,
        };
  else if (
    confirmado &&
    enVentana(confirmado.closedAt as string, t, DIAS_SIMULACRO * DIA)
  )
    simulacro = {
      antes: "",
      fuerte: "Simulacro del correo: confirmado",
      despues: ` ${hace(confirmado.closedAt as string, ahora)}.`,
      ambar: false,
    };
  else
    simulacro = {
      antes: "",
      fuerte: "Simulacro del correo: toca hacerlo",
      despues: confirmado
        ? ` (el último confirmado, ${hace(confirmado.closedAt as string, ahora)}; de lunes a jueves).`
        : " (ninguno confirmado todavía; de lunes a jueves).",
      ambar: true,
    };

  return { estado: "leidas", abiertas, canario, historia, simulacro };
}
