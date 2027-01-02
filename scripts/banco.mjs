#!/usr/bin/env node
// [banco-2] The test bench: a throwaway Postgres 18 on this PC with a photo of
// the real database, so that the megatest neither reads nor can touch Neon.
//
//   npm run banco:renovar      takes a new photo. The ONLY thing here that opens
//                              the real database, and with the read-only role.
//
// scripts/megatest.mjs calls startBanco() on every run: a new cluster in the
// temporary folder, the photo loaded, and everything gone at the end.
//
// The photo never lives in this repository, which is public: it is kept in
// Projects/archivo-local/banco (BANCO_DIR). It carries no contact messages: the
// read-only role cannot open them, and renovar() refuses any role that can.

import { execFile, spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

import { pickFreePort } from "./megatest-lib.mjs";

const run = promisify(execFile);
const APP = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const EXE = process.platform === "win32" ? ".exe" : "";
const PREFIX = "mma-banco-";

/** Never the PostgreSQL 17 of the PATH: Neon runs 18, and so must this. */
export const PG_BIN = process.env.PG18_BIN || join(homedir(), "tools", "pgsql18", "bin");
export const BANCO_DIR = process.env.BANCO_DIR || join(homedir(), "Projects", "archivo-local", "banco");

/** Out of the photo: private messages, and the leftovers of old repairs. */
export const EXCLUDED = ["contact_messages", "contact_messages_id_seq","*_bak_*", "*_swap_*"];

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** Does this connection string stay inside this PC? Unreadable = no. */
export function isLocalUrl(url) {
  try {
    const { hostname, searchParams } = new URL(url);
    // libpq and pg both let ?host= win over the host of the URL.
    return LOCAL_HOSTS.has(hostname) && !searchParams.has("host") && !searchParams.has("hostaddr");
  } catch {
    return false;
  }
}

/**
 * Why the photo cannot be used today (in Spanish, for the megatest), or null.
 * The site asks the database for CURRENT_DATE: once the photo's next event is
 * past, the home has no upcoming card and its specs would skip in silence.
 */
export function photoProblem(info, today = new Date().toISOString().slice(0, 10)) {
  if (!info) return "no hay ninguna foto de la base";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(info.proximoEvento ?? "")) return "la foto no dice cuál es su próximo evento";
  if (info.proximoEvento < today) return `la foto ha caducado: su próximo evento era el ${info.proximoEvento}`;
  return null;
}

/** Lines of `pg_restore -l` that must never be in a photo. */
export function privateEntries(toc) {
  return toc.split(/\r?\n/).filter((line) => /contact_messages|neon_auth/.test(line));
}

/** The table of contents to restore: `public` already exists in a new database. */
export function restorableToc(toc) {
  return toc
    .split(/\r?\n/)
    .filter((line) => !/^\d+; \d+ \d+ (?:SCHEMA - public|COMMENT - SCHEMA public)\b/.test(line))
    .join("\n");
}

/** Neon tags columns with an option of its own (`pg_attver`) that a stock Postgres rejects. */
export function withoutNeonMarks(sql) {
  return sql.replace(/^ALTER TABLE ONLY \S+ ALTER COLUMN \S+ SET \(pg_attver=\d+\);\r?$/gm, "");
}

export function readPhoto(dir = BANCO_DIR) {
  try {
    const info = JSON.parse(readFileSync(join(dir, "foto.json"), "utf8"));
    return existsSync(join(dir, info.archivo)) ? { ...info, ruta: join(dir, info.archivo) } : null;
  } catch {
    return null;
  }
}

const pg = (name) => join(PG_BIN, `${name}${EXE}`);

// The environment of every Postgres tool: no PG* of the shell may redirect it,
// and no inherited connection string travels along.
function cleanEnv(extra = {}) {
  const env = { ...process.env, PGCONNECT_TIMEOUT: "15", ...extra };
  for (const name of Object.keys(env)) {
    if (/^PG(?!CONNECT_TIMEOUT$)/i.test(name) && !(name in extra)) delete env[name];
    if (/^(?:TEST_)?DATABASE_URL/i.test(name)) delete env[name];
  }
  return env;
}

// Connection strings carry a password: errors never print the command line.
async function tool(name, args, { env, input } = {}) {
  try {
    const pending = run(pg(name), args, { env: cleanEnv(env), maxBuffer: 64 * 1024 * 1024, windowsHide: true });
    pending.child.stdin.end(input ?? "");
    return (await pending).stdout;
  } catch (error) {
    const why = String(error.stderr || error.code || "error").replace(/postgres(?:ql)?:\/\/\S+/g, "<url>");
    throw new Error(`${name}: ${why.trim().slice(0, 1500)}`);
  }
}

// libpq's variables instead of the URL in the arguments, which any process of
// the PC can read in the task list.
function libpqEnv(url) {
  const u = new URL(url);
  // Any other parameter (?host=, ?options=…) would take the site somewhere else
  // than where these tools have looked.
  const odd = [...u.searchParams.keys()].filter((name) => !["sslmode", "channel_binding"].includes(name));
  if (odd.length) throw new Error(`esa dirección lleva parámetros que no se admiten: ${odd.join(", ")}`);
  return {
    PGHOST: u.hostname.replace(/^\[|\]$/g, ""),
    PGPORT: u.port || "5432",
    PGUSER: decodeURIComponent(u.username),
    PGPASSWORD: decodeURIComponent(u.password),
    PGDATABASE: decodeURIComponent(u.pathname.slice(1)),
    PGSSLMODE: u.searchParams.get("sslmode") ?? (isLocalUrl(url) ? "prefer" : "require"),
  };
}

const query = (url, sql) =>
  tool("psql", ["-X", "-At", "-v", "ON_ERROR_STOP=1", "-f", "-"], { env: libpqEnv(url), input: sql });

function opensslPath() {
  const git = join(process.env.ProgramFiles ?? "C:\\Program Files", "Git", "usr", "bin", "openssl.exe");
  return process.platform === "win32" && existsSync(git) ? git : "openssl";
}

// src/lib/db.ts demands a verified certificate, and stays as it is: the bench
// brings its own, which Node trusts through NODE_EXTRA_CA_CERTS.
async function makeCertificate(dir) {
  const config = join(dir, "cert.cnf");
  writeFileSync(
    config,
    "[req]\ndistinguished_name=dn\nx509_extensions=ext\nprompt=no\n[dn]\nCN=localhost\n" +
      "[ext]\nsubjectAltName=DNS:localhost,IP:127.0.0.1\nbasicConstraints=critical,CA:TRUE\n",
  );
  await run(
    opensslPath(),
    ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "2", "-config", config,
      "-keyout", join(dir, "server.key"), "-out", join(dir, "server.crt")],
    { windowsHide: true },
  );
  return join(dir, "server.crt");
}

const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === "EPERM";
  }
};

function destroy(dir) {
  const data = join(dir, "data");
  if (existsSync(join(data, "postmaster.pid"))) {
    spawnSync(pg("pg_ctl"), ["stop", "-D", data, "-m", "immediate", "-w", "-t", "20"], {
      env: cleanEnv(),
      stdio: "ignore",
      windowsHide: true,
    });
  }
  try {
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  } catch (error) {
    // Something still holds a file: signed again, for the next sweep.
    writeFileSync(join(dir, "owner.pid"), String(process.pid));
    console.warn(`[banco] no se ha podido borrar ${dir}: ${error.code}`);
  }
}

/** A megatest killed from outside leaves its bench behind: the next one clears it. */
export function sweepLeftovers(root = tmpdir(), isAlive = alive, remove = destroy) {
  const gone = [];
  for (const name of readdirSync(root)) {
    if (!name.startsWith(PREFIX)) continue;
    const dir = join(root, name);
    let owner;
    try {
      owner = Number(readFileSync(join(dir, "owner.pid"), "utf8"));
    } catch {
      continue; // not one of ours, or being created right now
    }
    if (!Number.isInteger(owner) || owner <= 0 || isAlive(owner)) continue;
    remove(dir);
    gone.push(dir);
  }
  return gone;
}

/**
 * Starts the bench. With `photo`, the database `mma_banco` holds it and is read
 * with a role that cannot write, as the real one. `mma_test` is always there,
 * empty, for the tests that create their own tables.
 */
export async function startBanco({ photo } = {}) {
  if (!existsSync(pg("initdb"))) {
    throw new Error(`no está el Postgres 18 portable en ${PG_BIN} (o dilo con PG18_BIN)`);
  }
  sweepLeftovers();
  const dir = mkdtempSync(join(tmpdir(), PREFIX));
  writeFileSync(join(dir, "owner.pid"), String(process.pid));
  let stopped = false;
  const stop = () => {
    if (stopped) return;
    stopped = true;
    process.off("exit", stop);
    destroy(dir);
  };
  // process.exit() in the middle, an exception, or Ctrl+C.
  process.on("exit", stop);
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) process.once(signal, () => process.exit(130));

  try {
    const data = join(dir, "data");
    // All settled, not the first failure: initdb must not go on writing in a
    // folder that is being deleted.
    const made = await Promise.allSettled([
      pickFreePort({ from: 56100, to: 56900 }),
      makeCertificate(dir),
      tool("initdb", ["-D", data, "-U", "postgres", "-A", "trust", "-E", "UTF8", "--no-sync",
        "--locale-provider=builtin", "--builtin-locale=C.UTF-8", "--locale=C"]),
    ]);
    const failed = made.find((step) => step.status === "rejected");
    if (failed) throw failed.reason;
    const [port, cert] = made.map((step) => step.value);
    if (!port) throw new Error("no hay ningún puerto libre para el Postgres de pruebas");
    const slash = (path) => path.replaceAll("\\", "/");
    writeFileSync(
      join(data, "postgresql.auto.conf"),
      [
        "listen_addresses = 'localhost'",
        `port = ${port}`,
        "ssl = on",
        `ssl_cert_file = '${slash(cert)}'`,
        `ssl_key_file = '${slash(join(dir, "server.key"))}'`,
        // As Neon: CURRENT_DATE must change day when it does there.
        "timezone = 'GMT'",
        "log_timezone = 'GMT'",
        // It is thrown away in minutes.
        "fsync = off",
        "synchronous_commit = off",
        "full_page_writes = off",
        "max_connections = 60",
      ].join("\n") + "\n",
    );
    const started = spawnSync(
      pg("pg_ctl"),
      ["start", "-D", data, "-l", join(dir, "postgres.log"), "-w", "-t", "60"],
      { env: cleanEnv(), stdio: "ignore", windowsHide: true },
    );
    if (started.status !== 0) {
      const log = existsSync(join(dir, "postgres.log")) ? readFileSync(join(dir, "postgres.log"), "utf8") : "";
      throw new Error(`el Postgres de pruebas no arranca: ${log.slice(-800)}`);
    }

    const url = (db, user) => `postgresql://${user}@localhost:${port}/${db}`;
    await query(
      url("postgres", "postgres"),
      "CREATE DATABASE mma_test;\nCREATE DATABASE mma_banco;\nCREATE ROLE banco_ro LOGIN;\n",
    );
    const banco = { dir, cert, port, testUrl: url("mma_test", "postgres"), stop };
    if (!photo) return banco;

    const owner = url("mma_banco", "postgres");
    await query(owner, "CREATE EXTENSION unaccent;\nCREATE EXTENSION pg_trgm;\n");
    const toc = await tool("pg_restore", ["-l", photo]);
    const leaked = privateEntries(toc);
    if (leaked.length) throw new Error("la foto lleva datos privados (contact_messages o neon_auth): no se usa");
    const list = join(dir, "foto.toc");
    writeFileSync(list, restorableToc(toc));
    const restore = ["-L", list, "--no-owner", "--no-privileges", "--exit-on-error"];
    const tables = await tool("pg_restore", [...restore, "--section=pre-data", "-f", "-", photo]);
    await query(owner, withoutNeonMarks(tables));
    for (const section of ["data", "post-data"]) {
      await tool("pg_restore", [...restore, `--section=${section}`, "-d", "mma_banco", "-j", "4", photo], {
        env: libpqEnv(owner),
      });
    }
    await query(
      owner,
      "GRANT USAGE ON SCHEMA public TO banco_ro;\nGRANT SELECT ON ALL TABLES IN SCHEMA public TO banco_ro;\nANALYZE;\n",
    );
    return { ...banco, ownerUrl: owner, photoUrl: url("mma_banco", "banco_ro") };
  } catch (error) {
    stop();
    throw error;
  }
}

// One line per column, index, constraint, view and function of `public`, minus
// what the photo leaves out on purpose. Extension members do not count.
const OUT = "c.relname !~ '(^contact_messages$|_bak_|_swap_)'";
const FINGERPRINT = `
SELECT line FROM (
  SELECT 'columna ' || c.relname || '.' || a.attname || ' ' || format_type(a.atttypid, a.atttypmod)
         || CASE WHEN a.attnotnull THEN ' not null' ELSE '' END || ' ' || a.attidentity::text || a.attgenerated::text
         || coalesce(' default ' || pg_get_expr(d.adbin, d.adrelid), '') AS line
    FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid
    LEFT JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
   WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p', 'v', 'm')
     AND a.attnum > 0 AND NOT a.attisdropped AND ${OUT}
  UNION ALL
  SELECT 'indice ' || pg_get_indexdef(i.indexrelid) FROM pg_index i JOIN pg_class c ON c.oid = i.indrelid
   WHERE c.relnamespace = 'public'::regnamespace AND ${OUT}
  UNION ALL
  SELECT 'restriccion ' || c.relname || '.' || k.conname || ' ' || pg_get_constraintdef(k.oid)
    FROM pg_constraint k JOIN pg_class c ON c.oid = k.conrelid
   WHERE c.relnamespace = 'public'::regnamespace AND ${OUT}
  UNION ALL
  SELECT 'vista ' || c.relname || ' ' || pg_get_viewdef(c.oid) FROM pg_class c
   WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('v', 'm') AND ${OUT}
  UNION ALL
  SELECT 'disparador ' || pg_get_triggerdef(t.oid) FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid
   WHERE c.relnamespace = 'public'::regnamespace AND NOT t.tgisinternal AND ${OUT}
  UNION ALL
  SELECT 'funcion ' || pg_get_functiondef(p.oid) FROM pg_proc p
   WHERE p.pronamespace = 'public'::regnamespace AND p.prokind IN ('f', 'p')
     AND NOT EXISTS (SELECT 1 FROM pg_depend x WHERE x.objid = p.oid AND x.deptype = 'e')
) todo ORDER BY line COLLATE "C";
`;

/** What one schema has and the other does not. */
export function schemaDiff(real, local) {
  const lines = (text) => new Set(text.split(/\r?\n/).filter(Boolean));
  const [a, b] = [lines(real), lines(local)];
  return [
    ...[...a].filter((line) => !b.has(line)).map((line) => `falta en la foto: ${line}`),
    ...[...b].filter((line) => !a.has(line)).map((line) => `sobra en la foto: ${line}`),
  ];
}

/** The real database, for --base-real and renovar: DATABASE_URL, or the one in .env.local. */
export function realUrl() {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  // A worktree has no .env.local of its own: the main folder's.
  for (const dir of [APP, join(homedir(), "Projects", "mma-app")]) {
    const file = join(dir, ".env.local");
    if (!existsSync(file)) continue;
    const value = readFileSync(file, "utf8").match(/^DATABASE_URL=(.*)$/m)?.[1];
    if (value) return value.trim().replace(/^(["'])(.*)\1$/, "$2");
  }
  throw new Error("no hay DATABASE_URL (ni en el entorno ni en .env.local)");
}

const PERMISSIONS = `
SELECT 'escribe ' || c.relname FROM pg_class c
 WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p')
   AND (has_table_privilege(c.oid, 'DELETE, TRUNCATE') OR has_any_column_privilege(c.oid, 'INSERT, UPDATE'))
UNION ALL
SELECT 'ejecuta como su autor ' || p.proname FROM pg_proc p
 WHERE p.pronamespace = 'public'::regnamespace AND p.prosecdef AND has_function_privilege(p.oid, 'EXECUTE')
UNION ALL
SELECT 'lee ' || n.nspname || '.' || c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
 WHERE c.relkind IN ('r', 'p') AND (n.nspname = 'neon_auth' OR c.relname = 'contact_messages')
   AND has_schema_privilege(n.oid, 'USAGE') AND has_any_column_privilege(c.oid, 'SELECT');
`;

/** Throws unless this connection string can only read, and not the contact messages. */
export async function assertReadOnly(url) {
  const power = (await tool("psql", ["-X", "-At", "-v", "ON_ERROR_STOP=1", "-f", "-"], {
    env: { ...libpqEnv(url), PGOPTIONS: "-c default_transaction_read_only=on" },
    input: PERMISSIONS,
  })).trim();
  if (!power) return;
  throw new Error(
    `esa llave puede de más (${power.split(/\r?\n/).length} permisos: escribir o leer mensajes). ` +
      "Usa la de solo lectura, la DATABASE_URL de mma-app/.env.local",
  );
}

/** Takes a new photo, loads it, compares its schema with the real one, and only then replaces the old one. */
export async function renovar({ url = realUrl(), dir = BANCO_DIR, log = console.log } = {}) {
  const readOnly = { ...libpqEnv(url), PGOPTIONS: "-c default_transaction_read_only=on" };
  const ask = (sql) => tool("psql", ["-X", "-At", "-v", "ON_ERROR_STOP=1", "-f", "-"], { env: readOnly, input: sql });

  await assertReadOnly(url);

  mkdirSync(dir, { recursive: true });
  const stamp = new Date().toISOString().replace(/\D/g, "").slice(0, 14);
  const archivo = `foto-${stamp}.dump`;
  const temp = join(dir, `${archivo}.${process.pid}.parcial`);
  try {
    log("· Leyendo la base real (solo lectura)…");
    const real = await ask(FINGERPRINT);
    await tool(
      "pg_dump",
      // The sequences come without their value: the read-only role cannot see it, and nobody inserts here.
      ["-Fc", "-n", "public", "--no-owner", "--no-privileges", "--exclude-table-data=public.*_seq",
        ...EXCLUDED.flatMap((t) => ["-T", `public.${t}`]), "-f", temp],
      { env: readOnly },
    );
    log("· Cargándola en este PC y comparando el esquema…");
    const banco = await startBanco({ photo: temp });
    let info;
    try {
      const diff = schemaDiff(real, await query(banco.ownerUrl, FINGERPRINT));
      if (diff.length) throw new Error(`el esquema no coincide:\n  ${diff.slice(0, 10).join("\n  ")}`);
      const counts = await query(
        banco.ownerUrl,
        "SELECT json_object_agg(t.relname, (xpath('/row/c/text()', query_to_xml(format('SELECT count(*) AS c FROM %I', t.relname), false, true, '')))[1]::text::int ORDER BY t.relname) FROM pg_class t WHERE t.relnamespace = 'public'::regnamespace AND t.relkind = 'r';",
      );
      const next = (
        await query(
          banco.ownerUrl,
          "SELECT min(e.event_date)::date FROM events e WHERE e.event_date >= current_date AND EXISTS (SELECT 1 FROM fights f WHERE f.event_id = e.id AND f.method IS NULL AND f.status IS DISTINCT FROM 'cancelled' AND f.fighter_blue_id IS NOT NULL);",
        )
      ).trim();
      info = { archivo, hecha: new Date().toISOString(), proximoEvento: next, filas: JSON.parse(counts) };
    } finally {
      banco.stop();
    }
    const problem = photoProblem(info);
    if (problem) throw new Error(problem);
    renameSync(temp, join(dir, archivo));
    writeFileSync(join(dir, "foto.json.parcial"), `${JSON.stringify(info, null, 2)}\n`);
    renameSync(join(dir, "foto.json.parcial"), join(dir, "foto.json"));
    // Only the photos this script made, and only once the new one is in place.
    for (const name of readdirSync(dir)) {
      if (/^foto-\d{14}\.dump$/.test(name) && name !== archivo) rmSync(join(dir, name), { force: true });
    }
    return info;
  } finally {
    rmSync(temp, { force: true });
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv[2] !== "renovar") {
    console.error("Uso: npm run banco:renovar");
    process.exit(1);
  }
  try {
    const info = await renovar();
    const rows = Object.values(info.filas).reduce((sum, n) => sum + n, 0);
    console.log(
      `✓ Foto nueva: ${Object.keys(info.filas).length} tablas, ${rows.toLocaleString("es")} filas. ` +
        `Vale hasta el ${info.proximoEvento}.\n  ${join(BANCO_DIR, info.archivo)}`,
    );
  } catch (error) {
    console.error(`✗ No se ha renovado la foto: ${error.message}`);
    process.exit(1);
  }
}
