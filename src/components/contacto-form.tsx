"use client";

import { useEffect, useRef, useState } from "react";

import { ArrowIcon } from "@/components/broadcast/arrow-icon";
import { contadorMensaje, erroresDeCampos, LIMITES, type ErroresDeCampos } from "@/lib/contacto";

// Formulario de /contacto. Cliente porque necesita estado (enviando, error,
// enviado) y porque así la página en sí sigue siendo estática salvo el POST.
//
// La validación de aquí es una COMODIDAD, no la puerta: quien quiera se la
// salta con `curl`. La que manda es la de `/api/contacto`, y detrás están los
// CHECK de la tabla. Esta solo evita el viaje de ida y vuelta cuando el fallo
// es evidente.
//
// Retransmisión design (s22, final/contacto.html): the form on a plate, fields
// one step lower; a wrong field gets an ink frame, a hollow ✗ and the words,
// never red; while sending the button keeps its colour and a line runs under it.

type Estado = "escribiendo" | "enviando" | "enviado";

function MissIcon() {
  return (
    <svg className="ico" aria-hidden="true" viewBox="0 0 24 24">
      <path d="M17 7 7 17M7 7l10 10" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg className="ico" aria-hidden="true" viewBox="0 0 24 24">
      <path d="M20 6.5 9.5 17 4 11.5" />
    </svg>
  );
}

function FieldError({ id, text }: { id: string; text?: string }) {
  if (!text) {
    return null;
  }
  return (
    <p className="fld__err" id={id}>
      <MissIcon />
      <span>{text}</span>
    </p>
  );
}

export function ContactoForm() {
  const [estado, setEstado] = useState<Estado>("escribiendo");
  const [error, setError] = useState<string | null>(null);
  const [campos, setCampos] = useState<ErroresDeCampos>({});
  const [mensaje, setMensaje] = useState("");
  const emailRef = useRef<HTMLInputElement>(null);
  const mensajeRef = useRef<HTMLTextAreaElement>(null);
  const enviadoRef = useRef<HTMLDivElement>(null);
  // Set by «Escribir otro»: the message field takes the focus once it is back.
  const enfocarMensaje = useRef(false);

  // Focus follows the state: the confirmation when it arrives, the message
  // field after «Escribir otro».
  useEffect(() => {
    if (estado === "enviado") {
      enviadoRef.current?.focus();
    } else if (enfocarMensaje.current) {
      enfocarMensaje.current = false;
      mensajeRef.current?.focus();
    }
  }, [estado]);

  async function enviar(evento: React.FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (estado === "enviando") {
      return;
    }
    const datos = new FormData(evento.currentTarget);

    const errores = erroresDeCampos({ email: datos.get("email"), mensaje: datos.get("mensaje") });
    setCampos(errores);
    setError(null);
    if (errores.email || errores.mensaje) {
      (errores.email ? emailRef : mensajeRef).current?.focus();
      return;
    }

    setEstado("enviando");
    try {
      const respuesta = await fetch("/api/contacto", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          nombre: datos.get("nombre"),
          email: datos.get("email"),
          mensaje: datos.get("mensaje"),
          web: datos.get("web"),
        }),
      });
      const json = (await respuesta.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
      };
      if (!respuesta.ok || !json.ok) {
        setError(json.error ?? "No se pudo enviar el mensaje. Inténtalo más tarde.");
        setEstado("escribiendo");
        return;
      }
      setEstado("enviado");
    } catch {
      setError("No se pudo conectar. Comprueba tu conexión e inténtalo de nuevo.");
      setEstado("escribiendo");
    }
  }

  // Once a field is marked, it is checked again as the visitor types.
  function revisar(campo: keyof ErroresDeCampos, valor: string) {
    if (!campos[campo]) {
      return;
    }
    // Each field is judged on its own, so only this one's verdict is kept.
    setCampos((prev) => ({ ...prev, [campo]: erroresDeCampos({ [campo]: valor })[campo] }));
  }

  if (estado === "enviado") {
    return (
      <div className="sent" role="status" tabIndex={-1} ref={enviadoRef}>
        <span className="sent__mark" aria-hidden="true">
          <CheckIcon />
        </span>
        <div>
          <h2 className="sent__h">Mensaje enviado</h2>
          <p>
            Gracias. Se lee todo, aunque contestar puede llevar unos días: detrás de
            esto no hay un equipo de soporte, hay una persona.
          </p>
          <button
            className="btn btn--line"
            type="button"
            onClick={() => {
              setMensaje("");
              setCampos({});
              setError(null);
              enfocarMensaje.current = true;
              setEstado("escribiendo");
            }}
          >
            <span>Escribir otro</span> <ArrowIcon />
          </button>
        </div>
      </div>
    );
  }

  const enviando = estado === "enviando";

  return (
    <form onSubmit={enviar} className="formp" noValidate>
      <div className="formp__row">
        <div className="fld">
          <label htmlFor="nombre">
            Nombre <small>(opcional)</small>
          </label>
          <input
            className="inp"
            id="nombre"
            name="nombre"
            type="text"
            maxLength={LIMITES.nombreMax}
            autoComplete="name"
            placeholder="Cómo quieres que te llame"
            readOnly={enviando}
          />
        </div>

        <div className="fld">
          <label htmlFor="email">Tu correo</label>
          <input
            ref={emailRef}
            className="inp"
            id="email"
            name="email"
            type="email"
            required
            maxLength={LIMITES.emailMax}
            autoComplete="email"
            inputMode="email"
            placeholder="Para poder contestarte"
            readOnly={enviando}
            aria-invalid={campos.email ? true : undefined}
            aria-describedby={campos.email ? "email-err" : undefined}
            onChange={(e) => revisar("email", e.target.value)}
          />
          <FieldError id="email-err" text={campos.email} />
        </div>
      </div>

      <div className="fld">
        <label htmlFor="mensaje">Mensaje</label>
        <textarea
          ref={mensajeRef}
          className="inp"
          id="mensaje"
          name="mensaje"
          required
          rows={8}
          minLength={LIMITES.mensajeMin}
          maxLength={LIMITES.mensajeMax}
          value={mensaje}
          onChange={(e) => {
            setMensaje(e.target.value);
            revisar("mensaje", e.target.value);
          }}
          placeholder="Un dato mal, una idea, un error que has visto…"
          readOnly={enviando}
          aria-invalid={campos.mensaje ? true : undefined}
          aria-describedby={campos.mensaje ? "mensaje-ayuda mensaje-err" : "mensaje-ayuda"}
        />
        <FieldError id="mensaje-err" text={campos.mensaje} />
        <div className="fld__foot">
          <p id="mensaje-ayuda">Si vienes por un dato mal, pega el enlace de la página donde lo has visto.</p>
          <span id="mensaje-cnt" aria-live="polite">
            {contadorMensaje(mensaje.length)}
          </span>
        </div>
      </div>

      {/* Trampa para robots: invisible para una persona, irresistible para un
          bot que rellena todo lo que encuentra. `tabIndex={-1}` y
          `autoComplete="off"` evitan que un teclado o el navegador lo toquen
          por accidente, y `aria-hidden` lo saca del lector de pantalla. */}
      <div className="trap" aria-hidden="true">
        <label htmlFor="web">No rellenes esto</label>
        <input id="web" name="web" type="text" tabIndex={-1} autoComplete="off" />
      </div>

      {error ? (
        <p className="alert" role="alert">
          {error}
        </p>
      ) : null}

      <div className="formp__act">
        <button
          className="btn btn--go"
          type="submit"
          aria-disabled={enviando ? true : undefined}
          data-busy={enviando ? "" : undefined}
        >
          <span>{enviando ? "Enviando…" : "Enviar mensaje"}</span> <ArrowIcon />
        </button>
        <p>Se guardan tu correo y tu mensaje, nada más.</p>
      </div>
    </form>
  );
}
