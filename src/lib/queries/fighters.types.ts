import type { EventTier } from "@/lib/event-tier";
import type { FighterListResult } from "@/lib/types";

export type CountRow = {
  fighters: string;
  events: string;
  fights: string;
  fight_stats: string;
};

export type FighterRow = {
  id: number;
  name: string;
  nickname: string | null;
  headshot_url: string | null;
  nationality: string | null;
  birth_date: string | null;
  height_cm: string | null;
  reach_cm: string | null;
  stance: string | null;
  weight_grams: number | null;
  wins: number;
  losses: number;
  draws: number;
  updated_at: string | null;
  // Fase 3 (ficha estilo ufc.com). Opcionales: llegan vía `select f.*`, pero
  // las queries que enumeran columnas explícitas pueden no incluirlos.
  full_body_url?: string | null;
  standing_body_url?: string | null; // foto de pie (Ronda B), backfill en curso
  // F1 (migración 019): variantes direccionales para el cara a cara.
  standing_body_url_l?: string | null;
  standing_body_url_r?: string | null;
  leg_reach_cm?: string | null; // NUMERIC llega como string desde pg
  trains_at?: string | null;
  // FE9: procedencia del registro (scraper) para enlaces externos.
  // 'ufcstats' guarda un path ('/fighter-details/<hash>'), 'espn' un id numérico.
  source?: string | null;
  source_id?: string | null;
  // BE5 (bio extendida): lugar de nacimiento y debut en UFC. Opcionales: las
  // queries de detalle castean octagon_debut (DATE) a ::text; vía `f.*` a secas
  // pg podría entregarlo como Date, así que solo el detalle debe consumirlo.
  birth_place?: string | null;
  octagon_debut?: string | null;
  // Peleas UFC DISPUTADAS (count con resueltoSqlPredicate). Solo la traen las
  // consultas que lo calculan; el total de carrera sale de wins/losses/draws.
  ufc_fight_count?: string | null;
  latest_weight_class?: string | null;
  // u-i6e: current weight class ONLY when another profile shares the name
  // (homonymWeightClassSql). Only the search, /fighters and the profile ask.
  homonym_weight_class?: string | null;
  // Campeón en la última foto del ranking (current-champion.ts). Solo la traen
  // las consultas de las tarjetas: la ficha y el cara a cara no la piden.
  is_champion?: boolean | null;
  // S2-E (migración 015): Fighter Facts + Q&A en español. pg parsea JSONB a
  // JSON automáticamente; `unknown` porque la forma se valida en el mapper.
  fighter_facts?: unknown;
  fighter_qa?: unknown;
  // 1A (migración 021): desglose de acabados de CARRERA desde ufc.com. Llegan
  // vía f.* pero son NULL si el luchador no tiene ficha ufc.com o aún sin
  // scrapear -> la ficha cae al cálculo UFC-only.
  wins_by_ko?: number | null;
  wins_by_submission?: number | null;
  first_round_finishes?: number | null;
  // R6 (mma-ingesta migration 032): Instagram and X profiles from the athlete's
  // ufc.com JSON-LD (Person.sameAs). Optional: they arrive through `f.*`, so
  // before the migration is applied the keys are simply absent and the page
  // draws no links (the query never names them, so it cannot fail on them).
  instagram_url?: string | null;
  x_url?: string | null;
};

export type HistoryRow = {
  fight_id: number;
  event_id: number | null;
  event_name: string | null;
  event_date: string | null;
  opponent_id: number | null;
  opponent_name: string | null;
  opponent_headshot: string | null;
  /** banderas (6-dic): the rival's flag and country on the fighter page. */
  opponent_nationality?: string | null;
  corner: "red" | "blue";
  result: "win" | "loss" | "draw" | "nc";
  method: string | null;
  end_round: number | null;
  end_time: string | null;
  weight_class: string | null;
  video_url: string | null;
  is_title_fight: boolean;
  event_tier: EventTier | null;
  fight_status: string | null;
};

// S3-G (migración 016): fila de fight_history_espn — historial no-UFC
// (Bellator/regionales) importado de ESPN. Tabla APARTE de `fights`: estas
// filas solo alimentan la TABLA del historial de la ficha, nunca las stats.
export type EspnHistoryRow = {
  id: number;
  promotion: string | null;
  event_name: string | null;
  event_date: string | null;
  opponent_name: string | null;
  opponent_fighter_id: number | null;
  /** banderas (6-dic): the linked rival's nationality, when opponent_fighter_id points at one. */
  opponent_nationality?: string | null;
  result: "win" | "loss" | "draw" | "nc";
  method: string | null;
  end_round: number | null;
  end_time: string | null;
  is_title_fight: boolean;
};

export type AggregateRow = {
  sig_strikes_landed: string | null;
  sig_strikes_attempted: string | null;
  takedowns_landed: string | null;
  takedowns_attempted: string | null;
  submission_attempts: string | null;
  control_time_seconds: string | null;
  knockdowns: string | null;
  total_fight_stats: string | null;
  // De cuantas de esas actas sale el tiempo de control. `count(col)` NO cuenta
  // los NULL, asi que cuando no coincide con total_fight_stats la suma es
  // PARCIAL. Son 38 luchadores: David Abbott publicaba "T. control 2:03", que
  // es la suma de 3 de sus 18 actas, con rotulo de total de carrera.
  fights_with_control: string | null;
};

export type DefenseRow = {
  opp_sig_strikes_landed: string | null;
  opp_sig_strikes_attempted: string | null;
  opp_takedowns_landed: string | null;
  opp_takedowns_attempted: string | null;
  opp_submission_attempts: string | null;
  // Derivadas de fights.method (prefijo 'SUB - '): no hay columna propia.
  submissions_lost: string | null;
};

// One row per win: its method as `fights` stores it (i7).
export type WinMethodRow = {
  method: string | null;
};

export type FighterRankingRow = {
  division: string;
  rank_position: number;
  is_champion: boolean;
};

export type SearchRow = {
  id: number;
  name: string;
  headshot_url: string | null;
  nationality: string | null;
  // u-i6e: current weight class, only for a real homonym (homonymWeightClassSql).
  homonym_weight_class: string | null;
};

export type DirectMatchupRow = {
  fight_id: number;
  event_name: string | null;
  event_date: string | null;
  start_time?: string | null;
  prelims_time?: string | null;
  early_prelims_time?: string | null;
  winner_id: number | null;
  method: string | null;
  end_round: number | null;
  end_time: string | null;
  weight_class: string | null;
};

export type NewsRow = {
  id: number;
  headline: string;
  summary: string | null;
  source: string | null;
  url: string;
  published_at: string | null;
  fighter_id: number | null;
  fighter_name: string | null;
  category: string | null;
  relevance: string | null;
  image_url: string | null;
};

export type StrikeBreakdownRow = {
  head_landed: string | null;
  head_attempted: string | null;
  body_landed: string | null;
  body_attempted: string | null;
  leg_landed: string | null;
  leg_attempted: string | null;
  distance_landed: string | null;
  distance_attempted: string | null;
  clinch_landed: string | null;
  clinch_attempted: string | null;
  ground_landed: string | null;
  ground_attempted: string | null;
};

export type UpcomingBoutRow = {
  fight_id: number;
  event_id: number | null;
  event_name: string | null;
  event_date: string | null;
  start_time?: string | null;
  prelims_time?: string | null;
  early_prelims_time?: string | null;
  opponent_id: number | null;
  opponent_name: string | null;
  opponent_headshot: string | null;
  opponent_wins: number | null;
  opponent_losses: number | null;
  opponent_draws: number | null;
  corner: "red" | "blue";
  event_tier: EventTier | null;
};

export type FavoriteUpcomingRow = {
  fighter_id: number;
  fight_id: number;
  event_id: number | null;
  event_name: string | null;
  event_date: string | null;
  start_time?: string | null;
  prelims_time?: string | null;
  early_prelims_time?: string | null;
  opponent_id: number | null;
  opponent_name: string | null;
};

export type FighterFilterOptions = FighterListResult["filterOptions"];
