#!/usr/bin/env node
// Freezes a past event for the /en-vivo replay (tanda T6b, piece B1):
//
//   DATABASE_URL=… node scripts/export-velada.mjs 1100 [--live-video-id 4jCfhpKS4Wg] [--out <file>]
//
// writes src/lib/__fixtures__/velada-<id>.json, which `replayVelada`
// (src/lib/replay-velada.ts) turns into the LiveSnapshot of any instant.
//
// What it saves, and how:
// - `event`: the output of the app's own getEventDetail, loaded from
//   src/lib/queries/events.ts with jiti, with `unstable_cache` and React's
//   `cache` replaced by the identity. That IS getEventDetailUncached (not
//   exported) with no SQL rewritten by hand: same bouts, odds, ranks,
//   scheduledRounds, isTitleFight and bonuses as the page gets.
// - `weighIns`: getEventWeighIns, the same way.
// - `samples`: the RAW rows of live_fight_stat_samples for the event's bouts,
//   with the exact SELECT of getFightSampleSeries (lib/queries/live.ts) plus
//   status_detail. They are mapped when imported, with mapFightTimelineSample,
//   so the fixture can never drift from the production mapper.
// - The tail is cut at «last `in` + 2.5 h» (`cutAt`): the second `post` of
//   each fight arrives ~2.3 h later, and the last ones of the main card would
//   otherwise add ~9 h of nothing to replay.
// - `event.liveVideoId` is written by hand (--live-video-id): there is no
//   YouTube detection in the canned mode, and every canned state must share
//   the same video (amendment 1 of plan-t6b).
//
// - `dataNote`: records and ranks are the export day's (this event already
//   counted). replayVelada rebuilds each bout's pre-fight record until its
//   result shows up; ranks cannot be rebuilt.
//
// Runs with plain `node` (no tsx): the app's TypeScript is loaded with
// `jiti`, which is NOT in package.json; today it only arrives transitively
// (eslint, @tailwindcss/node; 2.7.0). If it ever goes missing, the script
// says so and stops; the fix is `npm i -D jiti`.
//
// Safety: DATABASE_URL comes from the environment and is never read from a
// .env nor printed. Everything runs in ONE `BEGIN READ ONLY` transaction that
// ends in ROLLBACK: the app modules go through it too (global.__mmaPool, see
// src/lib/db.ts:getPool), so nothing here can write to the base.

import { writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import pg from "pg";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const TAIL_AFTER_LAST_IN = "2 hours 30 minutes";

function parseArgs(argv) {
  const args = { eventId: null, liveVideoId: "4jCfhpKS4Wg", out: null };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--live-video-id") {
      args.liveVideoId = argv[++index];
    } else if (arg === "--out") {
      args.out = argv[++index];
    } else if (/^\d+$/.test(arg)) {
      args.eventId = Number(arg);
    } else {
      throw new Error(`argumento desconocido: ${arg}`);
    }
  }
  if (args.eventId == null) {
    throw new Error("uso: node scripts/export-velada.mjs <eventId> [--live-video-id <id>] [--out <fichero>]");
  }
  return args;
}

// jiti is only a transitive dependency (see the header): fail with a clear
// message instead of a bare ERR_MODULE_NOT_FOUND.
async function loadJiti() {
  try {
    const { createJiti } = await import("jiti");
    return createJiti;
  } catch {
    throw new Error("falta el paquete «jiti» (npm i -D jiti): este script lo usa para cargar el TypeScript de la app");
  }
}

// Top level pretty, one sample per line: readable in a diff and ~half the
// size of a fully indented file.
function serialize(velada) {
  const { samples, ...head } = velada;
  const headText = JSON.stringify(head, null, 2);
  const lines = samples.map((sample) => `    ${JSON.stringify(sample)}`);
  return `${headText.slice(0, -2)},\n  "samples": [\n${lines.join(",\n")}\n  ]\n}\n`;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!process.env.DATABASE_URL) {
    console.error("Falta DATABASE_URL en el entorno (este script no lee ningún .env).");
    process.exit(1);
  }

  const client = new pg.Client({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: true },
  });
  await client.connect();
  try {
    await client.query("BEGIN READ ONLY");
    const readOnly = await client.query("SHOW transaction_read_only");
    if (readOnly.rows[0]?.transaction_read_only !== "on") {
      throw new Error("la transacción no es de solo lectura: no se exporta nada");
    }
    // src/lib/db.ts reuses global.__mmaPool when it exists: every app query
    // runs in this same read-only transaction.
    globalThis.__mmaPool = { query: (text, values) => client.query(text, values) };

    const jiti = (await loadJiti())(import.meta.url, {
      alias: { "@": resolve(ROOT, "src") },
      virtualModules: {
        "next/cache": { unstable_cache: (fn) => fn },
        react: { cache: (fn) => fn },
      },
      fsCache: false,
    });
    const events = await jiti.import(resolve(ROOT, "src/lib/queries/events.ts"));

    const event = await events.getEventDetail(args.eventId);
    if (!event) {
      throw new Error(`no existe el evento ${args.eventId}`);
    }
    const weighIns = await events.getEventWeighIns(args.eventId);
    const fightIds = event.bouts.map((bout) => bout.fightId);

    const cut = await client.query(
      `SELECT (max(sampled_at) FILTER (WHERE state = 'in')
               + interval '${TAIL_AFTER_LAST_IN}')::text AS cut_at
       FROM live_fight_stat_samples
       WHERE fight_id = ANY($1)`,
      [fightIds],
    );
    const cutAt = cut.rows[0]?.cut_at ?? null;

    // getFightSampleSeries' SELECT (+ status_detail), cut at cutAt.
    const samples = await client.query(
      `SELECT fight_id, state, status_name, status_detail, period, display_clock,
              stats, sampled_at::text AS sampled_at
       FROM live_fight_stat_samples
       WHERE fight_id = ANY($1)
         AND ($2::timestamptz IS NULL OR sampled_at <= $2::timestamptz)
       ORDER BY fight_id ASC, sampled_at ASC, id ASC`,
      [fightIds, cutAt],
    );

    const velada = {
      eventId: event.id,
      exportedAt: new Date().toISOString(),
      source:
        "scripts/export-velada.mjs: getEventDetail + getEventWeighIns (sin caché) y las filas crudas de live_fight_stat_samples, en una transacción READ ONLY",
      cutAt,
      liveVideoNote:
        "event.liveVideoId está escrito a mano (no es el vídeo real de la velada): el modo fijo no detecta en YouTube y todos sus estados comparten este vídeo",
      dataNote:
        "Los récords y el ranking son los del día de la exportación (ya cuentan esta velada). replayVelada rehace el récord previo de cada combate hasta que se revela su resultado; el ranking no se puede rehacer y se enseña el de ese día.",
      event: {
        ...event,
        liveVideoId: args.liveVideoId,
        liveVideoTitle: `${event.name} · En directo (repetición)`,
      },
      weighIns,
      samples: samples.rows,
    };

    const out = resolve(ROOT, args.out ?? `src/lib/__fixtures__/velada-${args.eventId}.json`);
    const text = serialize(velada);
    JSON.parse(text);
    writeFileSync(out, text, "utf8");

    const perFight = new Map();
    for (const row of samples.rows) {
      perFight.set(row.fight_id, (perFight.get(row.fight_id) ?? 0) + 1);
    }
    console.log(
      `velada ${event.id} «${event.name}»: ${event.bouts.length} combates, ` +
        `${samples.rows.length} muestras (${perFight.size} combates con muestras), ` +
        `${weighIns.length} pesajes, corte ${cutAt}, ${Math.round(Buffer.byteLength(text) / 1024)} KB -> ${out}`,
    );
  } finally {
    await client.query("ROLLBACK").catch(() => {});
    await client.end();
  }
}

main().catch((error) => {
  console.error(`export-velada: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
