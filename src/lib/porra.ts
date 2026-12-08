// [d-20] «¿Quién gana? Tú contra el modelo» (maqueta-envivo, Friday pane,
// «Fase 2»): the light porra of «La sala». The visitor picks a winner for each
// fight of the next card; the room keeps, beside each pick, the model's pick AS
// THE VISITOR LAST SAW IT while the porra was open (withPick stores it, and
// withModelNow brings it up to date on each visit before the close), so the
// Friday score line and Sunday's result always compare against the same
// favourite. On Sunday «La sala» tells who got more right: the visitor or the
// model.
//
// No account, no server: localStorage only, under one key per event
// («mmastatus:porra:<eventId>»). Every access is guarded (Safari's private
// mode throws on setItem): a storage that fails means «nothing remembered»,
// never an error on the page.
//
// Pure and dependency-free on purpose: the porra is a client island and must
// not drag lib/format.ts or the forecasts into the bundle. The display strings
// (surnames, the weight class in Spanish) come from the server as props.

export type PorraCorner = "red" | "blue";

/** What is kept in localStorage, one per event. */
export type PorraState = {
  v: 1;
  /** The visitor's pick per fight id. */
  picks: Record<string, PorraCorner>;
  /** The model's pick per fight id, as the visitor last saw it while the porra was open. */
  model: Record<string, PorraCorner>;
};

export const PORRA_PREFIX = "mmastatus:porra:";

export function porraKey(eventId: number): string {
  return `${PORRA_PREFIX}${eventId}`;
}

export const EMPTY_PORRA: PorraState = Object.freeze({ v: 1, picks: Object.freeze({}), model: Object.freeze({}) }) as PorraState;

const isCorner = (x: unknown): x is PorraCorner => x === "red" || x === "blue";

function cornersOf(x: unknown): Record<string, PorraCorner> | null {
  if (x == null || typeof x !== "object" || Array.isArray(x)) return null;
  const out: Record<string, PorraCorner> = {};
  for (const [id, c] of Object.entries(x)) {
    if (!/^\d+$/.test(id) || !isCorner(c)) return null;
    out[id] = c;
  }
  return out;
}

/**
 * The stored porra, validated: anything odd (bad JSON, another version, a
 * corner that is not red/blue, a fight id that is not a number) is dropped
 * whole, never half trusted. Null or empty → the empty porra.
 */
export function parsePorra(raw: string | null | undefined): PorraState {
  if (!raw) return EMPTY_PORRA;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return EMPTY_PORRA;
  }
  if (parsed == null || typeof parsed !== "object" || Array.isArray(parsed)) return EMPTY_PORRA;
  const p = parsed as { v?: unknown; picks?: unknown; model?: unknown };
  if (p.v !== 1) return EMPTY_PORRA;
  const picks = cornersOf(p.picks ?? {});
  const model = cornersOf(p.model ?? {});
  if (!picks || !model) return EMPTY_PORRA;
  return { v: 1, picks, model };
}

/**
 * A new state with this pick (the old one is not mutated). The model's pick
 * goes with it as it is NOW; with no model pick (no forecast, or «a la par»)
 * any older one for this fight is dropped: Sunday must not compare against a
 * pick the visitor did not see.
 */
export function withPick(state: PorraState, fightId: number, corner: PorraCorner, modelNow: PorraCorner | null): PorraState {
  const id = String(fightId);
  const model = { ...state.model };
  if (modelNow) model[id] = modelNow;
  else delete model[id];
  return { v: 1, picks: { ...state.picks, [id]: corner }, model };
}

/**
 * Picks close at closesAt (lib/live-porra.ts porraDeadline: when /en-vivo
 * stops being the room and becomes the night's preview). No time known: never
 * closed by the clock.
 */
export function isPorraClosed(nowMs: number, closesAt: string | null): boolean {
  if (!closesAt) return false;
  const at = Date.parse(closesAt);
  return Number.isFinite(at) && nowMs >= at;
}

// ── Friday: the score line ──────────────────────────────────────────────────

/** One fight of the porra, as the server hands it to the client. */
export type PorraBout = {
  fightId: number;
  /** Surnames, as the room prints them. */
  red: string;
  blue: string;
  /** «Estelar · Peso ligero», «Peso gallo»… (Spanish, from the server). */
  label: string;
  main: boolean;
  /** The model's favourite now: a corner, «even» (a la par) or null with no forecast. */
  model: PorraCorner | "even" | null;
};

/** The favourite a bout's model line shows, as a stored pick: a corner, or null («a la par», no forecast). */
const modelCorner = (m: PorraBout["model"]): PorraCorner | null => (m === "red" || m === "blue" ? m : null);

/**
 * The stored model picks brought up to the favourite the board shows NOW, for
 * the fights already picked (called while the porra is open). Null when
 * nothing changes, so the caller writes nothing. Without this, a favourite that
 * moved after the pick (this morning's preview, then the frozen forecast) made
 * Friday's line and Sunday's result compare against different picks.
 */
export function withModelNow(state: PorraState, bouts: readonly PorraBout[]): PorraState | null {
  let model: Record<string, PorraCorner> | null = null;
  for (const b of bouts) {
    const id = String(b.fightId);
    if (!state.picks[id]) continue;
    const now = modelCorner(b.model);
    if ((state.model[id] ?? null) === now) continue;
    model ??= { ...state.model };
    if (now) model[id] = now;
    else delete model[id];
  }
  return model ? { v: 1, picks: state.picks, model } : null;
}

export type PorraTally = {
  /** Fights picked (of this card). */
  picked: number;
  total: number;
  /** Picks on a fight where the model backs a corner. */
  comparable: number;
  /** …and of those, the ones that match the model. */
  same: number;
};

export function porraTally(state: PorraState, bouts: readonly PorraBout[]): PorraTally {
  let picked = 0;
  let comparable = 0;
  let same = 0;
  for (const b of bouts) {
    const pick = state.picks[String(b.fightId)];
    if (!pick) continue;
    picked++;
    const m = modelCorner(b.model);
    if (m) {
      comparable++;
      if (m === pick) same++;
    }
  }
  return { picked, total: bouts.length, comparable, same };
}

const SUNDAY = "El domingo, la sala te dice quién acertó más: tú o el modelo.";

/** The line under «N / total» (the mock-up's #po-t). */
export function porraText(t: PorraTally, closed: boolean): string {
  if (closed) {
    if (t.picked === 0) return "La porra ya está cerrada.";
    return `Porra cerrada: elegiste ${t.picked} de ${t.total}. ${SUNDAY}`;
  }
  if (t.picked === 0) return `Elige un ganador en cada combate. ${SUNDAY}`;
  if (t.comparable === 0) return `El modelo aún no tiene favorito en los que has elegido. ${SUNDAY}`;
  const against = t.comparable - t.same;
  return `Coincides con el modelo en ${t.same} de ${t.comparable}. ${
    against > 0 ? `En ${against} vas contra él: ahí se decide la porra.` : "De momento, vais juntos."
  }`;
}

// ── Sunday: who got more right ───────────────────────────────────────────────

export type PorraOutcome = "red" | "blue" | "draw" | "nc" | null;

/** One fight of the last night with its result, as the server hands it to the client. */
export type PorraResultBout = { fightId: number; red: string; blue: string; outcome: PorraOutcome };

export type PorraAgainst = {
  fightId: number;
  red: string;
  blue: string;
  /** The winner's surname. */
  winner: string;
  you: PorraCorner;
  model: PorraCorner;
  /** Who was right: exactly one of the two (the picks differ and there is a winner). */
  right: "you" | "model";
};

export type PorraResult = {
  you: { ok: number; n: number };
  /** The model on the same fights, where it backed a corner when the visitor chose. */
  model: { ok: number; n: number };
  /** Picked fights that ended in a draw or a no contest: they do not count. */
  excluded: number;
  /** «Dónde ibas contra el modelo»: the picks that differed from the model's, each with who was right. */
  against: PorraAgainst[];
};

/**
 * The visitor's picks against the real winners. Only fights with a winner
 * count; a draw or a no contest is out (and said); a fight with no result yet,
 * or not on the card any more, is left out. Null with no pick on this card.
 */
export function porraResult(state: PorraState, bouts: readonly PorraResultBout[]): PorraResult | null {
  let any = false;
  const you = { ok: 0, n: 0 };
  const model = { ok: 0, n: 0 };
  let excluded = 0;
  const against: PorraAgainst[] = [];
  for (const b of bouts) {
    const id = String(b.fightId);
    const pick = state.picks[id];
    if (!pick) continue;
    any = true;
    if (b.outcome === "draw" || b.outcome === "nc") {
      excluded++;
      continue;
    }
    if (b.outcome !== "red" && b.outcome !== "blue") continue;
    you.n++;
    if (pick === b.outcome) you.ok++;
    const m = state.model[id];
    if (!m) continue;
    model.n++;
    if (m === b.outcome) model.ok++;
    if (m !== pick) {
      against.push({
        fightId: b.fightId,
        red: b.red,
        blue: b.blue,
        winner: b.outcome === "red" ? b.red : b.blue,
        you: pick,
        model: m,
        right: pick === b.outcome ? "you" : "model",
      });
    }
  }
  return any ? { you, model, excluded, against } : null;
}

/** The verdict, only when both were counted on the same fights. */
export function porraVerdict(r: PorraResult): string | null {
  if (r.you.n === 0 || r.you.n !== r.model.n) return null;
  if (r.you.ok > r.model.ok) return "Le ganaste al modelo.";
  if (r.you.ok < r.model.ok) return "Esta vez ganó el modelo.";
  return "Empate con el modelo.";
}

// ── Storage ─────────────────────────────────────────────────────────────────

export type PorraStorage = Pick<Storage, "getItem" | "setItem">;

/** The raw stored value, or null (no storage, nothing stored, or the read throws). */
export function readPorraRaw(storage: PorraStorage | null | undefined, eventId: number): string | null {
  if (!storage) return null;
  try {
    return storage.getItem(porraKey(eventId));
  } catch {
    return null;
  }
}

/** Saves it; false when the storage is missing or throws (private mode, quota). Never throws. */
export function writePorra(storage: PorraStorage | null | undefined, eventId: number, state: PorraState): boolean {
  if (!storage) return false;
  try {
    storage.setItem(porraKey(eventId), JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}
