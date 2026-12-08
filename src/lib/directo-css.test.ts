import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// THE CSS GUARD OF /en-vivo (tanda 6b, piece B0 + amendment 3 of plan-t6b).
//
// The directo-*.css sheets live in src/app/en-vivo/ and are imported from the
// route's page.tsx, loading.tsx and error.tsx (never from globals.css: Next
// keeps a route's CSS loaded after a client navigation, and .ev, .more, .lb,
// .st… already mean something elsewhere). pesaje.css lives next to
// event-weigh-ins.tsx. So every rule hangs from its root, and never reaches a
// sibling of it (`.dir ~ x`, `& + x`): .dir for /en-vivo, .wib for the
// weigh-ins (the mock-up's outer box; its ol.wi is the list of rows, so
// `.wib .wi li` copies the mock-up as is). Keyframes are global, so ours are
// named dir-*/wib-*.
//
// Motion (DESIGN, plan-t6 F5/F8): an allow list — transform/opacity move, a few
// paint-only properties (colours, shadows, strokes) change, nothing else (no
// filter, margin, padding, max-height…); nothing animated ON the player
// ([data-turn…], [data-live-slot…], .tvw, .screen, or an iframe/video/* under
// them), because the playback turn and the iframe must not move; and every
// sheet that moves something says what happens with reduced motion.
//
// The analyser below is tested on its own first (synthetic sheets), so the
// guard cannot be green by construction while the real sheets are empty.
//
// Scope note: «on the player» is read on the rule's SUBJECT (the last compound
// of the selector, nesting resolved): a player token there, or an iframe,
// video or * under a player token. A descendant overlay such as the mock-up's
// `.screen[data-playing] .mon__noise` moves nothing that holds the video, so it
// is allowed; an animated ANCESTOR of the video cannot be seen from the CSS and
// is the e2e's job (turnero-intacto, the rectangle of [data-turn]).

const CWD = process.cwd();
const LIVE_DIR = "src/app/en-vivo";
const WEIGH_INS_SHEET = "src/components/pesaje.css";
/** The mock-up's outer box (evento-pasado.html: .wib); ol.wi is its list of rows. */
const WEIGH_INS_ROOT = "wib";

/** The eight sheets of /en-vivo, one per owner piece (plan-t6b, «CSS: un fichero por dueño»). */
const LIVE_SHEETS = [
  "directo-cabecera.css", // B8
  "directo-duelo.css", // B5
  "directo-pelicula.css", // B6
  "directo-fila.css", // B7
  "directo-bandas.css", // B9
  "directo-sin.css", // B10
  "directo-cae.css", // B11
  "directo-pagina.css", // B12
  "directo-revive.css", // [d-20] «Revive la última»
];

const LIVE_IMPORTERS = ["page.tsx", "loading.tsx", "error.tsx"];

/**
 * What may be animated: an ALLOW list, so anything that moves the box (margin,
 * padding, max-height, inset…) or filters it is caught. Motion is transform and
 * opacity; the rest only repaint (colours, shadows, strokes) and never move a
 * box, so the rectangle of [data-turn] that the e2e measures cannot shift.
 */
const ALLOWED_ANIMATED = new Set([
  "transform",
  "translate",
  "scale",
  "rotate",
  "opacity",
  "visibility",
  "color",
  "background-color",
  "outline-color",
  "text-decoration-color",
  "caret-color",
  "accent-color",
  "box-shadow",
  "fill",
  "stroke",
  "stroke-width",
  "stroke-dashoffset",
]);
const isForbiddenAnimated = (prop: string) =>
  !ALLOWED_ANIMATED.has(prop) && !/^border(?:-[a-z]+)*-color$/.test(prop);
/** Declarations inside @keyframes that steer the animation instead of animating something. */
const KEYFRAME_META = new Set(["animation-timing-function", "animation-composition"]);
const MOTION_TRANSITIONS = new Set(["all", "transform", "translate", "scale", "rotate"]);
const TIMING = new Set([
  "ease",
  "ease-in",
  "ease-out",
  "ease-in-out",
  "linear",
  "step-start",
  "step-end",
]);
const ANIMATION_KEYWORDS = new Set([
  ...TIMING,
  "infinite",
  "normal",
  "reverse",
  "alternate",
  "alternate-reverse",
  "none",
  "forwards",
  "backwards",
  "both",
  "running",
  "paused",
  "initial",
  "inherit",
  "unset",
]);
/** [data-turn…] also covers data-turn-state, which sits on the same div as data-turn. */
const PLAYER_TOKENS = [/\[data-turn/, /\[data-live-slot/, /\.tvw(?![\w-])/, /\.screen(?![\w-])/];
/** The video itself, or anything at all: on the player when an ancestor compound is the player. */
const MEDIA_SUBJECT = /^(?:\*|iframe|video)(?![\w-])/i;
const isPlayer = (compound: string) => PLAYER_TOKENS.some((re) => re.test(compound));

// ---------------------------------------------------------------- the parser

type Node = { prelude: string; decls: string[]; children: Node[] };

/** A small block parser: enough for hand-written sheets (comments, strings, nesting). */
function parseCss(source: string): Node {
  const css = source.replace(/\/\*[\s\S]*?\*\//g, "");
  const root: Node = { prelude: "", decls: [], children: [] };
  const stack: Node[] = [root];
  let buf = "";
  let quote: string | null = null;
  let parens = 0;
  const flush = () => {
    const text = buf.trim();
    if (text) stack[stack.length - 1].decls.push(text);
    buf = "";
  };
  for (const c of css) {
    if (quote) {
      buf += c;
      if (c === quote) quote = null;
      continue;
    }
    if (c === '"' || c === "'") {
      quote = c;
      buf += c;
    } else if (c === "(") {
      parens++;
      buf += c;
    } else if (c === ")") {
      parens--;
      buf += c;
    } else if (c === "{" && parens === 0) {
      const node: Node = { prelude: buf.trim().replace(/\s+/g, " "), decls: [], children: [] };
      stack[stack.length - 1].children.push(node);
      stack.push(node);
      buf = "";
    } else if (c === ";" && parens === 0) {
      flush();
    } else if (c === "}" && parens === 0) {
      flush();
      if (stack.length === 1) throw new Error("unbalanced «}»");
      stack.pop();
    } else {
      buf += c;
    }
  }
  flush();
  if (stack.length !== 1) throw new Error("unclosed «{»");
  return root;
}

/** Split at a separator that is not inside (), [] or a string. */
function splitTop(text: string, isSep: (c: string) => boolean): string[] {
  const out: string[] = [];
  let depth = 0;
  let quote: string | null = null;
  let cur = "";
  for (const c of text) {
    if (quote) {
      cur += c;
      if (c === quote) quote = null;
      continue;
    }
    if (c === '"' || c === "'") quote = c;
    else if (c === "(" || c === "[") depth++;
    else if (c === ")" || c === "]") depth--;
    if (depth === 0 && isSep(c)) {
      out.push(cur);
      cur = "";
    } else {
      cur += c;
    }
  }
  out.push(cur);
  return out.map((s) => s.trim()).filter(Boolean);
}

const splitCommas = (text: string) => splitTop(text, (c) => c === ",");
const splitSpaces = (text: string) => splitTop(text, (c) => /\s/.test(c));

function declaration(text: string): { prop: string; value: string } | null {
  const at = text.indexOf(":");
  if (at <= 0) return null;
  return {
    prop: text.slice(0, at).trim().toLowerCase(),
    value: text
      .slice(at + 1)
      .replace(/!important/i, "")
      .trim(),
  };
}

/** The properties a transition (shorthand or -property) animates; no property named = all. */
function transitionProps(prop: string, value: string): string[] {
  if (value.toLowerCase() === "none") return [];
  if (prop === "transition-property") return splitCommas(value).map((v) => v.toLowerCase());
  return splitCommas(value).flatMap((item) => {
    const tokens = splitSpaces(item.toLowerCase());
    if (tokens.length === 1 && tokens[0] === "none") return [];
    const named = tokens.find((t) => /^-?[a-z][a-z-]*$/.test(t) && !TIMING.has(t) && t !== "allow-discrete");
    return [named ?? "all"];
  });
}

/** The keyframes an animation (shorthand or -name) uses. */
function animationNames(prop: string, value: string): string[] {
  return splitCommas(value).flatMap((item) =>
    splitSpaces(item).filter(
      (t) =>
        /^-?[a-z_][\w-]*$/i.test(t) &&
        !ANIMATION_KEYWORDS.has(t.toLowerCase()) &&
        (prop === "animation-name" || !/^\d/.test(t)),
    ),
  );
}

type Compound = { comb: string; text: string };

/** A selector as compounds, each with the combinator in front of it ("" for the first, " " for a descendant). */
function compoundsOf(selector: string): Compound[] {
  const out: Compound[] = [];
  let depth = 0;
  let quote: string | null = null;
  let cur = "";
  let comb = "";
  let pending = "";
  for (const c of selector) {
    if (quote) {
      cur += c;
      if (c === quote) quote = null;
      continue;
    }
    if (depth === 0 && /[\s>+~]/.test(c)) {
      if (cur) out.push({ comb, text: cur });
      cur = "";
      pending += c;
      continue;
    }
    if (!cur) {
      comb = pending.trim() || (pending ? " " : "");
      pending = "";
    }
    if (c === '"' || c === "'") quote = c;
    else if (c === "(" || c === "[") depth++;
    else if (c === ")" || c === "]") depth--;
    cur += c;
  }
  if (cur) out.push({ comb, text: cur });
  return out;
}

/** A nested selector written out in full (CSS nesting: & is the parent, no & means a descendant). */
function resolve(parent: string, selector: string): string {
  if (!parent) return selector;
  return selector.includes("&") ? selector.replace(/&/g, parent) : `${parent} ${selector}`;
}

type Keyframes = Map<string, Set<string>>;

/** Keyframes declared anywhere in a sheet, with the properties they animate. */
function keyframesOf(css: string): Keyframes {
  const out: Keyframes = new Map();
  const visit = (node: Node) => {
    const m = /^@(?:-webkit-)?keyframes\s+([\w-]+)$/i.exec(node.prelude);
    if (m) {
      const props = new Set<string>();
      const collect = (n: Node) => {
        for (const d of n.decls) {
          const decl = declaration(d);
          if (decl && !KEYFRAME_META.has(decl.prop)) props.add(decl.prop);
        }
        n.children.forEach(collect);
      };
      collect(node);
      out.set(m[1], props);
      return;
    }
    node.children.forEach(visit);
  };
  visit(parseCss(css));
  return out;
}

type Report = {
  layer: string[];
  scope: string[];
  keyframeNames: string[];
  animated: string[];
  player: string[];
  reducedMotion: string[];
};

/**
 * Everything the guard checks on one sheet. `known` holds the keyframes this
 * sheet may borrow (retransmision.css and the other guarded sheets).
 */
function analyse(file: string, css: string, root: string, known: Keyframes = new Map()): Report {
  const report: Report = {
    layer: [],
    scope: [],
    keyframeNames: [],
    animated: [],
    player: [],
    reducedMotion: [],
  };
  const tree = parseCss(css);
  const own = keyframesOf(css);
  const keyframes: Keyframes = new Map([...known, ...own]);
  const rootRe = new RegExp(`^(?:[a-z][a-z0-9]*)?\\.${root}(?![\\w-])`);
  const rootCompoundRe = new RegExp(`^(?:[a-z][a-z0-9]*)?\\.${root}(?![\\w-])[^\\s>+~]*$`);
  let moves = false;
  let reduced = false;

  for (const d of tree.decls) report.layer.push(`${file}: «${d}» outside @layer components`);
  for (const child of tree.children) {
    if (child.prelude !== "@layer components") {
      report.layer.push(`${file}: «${child.prelude}» outside @layer components`);
    }
  }
  for (const name of own.keys()) {
    if (!name.startsWith(`${root}-`)) {
      report.keyframeNames.push(`${file}: @keyframes ${name} (keyframes are global: call it ${root}-…)`);
    }
  }

  // `parents` holds the enclosing rule's selectors written out in full ([] at the top).
  const visit = (node: Node, parents: string[]) => {
    if (/^@(?:-webkit-)?keyframes\b/i.test(node.prelude)) {
      const name = node.prelude.split(/\s+/)[1];
      for (const prop of keyframes.get(name) ?? []) {
        if (isForbiddenAnimated(prop)) {
          report.animated.push(`${file}: @keyframes ${name} animates «${prop}»`);
        }
      }
      return;
    }
    if (node.prelude.startsWith("@")) {
      if (/prefers-reduced-motion/.test(node.prelude)) reduced = true;
      node.children.forEach((c) => visit(c, parents));
      return;
    }
    const written = node.prelude ? splitCommas(node.prelude) : [];
    const selectors = parents.length ? parents.flatMap((p) => written.map((s) => resolve(p, s))) : written;
    if (node.prelude && parents.length === 0) {
      for (const sel of written) {
        if (!rootRe.test(sel)) report.scope.push(`${file}: «${sel}» does not start with .${root}`);
      }
    }
    for (const sel of selectors) {
      // `.dir ~ .ev` or `.dir + .ev` (also nested: `& ~ .ev`, `+ .ev`) styles a sibling of the root.
      const [first, second] = compoundsOf(sel);
      if (first && rootCompoundRe.test(first.text) && (second?.comb === "~" || second?.comb === "+")) {
        report.scope.push(`${file}: «${sel}» reaches a sibling of .${root}, outside it`);
      }
    }
    for (const text of node.decls) {
      const decl = declaration(text);
      if (!decl) continue;
      const { prop, value } = decl;
      const isTransition = prop === "transition" || prop === "transition-property";
      const isAnimation = prop === "animation" || prop === "animation-name";
      if (!isTransition && !isAnimation) continue;

      const props = isTransition ? transitionProps(prop, value) : [];
      const names = isAnimation ? animationNames(prop, value) : [];
      if (props.length === 0 && names.length === 0) continue;

      for (const p of props) {
        if (isForbiddenAnimated(p)) report.animated.push(`${file}: «${node.prelude}» transitions «${p}»`);
        if (MOTION_TRANSITIONS.has(p)) moves = true;
      }
      for (const name of names) {
        moves = true;
        const animatedProps = keyframes.get(name);
        if (!animatedProps) {
          report.animated.push(`${file}: «${node.prelude}» uses @keyframes ${name}, which does not exist`);
          continue;
        }
        for (const p of animatedProps) {
          if (isForbiddenAnimated(p)) {
            report.animated.push(`${file}: «${node.prelude}» runs ${name}, which animates «${p}»`);
          }
        }
      }
      for (const sel of selectors) {
        const compounds = compoundsOf(sel);
        const subject = compounds[compounds.length - 1]?.text ?? "";
        const insidePlayer = compounds.slice(0, -1).some((c) => isPlayer(c.text));
        if (isPlayer(subject) || (MEDIA_SUBJECT.test(subject) && insidePlayer)) {
          report.player.push(`${file}: «${sel}» puts «${prop}» on the player`);
        }
      }
    }
    node.children.forEach((c) => visit(c, selectors.length ? selectors : parents));
  };
  visit(tree, []);

  if (moves && !reduced) {
    report.reducedMotion.push(`${file}: it moves things and has no @media (prefers-reduced-motion…)`);
  }
  return report;
}

// ---------------------------------------------------------------- the files

const read = (rel: string) => readFileSync(join(CWD, rel), "utf8");

/** Every guarded sheet: the eight of /en-vivo (and any other .css that lands there) plus pesaje.css. */
function guardedSheets(): { file: string; root: string }[] {
  const live = readdirSync(join(CWD, LIVE_DIR))
    .filter((f) => f.endsWith(".css"))
    .sort()
    .map((f) => ({ file: `${LIVE_DIR}/${f}`, root: "dir" }));
  return [...live, { file: WEIGH_INS_SHEET, root: WEIGH_INS_ROOT }];
}

/** Keyframes a guarded sheet may borrow: the design system's and the other guarded sheets'. */
function borrowable(): Keyframes {
  const all: Keyframes = keyframesOf(read("src/app/retransmision.css"));
  for (const { file } of guardedSheets()) {
    if (existsSync(join(CWD, file))) for (const [k, v] of keyframesOf(read(file))) all.set(k, v);
  }
  return all;
}

function reports(): Report[] {
  const known = borrowable();
  return guardedSheets().map(({ file, root }) => analyse(file, read(file), root, known));
}

const collect = (key: keyof Report) => reports().flatMap((r) => r[key]);

// ---------------------------------------------------------------- the tests

describe("directo-css: the analyser catches what it must (synthetic sheets)", () => {
  const wrap = (body: string) => `@layer components {\n${body}\n}`;

  it("a transition on filter is caught", () => {
    const r = analyse("x.css", wrap(".dir .ph{transition:filter .3s ease-out}"), "dir");
    expect(r.animated).toHaveLength(1);
  });

  it("a transition with no property named animates all, and is caught", () => {
    const r = analyse("x.css", wrap(".dir .ph{transition:.2s var(--ease-out)}"), "dir");
    expect(r.animated).toEqual([expect.stringContaining("«all»")]);
  });

  it("keyframes that animate width are caught where they are used", () => {
    const r = analyse(
      "x.css",
      wrap("@keyframes dir-bar{from{width:0}}\n.dir .bar{animation:dir-bar .3s both}\n@media (prefers-reduced-motion:reduce){.dir .bar{animation:none}}"),
      "dir",
    );
    expect(r.animated.some((s) => s.includes("«width»"))).toBe(true);
  });

  it("transform and opacity are fine", () => {
    const r = analyse(
      "x.css",
      wrap(
        "@keyframes dir-in{from{opacity:0;transform:translateY(6px)}}\n.dir .x{animation:dir-in .3s var(--ease-out) both;transition:opacity .2s,transform .2s}\n@media (prefers-reduced-motion:reduce){.dir .x{animation:none;transition:none}}",
      ),
      "dir",
    );
    expect(r).toEqual({ layer: [], scope: [], keyframeNames: [], animated: [], player: [], reducedMotion: [] });
  });

  it("an animation with no reduced-motion block is caught", () => {
    const r = analyse("x.css", wrap("@keyframes dir-in{from{opacity:0}}\n.dir .x{animation:dir-in .3s}"), "dir");
    expect(r.reducedMotion).toHaveLength(1);
  });

  it("motion on the player is caught; on an overlay inside it, it is not", () => {
    const r = analyse(
      "x.css",
      wrap(
        [
          ".dir [data-turn]{transition:opacity .2s}",
          ".dir .ahora .tvw{animation:dir-in .3s}",
          ".dir .screen.mon{transition:transform .2s}",
          // the iframe is a direct child of [data-turn]: the very element the rule protects
          ".dir [data-turn] iframe{animation:dir-in .3s}",
          ".dir [data-turn] > *{animation:dir-in .3s}",
          // data-turn-state sits on the same div as data-turn
          '.dir [data-turn-state^="playing"]{transition:transform .3s}',
          ".dir [data-turn]{ & video{transition:opacity .2s} }",
          // overlays drawn over the player move nothing that holds the video
          ".dir .screen .mon__noise{animation:dir-in .3s}",
          ".dir [data-turn] .poster__veil{transition:opacity .2s}",
          "@keyframes dir-in{from{opacity:0}}",
          "@media (prefers-reduced-motion:reduce){.dir *{animation:none}}",
        ].join("\n"),
      ),
      "dir",
    );
    expect(r.player).toHaveLength(7);
    expect(r.player.join("\n")).not.toMatch(/mon__noise|poster__veil/);
  });

  it("only transform/opacity move: margin, padding and max-height are caught; colour changes are fine", () => {
    const r = analyse(
      "x.css",
      wrap(
        [
          ".dir .a{transition:margin-top .3s}",
          ".dir .b{transition:padding .2s, opacity .2s}",
          "@keyframes dir-h{from{max-height:0}}",
          ".dir .c{animation:dir-h .3s both}",
          ".dir .d{transition:color .15s, background-color .2s, border-color .2s, box-shadow .2s, fill .2s, stroke .2s, stroke-width .2s, visibility 0s .3s}",
          "@keyframes dir-ring{to{stroke-dashoffset:0;animation-timing-function:linear}}",
          ".dir .e{animation:dir-ring .3s}",
          "@media (prefers-reduced-motion:reduce){.dir *{animation:none;transition:none}}",
        ].join("\n"),
      ),
      "dir",
    );
    expect(r.animated).toEqual([
      expect.stringContaining("«margin-top»"),
      expect.stringContaining("«padding»"),
      expect.stringContaining("@keyframes dir-h animates «max-height»"),
      expect.stringContaining("runs dir-h, which animates «max-height»"),
    ]);
  });

  it("a sibling combinator right after the root paints outside it, and is caught", () => {
    const r = analyse(
      "x.css",
      wrap(
        [
          ".dir ~ .ev{color:red}",
          ".dir+.ev{color:red}",
          ".dir{ & ~ .ev{color:red} + .more{color:red} .a ~ .b{color:red} }",
          ".dir .a ~ .b{color:red}",
          ".dir .a + .b{color:red}",
        ].join("\n"),
      ),
      "dir",
    );
    expect(r.scope).toHaveLength(4);
  });

  it("the weigh-ins hang from .wib, the mock-up's outer box, so ol.wi keeps the mock-up's rules", () => {
    const r = analyse(
      "pesaje.css",
      wrap(
        [
          ".wib .wi{list-style:none}",
          ".wib .wi li{display:grid}",
          ".wib .wi-note{margin:0}",
          ".wi li{display:grid}",
          "@keyframes wib-in{from{opacity:0}}",
        ].join("\n"),
      ),
      WEIGH_INS_ROOT,
    );
    expect(r.scope).toEqual([expect.stringContaining("«.wi li»")]);
    expect(r.keyframeNames).toEqual([]);
  });

  it("a selector that does not hang from the root is caught, nesting is understood", () => {
    const r = analyse("x.css", wrap(".ev{color:red}\n.dir .a, .more{color:red}\n.dir{ .b{color:red} &:hover{color:red} }\nsection.dir .c{color:red}"), "dir");
    expect(r.scope).toEqual([expect.stringContaining("«.ev»"), expect.stringContaining("«.more»")]);
  });

  it("keyframes without the root's prefix, and rules outside the layer, are caught", () => {
    const r = analyse("x.css", ".dir .x{color:red}\n@layer components{@keyframes rise{from{opacity:0}}}", "wi");
    expect(r.layer).toHaveLength(1);
    expect(r.keyframeNames).toHaveLength(1);
  });
});

describe("directo-css: the sheets of /en-vivo and of the weigh-ins", () => {
  it("the eight directo-*.css exist in src/app/en-vivo and pesaje.css next to event-weigh-ins.tsx", () => {
    const missing = [...LIVE_SHEETS.map((f) => `${LIVE_DIR}/${f}`), WEIGH_INS_SHEET].filter(
      (f) => !existsSync(join(CWD, f)),
    );
    expect(missing).toEqual([]);
  });

  it("page.tsx, loading.tsx and error.tsx import every sheet of the route", () => {
    const found = guardedSheets()
      .filter((s) => s.root === "dir")
      .map(({ file }) => file.slice(LIVE_DIR.length + 1));
    const sheets = [...new Set([...LIVE_SHEETS, ...found])];
    const missing = LIVE_IMPORTERS.flatMap((importer) => {
      const src = read(`${LIVE_DIR}/${importer}`);
      return sheets
        .filter((f) => !new RegExp(`^import\\s+["']\\./${f.replace(/\./g, "\\.")}["'];?\\s*$`, "m").test(src))
        .map((f) => `${importer} does not import ./${f}`);
    });
    expect(missing).toEqual([]);
  });

  it("event-weigh-ins.tsx imports pesaje.css", () => {
    expect(read("src/components/event-weigh-ins.tsx")).toMatch(/^import\s+["']\.\/pesaje\.css["'];?\s*$/m);
  });

  it("globals.css imports none of them (they are route CSS, not global)", () => {
    expect(read("src/app/globals.css")).not.toMatch(/directo-|pesaje/);
  });

  it("everything sits in @layer components", () => {
    expect(collect("layer")).toEqual([]);
  });

  it("every selector hangs from its root (.dir / .wi)", () => {
    expect(collect("scope")).toEqual([]);
  });

  it("own keyframes are named dir-*/wi-* (keyframes are global)", () => {
    expect(collect("keyframeNames")).toEqual([]);
  });

  it("sin filter animado: no keyframes or transition animates filter, top, left, width, height…", () => {
    expect(collect("animated")).toEqual([]);
  });

  it("turnero (css): no animation or transition on [data-turn], [data-live-slot], .tvw or .screen", () => {
    expect(collect("player")).toEqual([]);
  });

  it("movimiento reducido: a sheet that moves things has its @media (prefers-reduced-motion…)", () => {
    expect(collect("reducedMotion")).toEqual([]);
  });
});
