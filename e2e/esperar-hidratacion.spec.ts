import { expect, test } from "@playwright/test";

import { esperarHidratacion } from "./helpers";

// [d-9] esperarHidratacion, against React's BATCHED reveal of streamed Suspense
// boundaries (React 19.2, Next 16). A boundary whose content streams in after
// the fallback's first frame is not swapped in at once: its finished HTML waits
// in a <div hidden id="S:n"> and `$RC` reveals it up to 300 ms later, often
// after the `load` that page.goto waits for. Until d-9 the parser stalled on
// next-themes' inline script until the CSS arrived, so the content was revealed
// before the first paint and that wait never showed; since d-9 «/en-vivo
// (previa)» measured the root fallback (the home's skeleton, «Cargando la
// portada…») in 4 of 8 runs: 0 rows instead of 12.
//
// The page here is that state by hand, as React's script leaves it: the
// fallback on screen, the content in the hidden segment, the reveal 600 ms later.

test("esperarHidratacion no vuelve mientras React tiene contenido listo sin revelar", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "escritorio-dark", "no depende del ancho: basta un proyecto");
  await page.setContent(`<!DOCTYPE html>
<html class="dark"><body><main>
<!--$?--><template id="B:0"></template><p role="status">Cargando la portada…</p><!--/$-->
</main>
<div hidden id="S:0"><div id="real">La cartelera</div></div>
<script>
  setTimeout(() => {
    const segment = document.getElementById("S:0");
    const template = document.getElementById("B:0");
    const start = template.previousSibling;
    let node = template;
    while (node && !(node.nodeType === 8 && node.data === "/$")) {
      const next = node.nextSibling;
      node.remove();
      node = next;
    }
    while (segment.firstChild) node.parentNode.insertBefore(segment.firstChild, node);
    segment.remove();
    start.data = "$";
  }, 600);
</script>
</body></html>`);

  await esperarHidratacion(page);

  expect(await page.locator("#real").isVisible(), "volvió con la cartelera aún escondida en S:0").toBe(true);
  await expect(page.getByRole("status")).toHaveCount(0);
});
