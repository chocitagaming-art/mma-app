import localFont from "next/font/local";

// n-23 (13-dic-2026): the fonts live in this repo (./fonts, all SIL OFL, licences
// beside them). next/font/google downloaded them on EVERY build, and each time
// Google hiccuped the build died («next/font/google queries have exactly one
// entry»: megatest, Vercel on 4-dic, CI on 13-dic).
// The files, weights and ranges are the ones Google was serving, so nothing
// changes on screen. Only the latin files are preloaded, as before: the other two
// are fetched when a name needs them (Błachowicz, Procházka).
// The family names are the real ones (declarations), and the --font-* variables
// and the metric-matched Arial fallbacks are in fonts.css.
// next/font wants literals: no helper can build these calls.

const sairaCondensedVietnamese = localFont({
  src: [
    { path: "./fonts/saira-condensed-500-vietnamese.woff2", weight: "500", style: "normal" },
    { path: "./fonts/saira-condensed-600-vietnamese.woff2", weight: "600", style: "normal" },
    { path: "./fonts/saira-condensed-700-vietnamese.woff2", weight: "700", style: "normal" },
    { path: "./fonts/saira-condensed-800-vietnamese.woff2", weight: "800", style: "normal" },
  ],
  declarations: [
    { prop: "font-family", value: '"Saira Condensed"' },
    { prop: "unicode-range", value: "U+102-103,U+110-111,U+128-129,U+168-169,U+1A0-1A1,U+1AF-1B0,U+300-301,U+303-304,U+308-309,U+323,U+329,U+1EA0-1EF9,U+20AB" },
  ],
  variable: "--lf-saira-condensed-vietnamese",
  adjustFontFallback: false,
  preload: false,
});

const sairaCondensedLatinExt = localFont({
  src: [
    { path: "./fonts/saira-condensed-500-latin-ext.woff2", weight: "500", style: "normal" },
    { path: "./fonts/saira-condensed-600-latin-ext.woff2", weight: "600", style: "normal" },
    { path: "./fonts/saira-condensed-700-latin-ext.woff2", weight: "700", style: "normal" },
    { path: "./fonts/saira-condensed-800-latin-ext.woff2", weight: "800", style: "normal" },
  ],
  declarations: [
    { prop: "font-family", value: '"Saira Condensed"' },
    { prop: "unicode-range", value: "U+100-2BA,U+2BD-2C5,U+2C7-2CC,U+2CE-2D7,U+2DD-2FF,U+304,U+308,U+329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C4,U+2113,U+2C60-2C7F,U+A720-A7FF" },
  ],
  variable: "--lf-saira-condensed-latin-ext",
  adjustFontFallback: false,
  preload: false,
});

const sairaCondensedLatin = localFont({
  src: [
    { path: "./fonts/saira-condensed-500-latin.woff2", weight: "500", style: "normal" },
    { path: "./fonts/saira-condensed-600-latin.woff2", weight: "600", style: "normal" },
    { path: "./fonts/saira-condensed-700-latin.woff2", weight: "700", style: "normal" },
    { path: "./fonts/saira-condensed-800-latin.woff2", weight: "800", style: "normal" },
  ],
  declarations: [
    { prop: "font-family", value: '"Saira Condensed"' },
    { prop: "unicode-range", value: "U+0-FF,U+131,U+152-153,U+2BB-2BC,U+2C6,U+2DA,U+2DC,U+304,U+308,U+329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD" },
  ],
  variable: "--lf-saira-condensed-latin",
  adjustFontFallback: false,
  preload: true,
});

const sairaVietnamese = localFont({
  src: [
    { path: "./fonts/saira-vietnamese.woff2", weight: "100 900", style: "normal" },
  ],
  declarations: [
    { prop: "font-family", value: '"Saira"' },
    { prop: "font-stretch", value: "50% 125%" },
    { prop: "unicode-range", value: "U+102-103,U+110-111,U+128-129,U+168-169,U+1A0-1A1,U+1AF-1B0,U+300-301,U+303-304,U+308-309,U+323,U+329,U+1EA0-1EF9,U+20AB" },
  ],
  variable: "--lf-saira-vietnamese",
  adjustFontFallback: false,
  preload: false,
});

const sairaLatinExt = localFont({
  src: [
    { path: "./fonts/saira-latin-ext.woff2", weight: "100 900", style: "normal" },
  ],
  declarations: [
    { prop: "font-family", value: '"Saira"' },
    { prop: "font-stretch", value: "50% 125%" },
    { prop: "unicode-range", value: "U+100-2BA,U+2BD-2C5,U+2C7-2CC,U+2CE-2D7,U+2DD-2FF,U+304,U+308,U+329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C4,U+2113,U+2C60-2C7F,U+A720-A7FF" },
  ],
  variable: "--lf-saira-latin-ext",
  adjustFontFallback: false,
  preload: false,
});

const sairaLatin = localFont({
  src: [
    { path: "./fonts/saira-latin.woff2", weight: "100 900", style: "normal" },
  ],
  declarations: [
    { prop: "font-family", value: '"Saira"' },
    { prop: "font-stretch", value: "50% 125%" },
    { prop: "unicode-range", value: "U+0-FF,U+131,U+152-153,U+2BB-2BC,U+2C6,U+2DA,U+2DC,U+304,U+308,U+329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD" },
  ],
  variable: "--lf-saira-latin",
  adjustFontFallback: false,
  preload: true,
});

const archivoVietnamese = localFont({
  src: [
    { path: "./fonts/archivo-vietnamese.woff2", weight: "400", style: "normal" },
    { path: "./fonts/archivo-vietnamese.woff2", weight: "500", style: "normal" },
    { path: "./fonts/archivo-vietnamese.woff2", weight: "600", style: "normal" },
    { path: "./fonts/archivo-vietnamese.woff2", weight: "700", style: "normal" },
  ],
  declarations: [
    { prop: "font-family", value: '"Archivo"' },
    { prop: "font-stretch", value: "100%" },
    { prop: "unicode-range", value: "U+102-103,U+110-111,U+128-129,U+168-169,U+1A0-1A1,U+1AF-1B0,U+300-301,U+303-304,U+308-309,U+323,U+329,U+1EA0-1EF9,U+20AB" },
  ],
  variable: "--lf-archivo-vietnamese",
  adjustFontFallback: false,
  preload: false,
});

const archivoLatinExt = localFont({
  src: [
    { path: "./fonts/archivo-latin-ext.woff2", weight: "400", style: "normal" },
    { path: "./fonts/archivo-latin-ext.woff2", weight: "500", style: "normal" },
    { path: "./fonts/archivo-latin-ext.woff2", weight: "600", style: "normal" },
    { path: "./fonts/archivo-latin-ext.woff2", weight: "700", style: "normal" },
  ],
  declarations: [
    { prop: "font-family", value: '"Archivo"' },
    { prop: "font-stretch", value: "100%" },
    { prop: "unicode-range", value: "U+100-2BA,U+2BD-2C5,U+2C7-2CC,U+2CE-2D7,U+2DD-2FF,U+304,U+308,U+329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C4,U+2113,U+2C60-2C7F,U+A720-A7FF" },
  ],
  variable: "--lf-archivo-latin-ext",
  adjustFontFallback: false,
  preload: false,
});

const archivoLatin = localFont({
  src: [
    { path: "./fonts/archivo-latin.woff2", weight: "400", style: "normal" },
    { path: "./fonts/archivo-latin.woff2", weight: "500", style: "normal" },
    { path: "./fonts/archivo-latin.woff2", weight: "600", style: "normal" },
    { path: "./fonts/archivo-latin.woff2", weight: "700", style: "normal" },
  ],
  declarations: [
    { prop: "font-family", value: '"Archivo"' },
    { prop: "font-stretch", value: "100%" },
    { prop: "unicode-range", value: "U+0-FF,U+131,U+152-153,U+2BB-2BC,U+2C6,U+2DA,U+2DC,U+304,U+308,U+329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD" },
  ],
  variable: "--lf-archivo-latin",
  adjustFontFallback: false,
  preload: true,
});

const ibmPlexMonoVietnamese = localFont({
  src: [
    { path: "./fonts/ibm-plex-mono-400-vietnamese.woff2", weight: "400", style: "normal" },
    { path: "./fonts/ibm-plex-mono-500-vietnamese.woff2", weight: "500", style: "normal" },
    { path: "./fonts/ibm-plex-mono-600-vietnamese.woff2", weight: "600", style: "normal" },
  ],
  declarations: [
    { prop: "font-family", value: '"IBM Plex Mono"' },
    { prop: "unicode-range", value: "U+102-103,U+110-111,U+128-129,U+168-169,U+1A0-1A1,U+1AF-1B0,U+300-301,U+303-304,U+308-309,U+323,U+329,U+1EA0-1EF9,U+20AB" },
  ],
  variable: "--lf-ibm-plex-mono-vietnamese",
  adjustFontFallback: false,
  preload: false,
});

const ibmPlexMonoLatinExt = localFont({
  src: [
    { path: "./fonts/ibm-plex-mono-400-latin-ext.woff2", weight: "400", style: "normal" },
    { path: "./fonts/ibm-plex-mono-500-latin-ext.woff2", weight: "500", style: "normal" },
    { path: "./fonts/ibm-plex-mono-600-latin-ext.woff2", weight: "600", style: "normal" },
  ],
  declarations: [
    { prop: "font-family", value: '"IBM Plex Mono"' },
    { prop: "unicode-range", value: "U+100-2BA,U+2BD-2C5,U+2C7-2CC,U+2CE-2D7,U+2DD-2FF,U+304,U+308,U+329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C4,U+2113,U+2C60-2C7F,U+A720-A7FF" },
  ],
  variable: "--lf-ibm-plex-mono-latin-ext",
  adjustFontFallback: false,
  preload: false,
});

const ibmPlexMonoLatin = localFont({
  src: [
    { path: "./fonts/ibm-plex-mono-400-latin.woff2", weight: "400", style: "normal" },
    { path: "./fonts/ibm-plex-mono-500-latin.woff2", weight: "500", style: "normal" },
    { path: "./fonts/ibm-plex-mono-600-latin.woff2", weight: "600", style: "normal" },
  ],
  declarations: [
    { prop: "font-family", value: '"IBM Plex Mono"' },
    { prop: "unicode-range", value: "U+0-FF,U+131,U+152-153,U+2BB-2BC,U+2C6,U+2DA,U+2DC,U+304,U+308,U+329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD" },
  ],
  variable: "--lf-ibm-plex-mono-latin",
  adjustFontFallback: false,
  preload: true,
});

export const fontClasses = [
  sairaCondensedVietnamese.variable,
  sairaCondensedLatinExt.variable,
  sairaCondensedLatin.variable,
  sairaVietnamese.variable,
  sairaLatinExt.variable,
  sairaLatin.variable,
  archivoVietnamese.variable,
  archivoLatinExt.variable,
  archivoLatin.variable,
  ibmPlexMonoVietnamese.variable,
  ibmPlexMonoLatinExt.variable,
  ibmPlexMonoLatin.variable,
].join(" ");
