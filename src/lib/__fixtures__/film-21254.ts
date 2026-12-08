import { mapFightTimelineSample, type FightTimelineSample } from "@/lib/fight-timeline";

// Fight 21254, Andrusca (red, 9135) vs Osmanli (blue, 9130), UFC event 1105,
// 5-dic-2026: the 43 rows of live_fight_stat_samples, read with a SELECT on
// 6-dic-2026 (only ssl/tsl kept, the rest of each sample is not needed here).
// It is the fight of the mock-ups directo-2-pelicula.html (the bars per round:
// R1 14/24 · 17/72, R2 17/26 · 11/51, R3 6/16 · 14/39; since the review of
// 8-dic, R2 18/27 · 17/57 and R3 5/15 · 8/33: Osmanli's R2 burst came at
// row 28, 4 s into the R3, see film-marks FILM_LATE_BURST_SECONDS) and directo-3-reloj.html
// (row 34, 16:03:12Z: period 3, display_clock 1:48, 35 | 39).
//
// 🪤 Row 42 is ESPN's correction two hours later (18:18:39Z, 34 | 41). The
// mock-up leaves it out, and so do the bars per round (filmRoundStrikes stops
// at the first 'post', row 41); the chart and its big figure keep it (ESPN's
// last word). FILM_21254.slice(0, 42) is the night as the mock-up drew it.

export const ANDRUSCA = 9135;
export const OSMANLI = 9130;

// state, status_name, period, display_clock, red ssl, red tsl, blue ssl, blue tsl
type Row = ["in" | "post", string, number, string, number, number, number, number];

const ROWS: Row[] = [
  ["in", "STATUS_IN_PROGRESS_2", 1, "4:32", 0, 0, 0, 3],
  ["in", "STATUS_IN_PROGRESS_2", 1, "4:01", 0, 3, 0, 11],
  ["in", "STATUS_IN_PROGRESS_2", 1, "4:01", 1, 5, 1, 15],
  ["in", "STATUS_IN_PROGRESS_2", 1, "3:30", 3, 9, 1, 15],
  ["in", "STATUS_IN_PROGRESS_2", 1, "2:55", 3, 9, 1, 26],
  ["in", "STATUS_IN_PROGRESS_2", 1, "2:24", 4, 11, 1, 36],
  ["in", "STATUS_IN_PROGRESS_2", 1, "2:24", 5, 14, 1, 48],
  ["in", "STATUS_IN_PROGRESS_2", 1, "1:53", 6, 15, 1, 53],
  ["in", "STATUS_IN_PROGRESS_2", 1, "1:22", 6, 15, 1, 53],
  ["in", "STATUS_IN_PROGRESS_2", 1, "0:51", 7, 17, 1, 56],
  ["in", "STATUS_FIGHTERS_INTRODUCTION", 1, "0:21", 7, 17, 1, 56],
  ["in", "STATUS_END_OF_ROUND", 1, "-", 14, 24, 17, 72],
  ["in", "STATUS_IN_PROGRESS_2", 2, "4:59", 14, 24, 17, 72],
  ["in", "STATUS_IN_PROGRESS_2", 2, "4:27", 14, 24, 17, 72],
  ["in", "STATUS_IN_PROGRESS_2", 2, "4:27", 14, 24, 18, 74],
  ["in", "STATUS_IN_PROGRESS_2", 2, "3:56", 16, 26, 18, 74],
  ["in", "STATUS_IN_PROGRESS_2", 2, "3:24", 18, 30, 19, 91],
  ["in", "STATUS_IN_PROGRESS_2", 2, "2:54", 21, 33, 21, 97],
  ["in", "STATUS_IN_PROGRESS_2", 2, "2:54", 22, 35, 21, 99],
  ["in", "STATUS_IN_PROGRESS_2", 2, "2:22", 22, 35, 21, 99],
  ["in", "STATUS_IN_PROGRESS_2", 2, "1:52", 26, 40, 25, 104],
  ["in", "STATUS_IN_PROGRESS_2", 2, "1:21", 26, 40, 25, 109],
  ["in", "STATUS_IN_PROGRESS_2", 2, "1:21", 28, 43, 25, 113],
  ["in", "STATUS_IN_PROGRESS_2", 2, "0:50", 30, 47, 25, 119],
  ["in", "STATUS_IN_PROGRESS_2", 2, "0:19", 30, 47, 25, 119],
  ["in", "STATUS_END_OF_ROUND", 2, "-", 31, 50, 28, 123],
  ["in", "STATUS_END_OF_ROUND", 2, "-", 31, 50, 28, 123],
  ["in", "STATUS_IN_PROGRESS_2", 3, "4:56", 32, 51, 34, 129],
  ["in", "STATUS_IN_PROGRESS_2", 3, "4:25", 32, 51, 34, 129],
  ["in", "STATUS_IN_PROGRESS_2", 3, "3:51", 33, 52, 36, 131],
  ["in", "STATUS_IN_PROGRESS_2", 3, "3:51", 33, 52, 37, 139],
  ["in", "STATUS_IN_PROGRESS_2", 3, "2:49", 33, 53, 37, 142],
  ["in", "STATUS_IN_PROGRESS_2", 3, "2:49", 33, 53, 37, 144],
  ["in", "STATUS_IN_PROGRESS_2", 3, "2:19", 33, 53, 37, 144],
  ["in", "STATUS_IN_PROGRESS_2", 3, "1:48", 35, 57, 39, 148],
  ["in", "STATUS_IN_PROGRESS_2", 3, "1:18", 35, 58, 39, 149],
  ["in", "STATUS_IN_PROGRESS_2", 3, "1:18", 35, 58, 39, 150],
  ["in", "STATUS_IN_PROGRESS_2", 3, "0:47", 37, 61, 39, 150],
  ["in", "STATUS_IN_PROGRESS_2", 3, "0:15", 37, 62, 39, 155],
  ["in", "STATUS_END_OF_ROUND", 3, "-", 37, 62, 39, 155],
  ["in", "STATUS_END_OF_ROUND", 3, "-", 37, 66, 42, 162],
  ["post", "STATUS_FINAL", 3, "5:00", 37, 66, 42, 162],
  ["post", "STATUS_FINAL", 3, "5:00", 34, 60, 41, 160],
];

export const FILM_21254: FightTimelineSample[] = ROWS.map(([state, status, period, clock, rs, rt, bs, bt], i) => {
  const mapped = mapFightTimelineSample({
    state,
    status_name: status,
    period,
    display_clock: clock,
    stats: { [ANDRUSCA]: { ssl: rs, tsl: rt }, [OSMANLI]: { ssl: bs, tsl: bt } },
    sampled_at: `2026-12-05T15:48:${String(i).padStart(2, "0")}Z`,
  });
  if (!mapped) throw new Error(`bad 21254 row ${i}`);
  return mapped;
});
