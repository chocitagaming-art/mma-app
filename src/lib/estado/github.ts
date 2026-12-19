import { unstable_cache } from "next/cache";

import type { IssueGh, Repo } from "@/lib/estado/alarmas";

// [sola-5] Reads the Issues of the two public repos for the strip «Alarmas de
// GitHub» of /estado. WITHOUT a key (owner, 19-dic-2026): GitHub allows 60 calls
// an hour per IP to anyone; this makes 2 (one per repo) every 5 minutes at most,
// 24 an hour, whoever opens the panel.
//
// ONE call per repo: the 100 most recently updated Issues, open and closed. An
// open alarm gets a comment at each failure, and «went quiet in 7 days» and the
// last confirmed drill are recent too. 🪤 An Issue untouched while 100 others
// were updated would fall off: in mma-ingesta that is half its history.
//
// 3 s at most per call; a failure (time out, 403 of the limit, 5xx) is NOT kept
// in the cache: it throws inside, and leerAlarmasGithub turns it into null, which
// the strip shows as «No se pudo comprobar», never «ninguna».

const OWNER = "chocitagaming-art";
const REPOS: Repo[] = ["mma-ingesta", "mma-app"];
const UA = "MMAStatusBot/1.0 (+https://mmastatus.app)";
export const TIEMPO_MAX_MS = 3000;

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
  if (!Array.isArray(datos))
    throw new Error(`GitHub (${repo}): la respuesta no es una lista`);
  return (datos as Crudo[])
    .filter((d) => d && typeof d === "object" && !d.pull_request)
    .map((d) => {
      const [title, createdAt, updatedAt, url] = [
        texto(d.title),
        texto(d.created_at),
        texto(d.updated_at),
        texto(d.html_url),
      ];
      if (
        typeof d.number !== "number" ||
        !title ||
        !createdAt ||
        !updatedAt ||
        !url ||
        (d.state !== "open" && d.state !== "closed")
      )
        throw new Error(`GitHub (${repo}): un Issue sin sus campos`);
      const labels = Array.isArray(d.labels)
        ? d.labels
            .map((l) =>
              typeof l === "string"
                ? l
                : texto((l as { name?: unknown })?.name),
            )
            .filter((l): l is string => !!l)
        : [];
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
        url,
      };
    });
}

async function leerRepo(repo: Repo): Promise<IssueGh[]> {
  const res = await fetch(
    `https://api.github.com/repos/${OWNER}/${repo}/issues?state=all&sort=updated&direction=desc&per_page=100`,
    {
      headers: {
        accept: "application/vnd.github+json",
        "user-agent": UA,
        "x-github-api-version": "2022-11-28",
      },
      signal: AbortSignal.timeout(TIEMPO_MAX_MS),
      cache: "no-store",
    },
  );
  if (!res.ok) throw new Error(`GitHub (${repo}): HTTP ${res.status}`);
  return aIssues(repo, await res.json());
}

const leerCacheado = unstable_cache(
  async () => (await Promise.all(REPOS.map(leerRepo))).flat(),
  ["estado-alarmas-github-v1"],
  {
    revalidate: 300,
  },
);

/** The Issues of both repos, or null when GitHub did not answer well. Never throws. */
export async function leerAlarmasGithub(): Promise<IssueGh[] | null> {
  try {
    return await leerCacheado();
  } catch (e) {
    console.error(
      "[estado] alarmas de GitHub:",
      e instanceof Error ? e.message : e,
    );
    return null;
  }
}
