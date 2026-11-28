import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import ContactoPage from "@/app/contacto/page";

// /contacto in the Retransmisión design (s22, final/contacto.html): the title
// over the cage, the form on a plate as the protagonist and the «Antes de
// escribir» column. The behaviour (errors, sending, sent) is measured in
// e2e/contacto.spec.ts; here, what the server writes.

const html = renderToStaticMarkup(ContactoPage());
const texto = html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

describe("/contacto", () => {
  it("has one h1, «Contacto», over the cage band", () => {
    expect(html.match(/<h1\b/g) ?? []).toHaveLength(1);
    expect(html).toMatch(/<section class="band jaula air encendida ph" aria-labelledby="contacto-h1">/);
    expect(html).toContain('<h1 class="ph__h" id="contacto-h1">Contacto</h1>');
  });

  it("the form sits on a plate, with the three fields and their limits", () => {
    expect(html).toMatch(/<form[^>]*class="formp"[^>]*novalidate/i);
    expect(html).toMatch(/<input[^>]*class="inp"[^>]*id="nombre"[^>]*maxLength="80"/);
    expect(html).toMatch(/<input[^>]*class="inp"[^>]*id="email"[^>]*maxLength="160"/);
    expect(html).toMatch(/<textarea[^>]*class="inp"[^>]*id="mensaje"[^>]*minLength="10"[^>]*maxLength="2000"/);
  });

  it("the counter starts at «0 / 2.000» and is announced", () => {
    expect(html).toMatch(/<span[^>]*aria-live="polite"[^>]*>0 \/ 2\.000<\/span>/);
  });

  it("the help under the message is tied to the field", () => {
    expect(html).toMatch(/<textarea[^>]*aria-describedby="mensaje-ayuda"/);
    expect(html).toContain('id="mensaje-ayuda"');
  });

  it("keeps the robot trap out of reach", () => {
    const trap = html.match(/<div class="trap" aria-hidden="true">.*?<\/div>/)?.[0] ?? "";
    expect(trap).toContain('<label for="web">No rellenes esto</label>');
    const input = trap.match(/<input\s[^>]*>/)?.[0] ?? "";
    for (const attr of ['id="web"', 'name="web"', 'tabindex="-1"', 'autocomplete="off"']) {
      expect(input.toLowerCase()).toContain(attr);
    }
  });

  it("«Enviar mensaje» is the red action, with its arrow", () => {
    expect(html).toMatch(/<button class="btn btn--go" type="submit"><span>Enviar mensaje<\/span> ?<svg class="ico"/);
  });

  it("the «Antes de escribir» column keeps its three points and the privacy link", () => {
    expect(html).toContain('<aside class="side" aria-label="Antes de escribir">');
    for (const h of ["Si vienes por un dato mal", "Qué se guarda", "Un aviso honesto"]) {
      expect(html).toContain(`<h2>${h}</h2>`);
    }
    expect(html).toMatch(/<a href="\/privacidad">política de privacidad<\/a>/);
  });

  it("does not ask for a subject the form does not have", () => {
    // It said «dilo en el asunto del mensaje»: there is no subject field.
    expect(texto).not.toContain("asunto");
    expect(texto).toContain("dilo al principio del mensaje");
  });
});
