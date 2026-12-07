import type { FightTimelineSample } from "@/lib/fight-timeline";

// ESPN's last round as it really came (live_fight_stat_samples, SELECT of
// 7-dic-2026), for the rules of [b-jueces] and [b-descanso]: each row is
// [state, status (without «STATUS_»), period, display_clock, sampled_at UTC].
// Only what the rules read; byFighter is empty.
//
// - 15409 (5-sep, U-DEC): ESPN tags the R3 «End of round» with the clock
//   still running (2:29 → 0:22) for 3 min, then «-».
// - 21155 (UFC 334, 14-nov, U-DEC): «End R3 · 0:38», back to IN_PROGRESS
//   0:07, then «-».
// - 21250 (5-dic, S-DEC) and 18253 (15-nov, M-DEC): «End R3 · -», then
//   END_OF_FIGHT 'in', then the Final.
// - 15990 (24-oct, U-DEC): never «End R3»: IN_PROGRESS with «-», then Final.
// - 18255 (15-nov, KO R3 2:06): «End R3 · 2:06» frozen for 2 min, then Final.
// - 21253 (5-dic, S-DEC): the whole R1 break was IN_PROGRESS with «-».

type Row = readonly ["in" | "post", string, number, string, string];

function series(day: string, rows: readonly Row[]): FightTimelineSample[] {
  return rows.map(([state, status, period, clock, time]) => ({
    state,
    statusName: `STATUS_${status}`,
    period,
    displayClock: clock,
    byFighter: {},
    sampledAt: `${day} ${time}+00`,
  }));
}

export const ESPN_15409_R3 = series("2026-09-05", [
  ["in", "IN_PROGRESS_2", 3, "4:33", "17:00:33"],
  ["in", "IN_PROGRESS_2", 3, "4:01", "17:00:57"],
  ["in", "IN_PROGRESS_2", 3, "4:01", "17:01:22"],
  ["in", "IN_PROGRESS_2", 3, "3:30", "17:01:46"],
  ["in", "IN_PROGRESS_2", 3, "2:59", "17:02:11"],
  ["in", "END_OF_ROUND", 3, "2:29", "17:02:35"],
  ["in", "END_OF_ROUND", 3, "1:58", "17:02:59"],
  ["in", "END_OF_ROUND", 3, "1:58", "17:03:23"],
  ["in", "END_OF_ROUND", 3, "1:25", "17:03:47"],
  ["in", "END_OF_ROUND", 3, "0:52", "17:04:12"],
  ["in", "END_OF_ROUND", 3, "0:22", "17:04:37"],
  ["in", "END_OF_ROUND", 3, "0:22", "17:05:01"],
  ["in", "END_OF_ROUND", 3, "-", "17:05:25"],
  ["in", "END_OF_ROUND", 3, "-", "17:05:50"],
  ["in", "END_OF_ROUND", 3, "-", "17:06:14"],
  ["in", "END_OF_ROUND", 3, "-", "17:06:38"],
  ["post", "FINAL", 3, "-", "17:07:03"],
]);

export const ESPN_21155_R3 = series("2026-11-14", [
  ["in", "IN_PROGRESS_2", 3, "4:43", "22:28:43"],
  ["in", "IN_PROGRESS_2", 3, "4:43", "22:29:05"],
  ["in", "IN_PROGRESS_2", 3, "4:12", "22:29:29"],
  ["in", "IN_PROGRESS_2", 3, "3:42", "22:29:52"],
  ["in", "IN_PROGRESS_2", 3, "3:11", "22:30:14"],
  ["in", "IN_PROGRESS_2", 3, "3:11", "22:30:37"],
  ["in", "IN_PROGRESS_2", 3, "2:40", "22:31:00"],
  ["in", "IN_PROGRESS_2", 3, "2:09", "22:31:22"],
  ["in", "IN_PROGRESS_2", 3, "1:39", "22:31:45"],
  ["in", "IN_PROGRESS_2", 3, "1:39", "22:32:08"],
  ["in", "IN_PROGRESS_2", 3, "1:08", "22:32:30"],
  ["in", "END_OF_ROUND", 3, "0:38", "22:32:53"],
  ["in", "END_OF_ROUND", 3, "0:38", "22:33:15"],
  ["in", "IN_PROGRESS_2", 3, "0:07", "22:33:38"],
  ["in", "END_OF_ROUND", 3, "-", "22:34:01"],
  ["in", "END_OF_ROUND", 3, "-", "22:34:46"],
  ["in", "END_OF_ROUND", 3, "-", "22:35:09"],
  ["post", "FINAL", 3, "5:00", "22:35:55"],
]);

export const ESPN_21250_R3 = series("2026-12-05", [
  ["in", "IN_PROGRESS_2", 3, "4:13", "18:38:53"],
  ["in", "IN_PROGRESS_2", 3, "3:41", "18:39:32"],
  ["in", "IN_PROGRESS_2", 3, "3:09", "18:40:14"],
  ["in", "IN_PROGRESS_2", 3, "2:06", "18:40:53"],
  ["in", "IN_PROGRESS_2", 3, "1:35", "18:41:34"],
  ["in", "IN_PROGRESS_2", 3, "0:56", "18:42:13"],
  ["in", "IN_PROGRESS", 3, "0:26", "18:42:54"],
  ["in", "END_OF_ROUND", 3, "-", "18:43:33"],
  ["in", "END_OF_FIGHT", 3, "-", "18:44:53"],
  ["post", "FINAL", 3, "5:00", "18:45:36"],
]);

export const ESPN_18253_R3 = series("2026-11-15", [
  ["in", "IN_PROGRESS_2", 3, "4:39", "03:28:27"],
  ["in", "IN_PROGRESS_2", 3, "4:08", "03:28:59"],
  ["in", "IN_PROGRESS_2", 3, "4:08", "03:29:32"],
  ["in", "IN_PROGRESS_2", 3, "3:36", "03:30:03"],
  ["in", "IN_PROGRESS_2", 3, "3:05", "03:30:36"],
  ["in", "IN_PROGRESS_2", 3, "1:59", "03:31:08"],
  ["in", "IN_PROGRESS_2", 3, "1:28", "03:31:41"],
  ["in", "IN_PROGRESS_2", 3, "0:56", "03:32:13"],
  ["in", "IN_PROGRESS_2", 3, "0:24", "03:32:46"],
  ["in", "END_OF_ROUND", 3, "-", "03:33:17"],
  ["in", "END_OF_FIGHT", 3, "-", "03:36:31"],
  ["post", "FINAL", 3, "5:00", "03:37:05"],
]);

export const ESPN_15990_R3 = series("2026-10-24", [
  ["in", "IN_PROGRESS_2", 3, "4:47", "18:59:44"],
  ["in", "IN_PROGRESS_2", 3, "4:14", "19:00:20"],
  ["in", "IN_PROGRESS_2", 3, "3:41", "19:00:56"],
  ["in", "IN_PROGRESS_2", 3, "2:37", "19:01:31"],
  ["in", "IN_PROGRESS_2", 3, "2:37", "19:02:07"],
  ["in", "IN_PROGRESS_2", 3, "2:05", "19:02:42"],
  ["in", "IN_PROGRESS_2", 3, "1:34", "19:03:19"],
  ["in", "IN_PROGRESS", 3, "0:32", "19:03:54"],
  ["in", "IN_PROGRESS", 3, "-", "19:04:30"],
  ["post", "FINAL", 3, "-", "19:06:54"],
]);

export const ESPN_18255_R3 = series("2026-11-15", [
  ["in", "IN_PROGRESS_2", 3, "4:38", "01:52:58"],
  ["in", "IN_PROGRESS_2", 3, "4:07", "01:53:30"],
  ["in", "IN_PROGRESS_2", 3, "3:36", "01:54:00"],
  ["in", "IN_PROGRESS_2", 3, "3:05", "01:54:30"],
  ["in", "IN_PROGRESS_2", 3, "2:34", "01:55:00"],
  ["in", "END_OF_ROUND", 3, "2:06", "01:55:31"],
  ["in", "END_OF_ROUND", 3, "2:06", "01:57:32"],
  ["post", "FINAL", 3, "2:54", "01:58:34"],
]);

export const ESPN_21253 = series("2026-12-05", [
  ["in", "IN_PROGRESS_2", 1, "4:33", "15:21:12"],
  ["in", "IN_PROGRESS_2", 1, "4:02", "15:21:36"],
  ["in", "IN_PROGRESS_2", 1, "3:32", "15:22:00"],
  ["in", "IN_PROGRESS_2", 1, "3:01", "15:22:23"],
  ["in", "IN_PROGRESS_2", 1, "3:01", "15:22:47"],
  ["in", "IN_PROGRESS_2", 1, "2:30", "15:23:10"],
  ["in", "IN_PROGRESS_2", 1, "2:00", "15:23:33"],
  ["in", "IN_PROGRESS_2", 1, "1:29", "15:23:58"],
  ["in", "IN_PROGRESS_2", 1, "0:59", "15:24:21"],
  ["in", "IN_PROGRESS_2", 1, "0:59", "15:24:44"],
  ["in", "IN_PROGRESS_2", 1, "0:28", "15:25:08"],
  ["in", "IN_PROGRESS", 1, "-", "15:25:31"],
  ["in", "IN_PROGRESS_2", 2, "4:37", "15:27:05"],
  ["in", "IN_PROGRESS_2", 2, "4:07", "15:27:29"],
  ["in", "IN_PROGRESS_2", 2, "4:07", "15:27:53"],
  ["in", "IN_PROGRESS_2", 2, "3:36", "15:28:16"],
  ["in", "IN_PROGRESS_2", 2, "3:05", "15:28:40"],
  ["in", "IN_PROGRESS_2", 2, "2:35", "15:29:04"],
  ["in", "IN_PROGRESS_2", 2, "2:04", "15:29:51"],
  ["in", "IN_PROGRESS_2", 2, "1:33", "15:30:14"],
  ["in", "IN_PROGRESS_2", 2, "1:02", "15:30:38"],
  ["in", "IN_PROGRESS_2", 2, "1:02", "15:31:02"],
  ["in", "IN_PROGRESS_2", 2, "0:32", "15:31:25"],
  ["in", "IN_PROGRESS_2", 2, "0:01", "15:31:48"],
  ["in", "IN_PROGRESS_2", 2, "0:01", "15:32:13"],
  ["in", "END_OF_ROUND", 2, "-", "15:32:36"],
  ["in", "IN_PROGRESS_2", 3, "4:43", "15:33:00"],
  ["in", "IN_PROGRESS_2", 3, "4:43", "15:33:24"],
  ["in", "IN_PROGRESS_2", 3, "4:13", "15:33:47"],
  ["in", "IN_PROGRESS_2", 3, "3:42", "15:34:10"],
  ["in", "IN_PROGRESS_2", 3, "3:12", "15:34:34"],
  ["in", "IN_PROGRESS_2", 3, "2:38", "15:35:21"],
  ["in", "IN_PROGRESS_2", 3, "2:38", "15:35:45"],
  ["in", "IN_PROGRESS_2", 3, "2:08", "15:36:08"],
  ["in", "IN_PROGRESS_2", 3, "1:37", "15:36:32"],
  ["in", "IN_PROGRESS_2", 3, "1:07", "15:36:56"],
  ["in", "IN_PROGRESS_2", 3, "0:36", "15:37:19"],
  ["in", "IN_PROGRESS_2", 3, "0:36", "15:37:42"],
  ["in", "IN_PROGRESS_2", 3, "0:06", "15:38:06"],
  ["in", "END_OF_ROUND", 3, "-", "15:38:31"],
  ["post", "FINAL", 3, "-", "15:40:30"],
]);

// [e-ko-mitad] review (7-dic), an EARLIER round, as it really came:
// - 21249 (5-dic, KO R2 0:44): ONE «End R2 · 4:15» sample (the ingest stores
//   a sample only when something changes), END_OF_FIGHT 3,5 min later.
// - 12872 (25-jul, U-DEC): ESPN tags the R2 «End of round» with the clock
//   running (4:34 → 2:01) for 3 min, then IN_PROGRESS again.
export const ESPN_21249_R2 = series("2026-12-05", [
  ["in", "END_OF_ROUND", 2, "4:15", "19:06:38"],
  ["in", "END_OF_FIGHT", 2, "4:15", "19:10:07"],
  ["post", "FINAL", 2, "0:44", "19:10:51"],
]);

export const ESPN_12872_R2 = series("2026-07-25", [
  ["in", "END_OF_ROUND", 2, "4:34", "13:49:15"],
  ["in", "END_OF_ROUND", 2, "4:34", "13:49:40"],
  ["in", "END_OF_ROUND", 2, "3:33", "13:50:04"],
  ["in", "END_OF_ROUND", 2, "3:33", "13:50:28"],
  ["in", "END_OF_ROUND", 2, "3:02", "13:50:53"],
  ["in", "END_OF_ROUND", 2, "2:31", "13:51:18"],
  ["in", "END_OF_ROUND", 2, "2:31", "13:51:42"],
  ["in", "END_OF_ROUND", 2, "2:01", "13:52:07"],
  ["in", "IN_PROGRESS_2", 2, "1:30", "13:52:31"],
  ["in", "IN_PROGRESS_2", 2, "1:00", "13:52:56"],
  ["in", "IN_PROGRESS_2", 2, "0:29", "13:53:20"],
  ["in", "END_OF_ROUND", 2, "-", "13:54:33"],
]);
