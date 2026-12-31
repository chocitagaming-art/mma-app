import { EventEmitter } from "node:events";

import { afterEach, beforeEach, expect, it, vi } from "vitest";

// [seg-5] pg's pool emits «error» when the base cuts a connection that was idle
// (a restart, Neon going to sleep). With nobody listening, Node throws it as an
// uncaughtException, which can take down the instance that is serving everybody.
// Found on 31-dic-2026 by stopping the base with the live page open.

const pools: EventEmitter[] = [];
const configs: { query_timeout?: number }[] = [];

vi.mock("pg", () => ({
  Pool: class extends EventEmitter {
    constructor(config: { query_timeout?: number }) {
      super();
      pools.push(this);
      configs.push(config);
    }
    async query() {
      return { rows: [] };
    }
  },
}));

beforeEach(() => {
  pools.length = 0;
  configs.length = 0;
  global.__mmaPool = undefined;
  global.__mmaWritePool = undefined;
  vi.stubEnv("DATABASE_URL", "postgres://x@localhost/x");
  vi.stubEnv("DATABASE_URL_WRITE", "postgres://x@localhost/x");
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  global.__mmaPool = undefined;
  global.__mmaWritePool = undefined;
});

it("una consulta sin respuesta se da por perdida a los 12 s, después de los 8 de Postgres", async () => {
  await (await import("@/lib/db")).sql("SELECT 1");
  expect(configs[0].query_timeout).toBe(12_000);
});

it.each([
  ["lectura", async () => (await import("@/lib/db")).sql("SELECT 1")],
  [
    "escritura",
    async () =>
      (await import("@/lib/db-write")).insertarMensajeDeContacto({ nombre: null, email: "a@example.com", mensaje: "x" }),
  ],
])("🔴 pool de %s: una conexión cortada en reposo se anota, no tumba el servidor", async (_name, use) => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  await use();
  expect(pools).toHaveLength(1);
  expect(() => pools[0].emit("error", new Error("terminating connection"))).not.toThrow();
  expect(log).toHaveBeenCalledTimes(1);
});
