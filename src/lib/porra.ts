// [d-20] «¿Quién gana? Tú contra el modelo» (maqueta-envivo, Friday pane,
// «Fase 2»): the light porra of «La sala». The visitor picks a winner for each
// fight of the next card; the room keeps, beside each pick, the model's pick AS
// THE VISITOR LAST SAW IT while the porra was open (withPick stores it, and
// withModelNow brings it up to date when a tab loads fresher card data before
// the close), so the Friday score line and Sunday's result compare against the
// same favourite. On Sunday «La sala» tells who got more right: the visitor or
// the model.
//
// v2 (Codex review, d-20): a pick is the FIGHTER, not only the corner. A data
// correction that swaps the corners of a fight (same fightId) used to flip the
// score; now the pick and the model's favourite carry the fighter id and are
// scored by the winner's id. The corner is kept beside it for the bouts whose
// fighter ids are unknown (EventBoutFighter.id can be null). Stored v1 porras
// (corners only) are still read: each corner is turned into its fighter with
// the current bout at load (migrateV1), so nobody's picks are lost.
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

/** One pick: the fighter (null when the card does not know their id) and the corner they had when picked. */
export type PorraPick = { corner: PorraCorner; fighter: number | null };

/** What is kept in localStorage, one per event. */
export type PorraState = {
  v: 2;
  /** The visitor's pick per fight id. */
  picks: Record<string, PorraPick>;
  /** The model's pick per fight id, as the visitor last saw it while the porra was open. */
  model: Record<string, PorraPick>;
};

/** The fighters of a bout, by corner (ids null or missing = unknown: the corner decides). */
export type PorraBoutIds = { fightId: number; redId?: number | null; blueId?: number | null };

export const PORRA_PREFIX = "mmastatus:porra:";

export function porraKey(eventId: number): string {
  return `${PORRA_PREFIX}${eventId}`;
}

export const EMPTY_PORRA: PorraState = Object.freeze({ v: 2, picks: Object.freeze({}), model: Object.freeze({}) }) as PorraState;

const isCorner = (x: unknown): x is PorraCorner => x === "red" || x === "blue";
const isFighterId = (x: unknown): x is number => typeof x === "number" && Number.isSafeInteger(x) && x > 0;

/** The fighter in that corner of the bout, or null when unknown. */
function fighterIn(b: PorraBoutIds | undefined, corner: PorraCorner): number | null {
  const id = corner === "red" ? b?.redId : b?.blueId;
  return id == null ? null : id;
}

/**
 * Where a stored pick stands on the bout as it is NOW: the corner of the
 * picked fighter (by id), so a corner swap does not flip it. Null when the
 * picked fighter is not in the bout any more (a replacement: the pick is not
 * counted). With no id on either side, the corner it was picked in.
 */
export function pickCorner(pick: PorraPick | undefined, b: PorraBoutIds): PorraCorner | null {
  if (!pick) return null;
  if (pick.fighter == null) return pick.corner;
  const red = fighterIn(b, "red");
  const blue = fighterIn(b, "blue");
  if (red === pick.fighter) return "red";
  if (blue === pick.fighter) return "blue";
  // The bout's ids are not all known: the stored corner is the best there is.
  if (red == null || blue == null) return pick.corner;
  return null;
}

/** A pick of `corner` in bout `b`, with its fighter when the card knows it. */
export function pickOf(b: PorraBoutIds, corner: PorraCorner): PorraPick {
  return { corner, fighter: fighterIn(b, corner) };
}

function picksOf(x: unknown): Record<string, PorraPick> | null {
  if (x == null || typeof x !== "object" || Array.isArray(x)) return null;
  const out: Record<string, PorraPick> = {};
  for (const [id, p] of Object.entries(x)) {
    if (!/^\d+$/.test(id) || p == null || typeof p !== "object" || Array.isArray(p)) return null;
    const { corner, fighter } = p as { corner?: unknown; fighter?: unknown };
    if (!isCorner(corner) || !(fighter === null || isFighterId(fighter))) return null;
    out[id] = { corner, fighter };
  }
  return out;
}

/** v1 stored corners only: each becomes the fighter in that corner of the current bout (unknown bout → by corner). */
function migrateV1(x: unknown, byId: Map<string, PorraBoutIds>): Record<string, PorraPick> | null {
  if (x == null || typeof x !== "object" || Array.isArray(x)) return null;
  const out: Record<string, PorraPick> = {};
  for (const [id, c] of Object.entries(x)) {
    if (!/^\d+$/.test(id) || !isCorner(c)) return null;
    out[id] = { corner: c, fighter: fighterIn(byId.get(id), c) };
  }
  return out;
}

/**
 * The stored porra, validated: anything odd (bad JSON, an unknown version, a
 * corner that is not red/blue, a fight id that is not a number, a fighter id
 * that is not a positive integer) is dropped whole, never half trusted. Null
 * or empty → the empty porra. A v1 porra is migrated with `bouts` (the card
 * the caller shows): its corners become those bouts' fighters.
 */
export function parsePorra(raw: string | null | undefined, bouts: readonly PorraBoutIds[] = []): PorraState {
  if (!raw) return EMPTY_PORRA;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return EMPTY_PORRA;
  }
  if (parsed == null || typeof parsed !== "object" || Array.isArray(parsed)) return EMPTY_PORRA;
  const p = parsed as { v?: unknown; picks?: unknown; model?: unknown };
  let picks: Record<string, PorraPick> | null;
  let model: Record<string, PorraPick> | null;
  if (p.v === 2) {
    picks = picksOf(p.picks ?? {});
    model = picksOf(p.model ?? {});
  } else if (p.v === 1) {
    const byId = new Map(bouts.map((b) => [String(b.fightId), b] as const));
    picks = migrateV1(p.picks ?? {}, byId);
    model = migrateV1(p.model ?? {}, byId);
  } else return EMPTY_PORRA;
  if (!picks || !model) return EMPTY_PORRA;
  return { v: 2, picks, model };
}

/**
 * A new state with this pick (the old one is not mutated). The model's pick
 * goes with it as it is NOW; with no model pick (no forecast, or «a la par»)
 * any older one for this fight is dropped: Sunday must not compare against a
 * pick the visitor did not see.
 */
export function withPick(state: PorraState, b: PorraBoutIds, corner: PorraCorner, modelNow: PorraCorner | null): PorraState {
  const id = String(b.fightId);
  const model = { ...state.model };
  if (modelNow) model[id] = pickOf(b, modelNow);
  else delete model[id];
  return { v: 2, picks: { ...state.picks, [id]: pickOf(b, corner) }, model };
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
export type PorraBout = PorraBoutIds & {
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

const samePick = (a: PorraPick | undefined, b: PorraPick | null) =>
  a == null ? b == null : b != null && a.corner === b.corner && a.fighter === b.fighter;

/**
 * The stored model picks brought up to the favourite the board shows NOW, for
 * the fights already picked (called while the porra is open). Null when
 * nothing changes, so the caller writes nothing. Without this, a favourite that
 * moved after the pick (this morning's preview, then the frozen forecast) made
 * Friday's line and Sunday's result compare against different picks.
 *
 * 🪤 Call it only when THIS tab's card data change (LivePorra: on load and on
 * a refresh, keyed by porraSyncKey), never in reaction to the stored state
 * changing: two tabs holding different favourites would each write theirs back
 * on the other's storage event, for ever.
 */
export function withModelNow(state: PorraState, bouts: readonly PorraBout[]): PorraState | null {
  let model: Record<string, PorraPick> | null = null;
  for (const b of bouts) {
    const id = String(b.fightId);
    if (!state.picks[id]) continue;
    const m = modelCorner(b.model);
    const now = m ? pickOf(b, m) : null;
    if (samePick(state.model[id], now)) continue;
    model ??= { ...state.model };
    if (now) model[id] = now;
    else delete model[id];
  }
  return model ? { v: 2, picks: state.picks, model } : null;
}

/**
 * What the model sync depends on: the event, the open/closed switch and the
 * favourites (with their fighters) THIS tab shows. Equal content → equal key,
 * so a re-render (another tab's write, a refresh with the same data) does not
 * sync again.
 */
export function porraSyncKey(eventId: number, bouts: readonly PorraBout[], closed: boolean): string {
  return `${eventId}|${closed ? 1 : 0}|${bouts.map((b) => `${b.fightId}:${b.model ?? "-"}:${b.redId ?? "-"}:${b.blueId ?? "-"}`).join(",")}`;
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
    const pick = pickCorner(state.picks[String(b.fightId)], b);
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
export type PorraResultBout = PorraBoutIds & { red: string; blue: string; outcome: PorraOutcome };

export type PorraAgainst = {
  fightId: number;
  red: string;
  blue: string;
  /** The winner's surname. */
  winner: string;
  /** Where the visitor's and the model's fighters stand on Sunday's card. */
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
 * The visitor's picks against the real winners, by FIGHTER (pickCorner: the
 * picked fighter's corner on Sunday's card, so a corner corrected after the
 * pick does not flip the score). Only fights with a winner count; a draw or a
 * no contest is out (and said); a fight with no result yet, not on the card
 * any more, or whose picked fighter is no longer in it, is left out. Null with
 * no pick on this card.
 */
export function porraResult(state: PorraState, bouts: readonly PorraResultBout[]): PorraResult | null {
  let any = false;
  const you = { ok: 0, n: 0 };
  const model = { ok: 0, n: 0 };
  let excluded = 0;
  const against: PorraAgainst[] = [];
  for (const b of bouts) {
    const id = String(b.fightId);
    if (!state.picks[id]) continue;
    any = true;
    const pick = pickCorner(state.picks[id], b);
    if (!pick) continue;
    if (b.outcome === "draw" || b.outcome === "nc") {
      excluded++;
      continue;
    }
    if (b.outcome !== "red" && b.outcome !== "blue") continue;
    you.n++;
    if (pick === b.outcome) you.ok++;
    const m = pickCorner(state.model[id], b);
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
