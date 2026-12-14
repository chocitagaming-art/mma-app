import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

// Unit tests: "node" por defecto, sin Next ni DOM; DOM (happy-dom) solo en los
// *.dom.test.tsx que lo piden con su comentario (ver abajo). El QA de UI en
// navegador real sigue siendo Playwright (e2e/).
export default defineConfig({
  test: {
    // Todo corre en "node". El DOM (happy-dom) es POR FICHERO y a propósito:
    // solo lo tiene el fichero que empieza con `// @vitest-environment happy-dom`
    // (las pruebas de componente montado, *.dom.test.tsx; la primera,
    // components/broadcast/ticker-shorts.dom.test.tsx, 11-dic). No se pone aquí
    // globalmente: el resto de la suite sigue igual y un test sin ese comentario
    // sigue sin `document`. 🪤 Vitest lee esa directiva en CUALQUIER comentario
    // del fichero de test, no solo en la primera línea: citarla en un test que
    // corre en "node" lo pasa a happy-dom sin avisar (11-dic: 17 rojos en
    // video-titles-callsites.test.ts, con import.meta.url ya sin esquema file:).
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
