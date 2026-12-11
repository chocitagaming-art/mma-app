import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

// Unit tests de lógica pura (sin Next ni DOM). El QA de UI se hace con Playwright.
export default defineConfig({
  test: {
    // Todo corre en "node". El DOM (happy-dom) es POR FICHERO y a propósito:
    // solo lo tiene el fichero que empieza con `// @vitest-environment happy-dom`
    // (las pruebas de componente montado, *.dom.test.tsx; la primera,
    // components/broadcast/ticker-shorts.dom.test.tsx, 11-dic). No se pone aquí
    // globalmente: el resto de la suite sigue igual y un test sin ese comentario
    // sigue sin `document`.
    environment: "node",
    // El `.tsx` está a propósito. Con el glob antiguo, solo `.ts`, un test de
    // componente añadido por descuido se IGNORABA EN SILENCIO y el megatest
    // seguía en verde: comprobado montando un proyecto de usar y tirar con este
    // mismo glob, un a.test.ts que pasa y un b.test.tsx con expect(1).toBe(2) →
    // "Test Files 1 passed". Con `.tsx` incluido, ese fichero se ejecuta; y si
    // monta algo sin pedir el DOM con el comentario de arriba, falla RUIDOSAMENTE
    // al no encontrar `document` en environment: "node", que es lo que se quiere:
    // el DOM se pide fichero a fichero, nunca llega por defecto.
    // scripts/: the megatest's own gate (scripts/megatest-lib.test.mjs), so that
    // the piece that says "green" cannot break without a red here.
    include: ["src/**/*.{test,spec}.{ts,tsx}", "scripts/**/*.test.mjs"],
  },
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
});
