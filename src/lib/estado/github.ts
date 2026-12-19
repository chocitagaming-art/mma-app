import { unstable_cache } from "next/cache";

import type { IssueGh, Repo } from "@/lib/estado/alarmas";

// [sola-5] Reads the Issues of the two public repos for the strip «Alarmas de
// GitHub» of /estado. WITHOUT a key (owner, 19-dic-2026): GitHub allows 60 calls
// an hour per IP to anyone.
//
// TWO calls per repo, so that nothing sounding can fall off (Codex, 19-dic):
//   - every OPEN Issue (alarms open are few; up to 100);
//   - the CLOSED ones updated in the last 35 days: what went quiet in 7 days and
//     the last confirmed drill (it is due after 30). 🪤 More than 100 closed in
//     35 days would cut that history (today there are ~20 a month).
// 4 calls every 10 minutes at most = 24 an hour, whoever opens the panel.
//
// 3 s at most per call. A failure (time out, 403 of the limit, 5xx) throws inside
// the cache and is not kept. 🪤 But unstable_cache serves the LAST GOOD answer
// while it revalidates in the background, and keeps serving it if that fails
// (Codex, 19-dic): so every answer carries the time it was read, and one older
// than VIEJO_MS counts as «No se pudo comprobar», never as «ninguna».

const OWNER = "chocitagaming-art";
const REPOS: Repo[] = ["mma-ingesta", "mma-app"];
const UA = "MMAStatusBot/1.0 (+https://mmastatus.app)";
export const TIEMPO_MAX_MS = 3000;
export const REVALIDAR_S = 600;
/** Older than this, the cached answer is not trusted (two failed revalidations and a half). */
export const VIEJO_MS = 25 * 60_000;
const DIAS_CERRADAS = 35;

type Crudo = {
  number?: unknown;
  title?: unknown;
  state?: unknown;
  labels?: unknown;
  created_at?: unknown;
  updated_at?: unknown;
  closed_at?: unknown;
  comments?: unknown;
  html_url?: unknown;
  pull_request?: unknown;
};

const texto = (v: unknown): string | null => (typeof v === "string" ? v : null);

/** GitHub's answer → our Issues. Pull requests out; anything malformed throws (it is not «no alarms»). */
export function aIssues(repo: Repo, datos: unknown): IssueGh[] {
  if (!Array.isArray(datos)) throw new Error(`GitHub (${repo}): la respuesta no es una lista`);
  const propio = `https://github.com/${OWNER}/${repo}/`;
  return (datos as unknown[])
    .map((x) => {
      if (!x || typeof x !== "object") throw new Error(`GitHub (${repo}): un elemento que no es un Issue`);
      return x as Crudo;
    })
    .filter((d) => !d.pull_request)
    .map((d) => {
      const [title, createdAt, updatedAt, url] = [texto(d.title), texto(d.created_at), texto(d.updated_at), texto(d.html_url)];
      if (typeof d.number !== "number" || !title || !createdAt || !updatedAt || !url || (d.state !== "open" && d.state !== "closed"))
        throw new Error(`GitHub (${repo}): un Issue sin sus campos`);
      if (!Array.isArray(d.labels)) throw new Error(`GitHub (${repo}): un Issue sin lista de etiquetas`);
      const labels = d.labels
        .map((l) => (typeof l === "string" ? l : texto((l as { name?: unknown } | null)?.name)))
        .filter((l): l is string => !!l);
      return {
        repo,
        number: d.number,
        title,
        state: d.state,
        labels,
        createdAt,
        updatedAt,
        closedAt: texto(d.closed_at),
        comments: typeof d.comments === "number" ? d.comments : 0,
        // only a link into our own repo: anything else goes to its Issue list
        url: url.startsWith(propio) ? url : `${propio}issues`,
      };
    });
}

async function pedir(repo: Repo, consulta: string): Promise<IssueGh[]> {
  const res = await fetch(`https://api.github.com/repos/${OWNER}/${repo}/issues?${consulta}`, {
    headers: { accept: "application/vnd.github+json", "user-agent": UA, "x-github-api-version": "2022-11-28" },
    signal: AbortSignal.timeout(TIEMPO_MAX_MS),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`GitHub (${repo}): HTTP ${res.status}`);
  return aIssues(repo, await res.json());
}

/** The two calls of one repo. `desde`: the oldest update of a closed Issue that matters. */
export function consultas(desde: Date): string[] {
  return [
    "state=open&per_page=100",
    `state=closed&since=${desde.toISOString()}&sort=updated&direction=desc&per_page=100`,
  ];
}

export type Lectura = { leidoEn: string; issues: IssueGh[] };

/** Reads both repos now (not cached). Throws on any failure. */
export async function leerAhora(ahora = new Date()): Promise<Lectura> {
  const desde = new Date(ahora.getTime() - DIAS_CERRADAS * 86_400_000);
  const partes = await Promise.all(REPOS.flatMap((repo) => consultas(desde).map((q) => pedir(repo, q))));
  return { leidoEn: ahora.toISOString(), issues: partes.flat() };
}

const leerCacheado = unstable_cache(() => leerAhora(), ["estado-alarmas-github-v2"], { revalidate: REVALIDAR_S });

/** The Issues of both repos, or null when GitHub did not answer well or the answer is too old. Never throws. */
export async function leerAlarmasGithub(ahora = new Date(), leer: () => Promise<Lectura> = leerCacheado): Promise<IssueGh[] | null> {
  try {
    const { leidoEn, issues } = await leer();
    const edad = ahora.getTime() - new Date(leidoEn).getTime();
    if (!(edad <= VIEJO_MS)) {
      console.error(`[estado] alarmas de GitHub: la última lectura buena es de ${leidoEn}: no se da por buena`);
      return null;
    }
    return issues;
  } catch (e) {
    console.error("[estado] alarmas de GitHub:", e instanceof Error ? e.message : e);
    return null;
  }
}
