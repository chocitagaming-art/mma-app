import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { Client } from "pg";
import { afterEach, describe, expect, it } from "vitest";

import {
  assertReadOnly,
  isLocalUrl,
  PG_BIN,
  photoProblem,
  privateEntries,
  readPhoto,
  restorableToc,
  schemaDiff,
  startBanco,
  sweepLeftovers,
  withoutNeonMarks,
} from "./banco.mjs";
import { answers } from "./megatest-lib.mjs";

const temps = [];
function tempDir() {
  const dir = mkdtempSync(join(tmpdir(), "banco-test-"));
  temps.push(dir);
  return dir;
}
afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe("isLocalUrl", () => {
  it.each([
    ["postgresql://a@localhost:5432/b", true],
    ["postgresql://a:b@127.0.0.1/b", true],
    ["postgresql://a@[::1]:1/b", true],
    ["postgresql://a:b@ep-x.eu.aws.neon.tech/b", false],
    // both win over the host of the URL
    ["postgresql://a@localhost/b?host=ep-x.neon.tech", false],
    ["postgresql://a@localhost/b?hostaddr=1.2.3.4", false],
    ["postgresql://a@localhost.neon.tech/b", false],
    ["", false],
    [undefined, false],
  ])("%s → %s", (url, want) => expect(isLocalUrl(url)).toBe(want));
});

describe("photoProblem · foto-caducada", () => {
  const info = { proximoEvento: "2027-01-16" };
  it("good until the day of its next event, that day included", () => {
    expect(photoProblem(info, "2027-01-02")).toBeNull();
    expect(photoProblem(info, "2027-01-16")).toBeNull();
    expect(photoProblem(info, "2027-01-17")).toContain("ha caducado");
  });
  it("no photo, or one that does not say, is no good", () => {
    expect(photoProblem(null)).toContain("no hay ninguna foto");
    expect(photoProblem({ proximoEvento: "" })).toContain("no dice");
  });
});

describe("the photo's contents", () => {
  const TOC = [
    "; Archive created at 2027-01-02",
    "5; 2615 2200 SCHEMA - public pg_database_owner",
    "3500; 0 0 COMMENT - SCHEMA public pg_database_owner",
    "220; 1259 16500 TABLE public fights neondb_owner",
    "3400; 0 16500 TABLE DATA public fights neondb_owner",
  ].join("\n");

  it("sin-datos-personales: contact messages and accounts are spotted", () => {
    expect(privateEntries(TOC)).toEqual([]);
    const bad = `${TOC}\n221; 1259 1 TABLE public contact_messages x\n222; 1259 2 TABLE neon_auth user x`;
    expect(privateEntries(bad)).toHaveLength(2);
  });

  it("everything is restored but `public` itself, which a new database already has", () => {
    const out = restorableToc(TOC);
    expect(out).not.toContain("SCHEMA");
    expect(out).toContain("TABLE public fights");
    expect(out).toContain("TABLE DATA public fights");
  });

  it("only Neon's own mark goes: any other column option stays", () => {
    const keep = "ALTER TABLE ONLY public.events ALTER COLUMN name SET (n_distinct=5);";
    const mark = "ALTER TABLE ONLY public.events ALTER COLUMN tier SET (pg_attver=1485411720);";
    expect(withoutNeonMarks(`${mark}\n${keep}\n`).trim()).toBe(keep);
  });

  it("esquema-igual: what is missing and what is left over, both said", () => {
    expect(schemaDiff("a\nb\n", "a\r\nb\r\n")).toEqual([]);
    expect(schemaDiff("a\nb", "a\nc")).toEqual(["falta en la foto: b", "sobra en la foto: c"]);
  });
});

describe("sweepLeftovers", () => {
  it("clears only the benches whose megatest is dead", () => {
    const root = tempDir();
    for (const [name, pid] of [["mma-banco-viva", "11"], ["mma-banco-muerta", "22"], ["otra-cosa", "22"]]) {
      mkdirSync(join(root, name));
      writeFileSync(join(root, name, "owner.pid"), pid);
    }
    mkdirSync(join(root, "mma-banco-naciendo"));
    const gone = sweepLeftovers(root, (pid) => pid === 11);
    expect(gone).toEqual([join(root, "mma-banco-muerta")]);
    expect(readdirSync(root).sort()).toEqual(["mma-banco-naciendo", "mma-banco-viva", "otra-cosa"]);
  });
});

// The real thing. GitHub has no portable Postgres 18: there it is skipped.
const hasPg = existsSync(join(PG_BIN, process.platform === "win32" ? "initdb.exe" : "initdb"));
const mine = () => readdirSync(tmpdir()).filter((name) => name.startsWith("mma-banco-"));
const ask = async (banco, connectionString, sql) => {
  const { readFileSync } = await import("node:fs");
  const client = new Client({
    connectionString,
    // As src/lib/db.ts: the certificate is verified.
    ssl: { rejectUnauthorized: true, ca: readFileSync(banco.cert, "utf8") },
  });
  await client.connect();
  try {
    return (await client.query(sql)).rows;
  } finally {
    await client.end();
  }
};

describe.skipIf(!hasPg)("startBanco, for real", () => {
  it("a key that can write, even one column, is refused; one that only reads is not", { timeout: 60_000 }, async () => {
    const banco = await startBanco();
    try {
      await ask(
        banco,
        banco.testUrl,
        "CREATE TABLE t (a int, b int); GRANT SELECT ON t TO banco_ro; CREATE ROLE una LOGIN; GRANT UPDATE (b) ON t TO una; " +
          "CREATE TABLE contact_messages (id int, email text); CREATE ROLE cotilla LOGIN; GRANT SELECT (email) ON contact_messages TO cotilla",
      );
      const as = (role) => banco.testUrl.replace("postgres@", `${role}@`);
      await expect(assertReadOnly(as("banco_ro"))).resolves.toBeUndefined();
      await expect(assertReadOnly(as("una"))).rejects.toThrow(/puede de más/);
      await expect(assertReadOnly(as("cotilla"))).rejects.toThrow(/puede de más/);
      await expect(assertReadOnly(banco.testUrl)).rejects.toThrow(/puede de más/);
      await expect(assertReadOnly(`${as("banco_ro")}?host=ep-x.neon.tech`)).rejects.toThrow(/no se admiten: host/);
    } finally {
      banco.stop();
    }
  });

  it("limpia-al-fallar: a photo that cannot be read leaves nothing behind", { timeout: 60_000 }, async () => {
    const before = mine();
    await expect(startBanco({ photo: join(tempDir(), "no-existe.dump") })).rejects.toThrow(/pg_restore/);
    expect(mine().filter((name) => !before.includes(name))).toEqual([]);
  });

  const photo = readPhoto();
  it.skipIf(!photo)("the photo is read, never written, and all goes at the end", { timeout: 90_000 }, async () => {
    const banco = await startBanco({ photo: photo.ruta });
    try {
      expect(isLocalUrl(banco.photoUrl)).toBe(true);
      const [row] = await ask(
        banco,
        banco.photoUrl,
        "SELECT (SELECT count(*)::int FROM fights) AS fights, current_setting('timezone') AS tz, to_regclass('contact_messages') AS private, unaccent('Conceição') AS plain",
      );
      expect(row).toEqual({ fights: photo.filas.fights, tz: "GMT", private: null, plain: "Conceicao" });
      await expect(ask(banco, banco.photoUrl, "DELETE FROM fights")).rejects.toThrow(/permi/i);
      await expect(ask(banco, banco.photoUrl, "CREATE TABLE public.x (a int)")).rejects.toThrow(/permi/i);
    } finally {
      banco.stop();
    }
    expect(existsSync(banco.dir)).toBe(false);
    expect(await answers(banco.port, "127.0.0.1")).toBe(false);
  });
});
